/* Sign-in for players.
   Email and password go through Better Auth, stored in this app's database.
   Google and X are added only when the host injects a Grok auth-broker client
   (GROK_AUTH_CLIENT_ID / GROK_AUTH_CLIENT_SECRET). Those values are never
   written into the repo. */
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { betterAuth } from "better-auth";
import { genericOAuth } from "better-auth/plugins";
import { dataDir, getPglite, getPool, usingPostgres } from "./db.js";
import { pgliteDialect } from "./pglite-dialect.js";

const env = (key) => {
  const value = process.env[key] && process.env[key].trim();
  return value || undefined;
};

export const GROK_PROVIDERS = [
  { providerId: "grok-google", idp: "google", label: "Google" },
  { providerId: "grok-x", idp: "twitter", label: "X" },
];

const issuer = (env("GROK_AUTH_ISSUER") || "https://auth.grok.me").replace(/\/+$/, "");
const brokerId = env("GROK_AUTH_CLIENT_ID");
const brokerSecret = env("GROK_AUTH_CLIENT_SECRET");
export const brokerOn = Boolean(brokerId && brokerSecret);

const port = Number(process.env.PORT || 8080);
const explicitBase = env("BETTER_AUTH_URL");
const localOrigins = [
  `http://localhost:${port}`,
  `http://127.0.0.1:${port}`,
  `http://[::1]:${port}`,
];

function devSecret() {
  const fromEnv = env("BETTER_AUTH_SECRET");
  if (fromEnv) return fromEnv;
  mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, "auth-secret");
  try {
    const existing = readFileSync(file, "utf8").trim();
    if (existing) return existing;
  } catch { /* first boot */ }
  const secret = randomBytes(32).toString("hex");
  writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

const httpsDeploy = Boolean(explicitBase && explicitBase.startsWith("https:"));

const database = usingPostgres
  ? getPool()
  : { dialect: pgliteDialect(() => getPglite()), type: "postgres" };

export function createAuthConfig(db) {
  return {
    baseURL: explicitBase || {
      allowedHosts: ["localhost", "127.0.0.1", "[::1]", "*.grok-sandbox.com", "*.grok.me"],
      protocol: "auto",
      fallback: `http://127.0.0.1:${port}`,
    },
    secret: devSecret(),
    trustedOrigins: [
      ...localOrigins,
      ...(explicitBase ? [explicitBase] : []),
      "*.grok-sandbox.com",
      "*.grok.me",
      "https://*.grok-sandbox.com",
      "https://*.grok.me",
      "http://*.grok-sandbox.com",
    ],
    database: db,
    emailAndPassword: { enabled: true, minPasswordLength: 8 },
    session: { cookieCache: { enabled: true, maxAge: 300 } },
    advanced: httpsDeploy
      ? {
          useSecureCookies: false,
          defaultCookieAttributes: { secure: true, sameSite: "lax", path: "/" },
          cookies: {
            session_token: { name: "__Host-glamdle.session_token" },
            session_data: { name: "__Host-glamdle.session_data" },
          },
        }
      : {
          useSecureCookies: false,
          defaultCookieAttributes: { secure: false, sameSite: "lax", path: "/" },
        },
    plugins: brokerOn
      ? [genericOAuth({
          config: GROK_PROVIDERS.map(({ providerId, idp }) => ({
            providerId,
            clientId: brokerId,
            clientSecret: brokerSecret,
            authorizationUrl: `${issuer}/api/auth/oauth2/authorize`,
            tokenUrl: `${issuer}/api/auth/oauth2/token`,
            userInfoUrl: `${issuer}/api/auth/oauth2/userinfo`,
            scopes: ["openid", "profile", "email"],
            authorizationUrlParams: { idp, prompt: "login" },
          })),
        })]
      : [],
  };
}

export const auth = betterAuth(createAuthConfig(database));

export function publicProviders() {
  const list = [{ id: "email", label: "Email" }];
  if (brokerOn) {
    for (const provider of GROK_PROVIDERS) list.push({ id: provider.providerId, label: provider.label });
  }
  return list;
}

# Glamdle

A daily beauty-look puzzle: finish the other half of today's makeup, one zone at a time.

**Play:** [https://glamdle.pages.dev](https://glamdle.pages.dev)

![Glamdle](docs/screenshot.png)

## How it works

Each day everyone gets the same face and the same look. The left half is the target; you mix lip, blush and eyeshadow shades to paint the right half, with four checks per zone. Colours mix like pigment rather than light, and your score is how close the result looks to the eye — 95% or more is a pass. You can share how you did without giving the answer away. Streaks and stats stay on your device, with no account required.

On some days a "Get this look" card suggests real products in similar shades. The live product pack, target recipes and future puzzle schedule are not included in this repository. `looks.js` here is a small placeholder so the game still loads; days without a shop look use the built-in mixer.

## Built with Grok Bot

I'm not a career engineer. I built Glamdle by directing [Grok Bot](https://grok.com) — the look of the game, the way makeup is painted onto the faces, the scoring, and the daily loop — and shipped it as a static site.

## Tech stack

- Plain HTML, CSS and JavaScript (no framework, no build step)
- Canvas for painting makeup onto the face photos
- A service worker for offline play
- The live site is hosted on Cloudflare Pages. This branch does not change that deployment.

## Accounts (optional)

Guest play is unchanged: streaks stay in `localStorage`. Players who want the same streak on another device can sign in. Email and password are handled by [Better Auth](https://better-auth.com) against the host database. Google and X are offered only when the host injects `GROK_AUTH_CLIENT_ID` and `GROK_AUTH_CLIENT_SECRET` for the Grok auth broker (`https://auth.grok.me`); those values are not in this repository.

```bash
npm install
npm start
```

The game is then at `http://127.0.0.1:8080`. With no `DATABASE_URL`, scores are kept in a local database under `data/` (gitignored). On Grok Build hosting, `DATABASE_URL` selects the managed Postgres database and `migrations/*.sql` creates the tables.

`/api/` is never written into the service-worker cache, so a saved copy of the app shell cannot replay an old signed-in or signed-out session.

Serving the daily answer from the server, instead of shipping the whole schedule in the page, is possible later: the server could return only today's recipe. That is a larger change than accounts, so this branch leaves puzzle generation where it is.

The faces are photos of AI-generated fictional people, not real people.

© 2026 Mark Nesz. All rights reserved. Code shared for viewing only; no reuse without permission.

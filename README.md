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
- Hosted on Cloudflare Pages

The faces are photos of AI-generated fictional people, not real people.

© 2026 Mark Nesz. All rights reserved. Code shared for viewing only; no reuse without permission.

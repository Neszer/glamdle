# Glamdle

Static site, no build step. Run `node scripts/check.mjs` before pushing. Each failure message names the fix.

New repeatable mistake: add `scripts/checks/<name>.mjs` that exits nonzero with a message naming the fix. The runner picks up every file in that folder.

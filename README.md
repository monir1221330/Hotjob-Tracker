# Hotjob & Tender Tracker

Source for the public read-only work dashboard and signed-in admin tracker. The source archive contains no saved work records or login credentials.

The deployed website uses an authenticated hosting gateway and Cloudflare D1. Committing these files to GitHub stores the code. The existing deployed website continues to handle sign-in, the database and cross-device sync.

## Build

Run `bash scripts/build.sh` and `node scripts/validate-artifact.mjs`. The build creates `dist/server/index.js` and includes the ordered SQL migrations in `dist/drizzle/`.

A separate deployment needs a hosting project ID in `.openai/hosting.json`, a D1 binding named `DB`, and the administrator's account email set privately at the host as `TRACKER_ADMIN_EMAIL`. The Worker uses identity headers supplied by the hosting gateway. GitHub Pages cannot run this Worker or its D1 database.

Keep real JSON backups, runtime secrets and signed-in account information outside the repository.

# auto-bot

Daily automated backup of SQLite database files to Cloudflare R2. Runs as a
one-shot script via cron on a DigitalOcean Ubuntu droplet — not a
long-running process.

## Design constraints (why it looks like this)

- **Zero npm dependencies.** Node 24's built-ins cover everything: `fetch`
  for HTTP, `crypto` for hand-rolled AWS SigV4 request signing, `zlib` for
  gzip, and `node --env-file=.env` instead of `dotenv`. `package.json` has
  no `dependencies` and should stay that way unless there's a strong reason.
- **Storage is a generic S3-compatible adapter**, not R2-specific code.
  [lib/storage/s3.js](lib/storage/s3.js) implements a SigV4-signed PUT that
  works against any S3-compatible endpoint. Switching provider (Backblaze
  B2, AWS S3, ...) is an endpoint/region/credential change in `.env`, not a
  code change. Cloudflare R2 was picked for zero egress fees and a 10GB
  free tier — see prior conversation for the cost comparison if it needs
  revisiting.
- **No pruning logic in the script.** Old backups are deleted by an R2
  bucket **lifecycle rule** (configured in the Cloudflare dashboard, not in
  code). The script is upload-only by design — simpler and there's no risk
  of a bug deleting good backups.
- **Fixed file list, not directory scanning.** [config.js](config.js) is an
  explicit `{label, path}` list. No glob/recursive discovery — deliberate,
  to avoid accidentally grabbing the wrong file.

## File map

```
backup.js              entrypoint — reads config.js, gzips + uploads each target
config.js                explicit list of {label, path} SQLite files to back up
lib/collect.js             stats each target, skips + logs missing files (doesn't crash the run)
lib/storage/s3.js           generic SigV4 PUT, works against any S3-compatible endpoint
lib/healthcheck.js           pings healthchecks.io (or compatible); no-op if HEALTHCHECK_URL unset
.env.example                template for required env vars
```

## Setup

1. Create an R2 bucket + scoped API token (Cloudflare dashboard → R2 →
   Manage API Tokens).
2. Copy `.env.example` to `.env` and fill in `R2_ACCOUNT_ID`,
   `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`. Optionally set
   `HEALTHCHECK_URL` (see below). `.env` is gitignored — never commit it.
3. Set a lifecycle rule on the bucket (dashboard → bucket → Settings →
   Lifecycle) to auto-delete objects past your retention window.
4. Fill in `config.js` with real **absolute** paths — cron runs with its
   own working directory, so relative paths will break. Each `path` must
   point at the actual `.sqlite3`/`.db` file, not its containing folder.
5. Add a cron entry, e.g.:
   ```
   0 3 * * * cd /path/to/auto-bot && /usr/bin/node --env-file=.env backup.js >> /var/log/auto-bot-backup.log 2>&1
   ```
6. Install log rotation so `/var/log/auto-bot-backup.log` doesn't grow
   unbounded — the system's cron-driven `logrotate` picks this up
   automatically, no service to restart:
   ```
   cp deploy/auto-bot.logrotate /etc/logrotate.d/auto-bot
   ```

## Monitoring

`HEALTHCHECK_URL` (optional) points at a https://healthchecks.io ping URL.
When set, `backup.js` pings `/start` on launch, the base URL on success,
and `/fail` (with the error as the request body) on any failure —
including missing credentials or an unhandled crash. Leave it blank to
skip monitoring entirely; `lib/healthcheck.js` no-ops safely either way.

## Object naming

Uploaded objects are keyed as `<label>/<YYYY-MM-DD>-<label>.sqlite3.gz`.
Changing a target's `label` in `config.js` starts a new backup history
under a new prefix — the old prefix's objects are orphaned (still subject
to the lifecycle rule, but no longer written to).

## Testing changes

There's no committed test suite (the script is small and I/O-heavy — end-
to-end testing against a real R2 bucket is the meaningful check). To
smoke-test the storage or healthcheck layer, write a throwaway script that
`require()`s `lib/storage/s3.js` or `lib/healthcheck.js` directly, run it
with `node --env-file=.env <script>.js`, and delete it when done — don't
leave one-off test files in the repo.

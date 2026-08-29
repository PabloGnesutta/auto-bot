// Pings healthchecks.io (or any compatible dead-man's-switch service).
// No-ops if HEALTHCHECK_URL isn't set, and never throws — a monitoring
// hiccup should never be the reason the backup job itself fails.
async function ping(suffix = '', body) {
  const url = process.env.HEALTHCHECK_URL;
  if (!url) return;
  try {
    await fetch(url + suffix, body !== undefined ? { method: 'POST', body } : undefined);
  } catch (err) {
    console.warn(`[healthcheck] ping failed: ${err.message}`);
  }
}

module.exports = { ping };

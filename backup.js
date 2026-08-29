const fs = require('fs/promises');
const zlib = require('zlib');
const { promisify } = require('util');
const { targets } = require('./config');
const { collectFiles } = require('./lib/collect');
const { putObject } = require('./lib/storage/s3');
const { ping } = require('./lib/healthcheck');

const gzip = promisify(zlib.gzip);

async function main() {
  await ping('/start');

  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET;

  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) {
    const msg = 'Missing R2 credentials — set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET in .env';
    console.error(msg);
    await ping('/fail', msg);
    process.exit(1);
  }

  const endpoint = `https://${accountId}.r2.cloudflarestorage.com`;
  const region = 'auto';

  const files = await collectFiles(targets);
  if (files.length === 0) {
    const msg = 'No backup targets found — check config.js paths.';
    console.error(msg);
    await ping('/fail', msg);
    process.exit(1);
  }

  const dateStamp = new Date().toISOString().slice(0, 10);
  const failures = [];

  for (const file of files) {
    const key = `${file.label}/${dateStamp}-${file.label}.sqlite3.gz`;
    try {
      const raw = await fs.readFile(file.path);
      const compressed = await gzip(raw);
      await putObject({
        endpoint,
        region,
        accessKeyId,
        secretAccessKey,
        bucket,
        key,
        body: compressed,
        contentType: 'application/gzip',
      });
      console.log(`[ok] ${file.label} -> ${key} (${compressed.length} bytes)`);
    } catch (err) {
      failures.push(`${file.label}: ${err.message}`);
      console.error(`[fail] ${file.label}: ${err.message}`);
    }
  }

  if (failures.length > 0) {
    await ping('/fail', failures.join('\n'));
    process.exit(1);
  }

  await ping();
}

main().catch(async (err) => {
  console.error('Backup run crashed:', err);
  await ping('/fail', err.stack || err.message);
  process.exit(1);
});

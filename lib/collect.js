const fs = require('fs/promises');

async function collectFiles(targets) {
  const results = [];
  for (const target of targets) {
    try {
      const stat = await fs.stat(target.path);
      if (!stat.isFile()) {
        console.warn(`[skip] ${target.label}: not a file (${target.path})`);
        continue;
      }
      results.push(target);
    } catch (err) {
      console.warn(`[skip] ${target.label}: ${err.message}`);
    }
  }
  return results;
}

module.exports = { collectFiles };

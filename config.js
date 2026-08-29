// Fixed list of SQLite database files to back up.
// `label` becomes the destination folder/name prefix in the bucket, so keep it
// short and stable — changing it later starts a new backup history for that file.
module.exports = {
  targets: [
    // { label: 'main', path: '/absolute/path/to/database.sqlite3' },
  ],
};

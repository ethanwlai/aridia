// Capacitor 9 creates a relative symlink inside the iOS project. Windows refuses
// that without Developer Mode, so fall back to a junction for local syncs.
const fs = require('node:fs');
const path = require('node:path');

const original = fs.symlink;
fs.symlink = function symlink(target, link, type, callback) {
  if (typeof type === 'function') {
    callback = type;
    type = undefined;
  }
  original(target, link, type, (err) => {
    if (!err || err.code !== 'EPERM') return callback(err);
    const absolute = path.resolve(path.dirname(link), target);
    original(absolute, link, 'junction', callback);
  });
};

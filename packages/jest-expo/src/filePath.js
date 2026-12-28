const REGEXP_REPLACE_SLASHES = /\\/g;

/** @param {string} filePath */
function toPosixPath(filePath) {
  return filePath.replace(REGEXP_REPLACE_SLASHES, '/');
}

module.exports = {
  toPosixPath,
};

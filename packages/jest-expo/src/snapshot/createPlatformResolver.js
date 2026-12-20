const path = require('path');

/**
 * @param {string} platform
 * @param {{ isReactServer?: boolean }} [options]
 * @returns {import('jest-snapshot').SnapshotResolver}
 */
module.exports = (platform, { isReactServer } = {}) => {
  const testDirectory = isReactServer ? '__rsc_tests__' : `__tests__`;
  const customPath = path.join(testDirectory, '__snapshots__');
  /** @param {string | undefined} ext */
  const getExt = (ext) => `${ext}.${platform}`;
  return {
    resolveSnapshotPath: (testPath, snapshotExtension) => {
      const snapshotFilePath =
        testPath.replace(testDirectory, customPath) + getExt(snapshotExtension);
      return snapshotFilePath;
    },

    resolveTestPath: (snapshotFilePath, snapshotExtension) => {
      const testPath = snapshotFilePath
        .replace(customPath, testDirectory)
        .slice(0, -getExt(snapshotExtension).length);
      return testPath;
    },

    testPathForConsistencyCheck: path.posix.join(
      'consistency_check',
      testDirectory,
      'example.test.js'
    ),
  };
};

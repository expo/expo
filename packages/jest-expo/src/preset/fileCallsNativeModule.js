'use strict';

const fs = require('fs');

// Files do not change during a test run, so remember whether a file calls
// requireNativeModule(name) instead of reading it again on every lookup.
// Jest reruns the setup file for each test file, so this cache never
// outlives one test file. Only the match result is cached, never the mock,
// so jest.resetModules() still gives a fresh mock on the next lookup.
const fileMatchCache = new Map();

function fileCallsNativeModule(fileName, moduleName) {
  const key = `${moduleName}\n${fileName}`;
  if (!fileMatchCache.has(key)) {
    fileMatchCache.set(key, readFileCallsNativeModule(fileName, moduleName));
  }
  return fileMatchCache.get(key);
}

function readFileCallsNativeModule(fileName, moduleName) {
  if (!fs.existsSync(fileName)) {
    return false;
  }
  const fileContents = fs.readFileSync(fileName, { encoding: 'utf8' });
  // Matches requireNativeModule<OptionalGeneric>("ModuleName")
  const regexPattern = new RegExp(
    `require(?:Optional)?NativeModule\\s*(?:<${moduleName}Module>)?\\s*\\(['"]${moduleName}['"]\\)`
  );
  return regexPattern.test(fileContents);
}

module.exports = {
  fileCallsNativeModule,
};

'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const { spmUpdateCommand } = require('../commands');

/** A podspec with the given body lines. */
const spec = (...body) => ['Pod::Spec.new do |s|', ...body, 'end', ''].join('\n');

/** A prebuilt-metadata entry: the package root and product name, plus any optional fields. */
const metadataEntry = (packageRoot, productName, fields = {}) => ({
  packageRoot,
  productName,
  ...fields,
});

/** How an error asks the user to update the app's packages; Expo apps have no `react-native` CLI. */
const rerunSpmUpdate = `Then run \`${spmUpdateCommand()}\` from your app directory again.`;

/** The key the prebuild pipeline sets to true in the root Info.plist of every Release stub. */
const releaseStubMarker = '\t<key>ExpoReleaseStub</key>\n\t<true/>\n';

/** Writes an XCFramework root Info.plist, in the XML format `plutil` keeps, with `entries` added. */
function writeXCFrameworkInfoPlist(xcframework, entries = '') {
  fs.mkdirSync(xcframework, { recursive: true });
  fs.writeFileSync(
    path.join(xcframework, 'Info.plist'),
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
      '<plist version="1.0">',
      '<dict>',
      `${entries}\t<key>XCFrameworkFormatVersion</key>`,
      '\t<string>1.0</string>',
      '</dict>',
      '</plist>',
      '',
    ].join('\n')
  );
}

const tempDirs = [];

/** A new directory under the OS temp dir, removed by `removeTempDirs`. */
function makeTempDir(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

/** Removes every directory `makeTempDir` created. */
function removeTempDirs() {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Silences console.error, console.warn and console.log for the enclosing describe
 * and records the calls, on spies the returned object holds by method name. With
 * `each`, the spies are replaced for every test instead of once.
 */
function captureConsole({ each = false } = {}) {
  const logs = {};
  (each ? beforeEach : beforeAll)(() => {
    for (const method of ['error', 'warn', 'log']) {
      logs[method] = jest.spyOn(console, method).mockImplementation(() => {});
    }
  });
  (each ? afterEach : afterAll)(() => Object.values(logs).forEach((spy) => spy.mockRestore()));
  return logs;
}

/** Everything a console spy printed, one call per line. */
const printed = (spy) => spy.mock.calls.map(([text]) => text).join('\n');

/**
 * Each warning a console spy printed. A sync prints all of its warnings in one call, one line
 * apart; a warning that reports several entries puts a blank line between them.
 */
const printedWarnings = (spy) => printed(spy).split(/(?<!\n)\n(?=warning: )/);

/**
 * Runs the plugin the way React Native does, for an app at `<tmp>/app` that
 * generates into `<tmp>/out`. `context` adds to or overrides those fields.
 */
function runPlugin(tmp, context = {}) {
  // Required on first use: this Jest config has no transform to hoist a test
  // file's jest.mock calls, so the plugin must load after they have run.
  const expoSpmPlugin = require('../plugin');
  return expoSpmPlugin({
    react: null,
    outputDir: path.join(tmp, 'out'),
    appRoot: path.join(tmp, 'app', 'ios'),
    projectRoot: path.join(tmp, 'app'),
    // Fixtures that link real packages would otherwise resolve the repository's react-native, and
    // the update command in every error would name that path.
    reactNativeRoot: path.join(tmp, 'app', 'node_modules', 'react-native'),
    ...context,
  });
}

/** The error `fn` throws, or null when it returns. */
function thrownBy(fn) {
  try {
    fn();
    return null;
  } catch (error) {
    return error;
  }
}

/**
 * A git repository at `<parent>/<name>.git` holding `files`, by path, with its one commit
 * tagged `tag`. Returns its file:// URL, which a shallow clone accepts.
 */
function makeGitRepo(parent, name, tag, files) {
  const dir = path.join(parent, `${name}.git`);
  fs.mkdirSync(dir, { recursive: true });
  for (const [file, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, file), content);
  }
  // Isolated from the developer's git config: signing or hooks there would break the commit.
  const git = (...args) =>
    execFileSync('git', args, {
      cwd: dir,
      stdio: 'pipe',
      env: {
        ...process.env,
        GIT_CONFIG_GLOBAL: '/dev/null',
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_AUTHOR_NAME: 'test',
        GIT_AUTHOR_EMAIL: 'test@example.com',
        GIT_COMMITTER_NAME: 'test',
        GIT_COMMITTER_EMAIL: 'test@example.com',
      },
    });
  git('init', '--quiet');
  git('add', '.');
  git('commit', '--quiet', '-m', 'init');
  git('tag', tag);
  return pathToFileURL(dir).href;
}

module.exports = {
  captureConsole,
  makeGitRepo,
  makeTempDir,
  metadataEntry,
  printed,
  printedWarnings,
  releaseStubMarker,
  removeTempDirs,
  rerunSpmUpdate,
  runPlugin,
  spec,
  thrownBy,
  writeXCFrameworkInfoPlist,
};

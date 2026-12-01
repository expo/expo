const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const scriptPath = path.resolve(__dirname, '../create-updates-resources-ios.sh');

describe('create-updates-resources-ios.sh', () => {
  let tmp;
  let captureFile;
  let fakeNode;

  beforeEach(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'expo-updates-ios-')));
    captureFile = path.join(tmp, 'capture.txt');
    fakeNode = path.join(tmp, 'node');
    fs.writeFileSync(fakeNode, '#!/bin/bash\nprintf \'%s\\n\' "$@" > "$CAPTURE_FILE"\n', {
      mode: 0o755,
    });
    fs.mkdirSync(path.join(tmp, 'ios'));
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  // An app target outside a Pods project, as SwiftPM builds it.
  const runOutsidePods = (env) =>
    spawnSync('/bin/bash', [scriptPath], {
      encoding: 'utf8',
      env: {
        HOME: tmp,
        PATH: process.env.PATH,
        BUNDLE_FORMAT: 'shallow',
        CAPTURE_FILE: captureFile,
        CONFIGURATION: 'Release',
        CONFIGURATION_BUILD_DIR: path.join(tmp, 'build'),
        NODE_BINARY: fakeNode,
        PROJECT_DIR: path.join(tmp, 'ios'),
        PROJECT_ROOT: tmp,
        ...env,
      },
    });

  const resourceDestination = () => fs.readFileSync(captureFile, 'utf8').split('\n')[3];

  it('skips a build outside the Pods project unless EX_UPDATES_ALLOW_NON_PODS is set', () => {
    const skipped = runOutsidePods();
    expect(skipped.status).toBe(0);
    expect(fs.existsSync(captureFile)).toBe(false);
    expect(fs.existsSync(path.join(tmp, 'build'))).toBe(false);

    const allowed = runOutsidePods({ EX_UPDATES_ALLOW_NON_PODS: '1' });
    expect(allowed.stderr).toBe('');
    expect(allowed.status).toBe(0);
    expect(resourceDestination()).toBe(path.join(tmp, 'build', 'EXUpdates.bundle'));
  });

  it('assembles EXUpdates.bundle in EX_UPDATES_RESOURCES_DEST when it is set', () => {
    const appResources = path.join(tmp, 'DerivedData', 'Release-iphoneos', 'App.app');
    const result = runOutsidePods({
      EX_UPDATES_ALLOW_NON_PODS: '1',
      EX_UPDATES_RESOURCES_DEST: appResources,
    });

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(resourceDestination()).toBe(path.join(appResources, 'EXUpdates.bundle'));
    expect(fs.statSync(path.join(appResources, 'EXUpdates.bundle')).isDirectory()).toBe(true);
    expect(fs.existsSync(path.join(tmp, 'build'))).toBe(false);
  });
});

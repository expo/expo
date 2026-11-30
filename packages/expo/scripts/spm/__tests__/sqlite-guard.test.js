'use strict';

const fs = require('fs');
const path = require('path');

const { isPluginError } = require('../diagnostics');
const { guardSQLiteProperties, guardSQLiteSync } = require('../sqlite-guard');
const { makeTempDir, removeTempDirs } = require('./helpers');

const guard = (podfileProperties, autolinkedPackages = ['expo-sqlite']) =>
  guardSQLiteProperties({ podfileProperties, autolinkedPackages: new Set(autolinkedPackages) });

const thrownBy = (fn) => {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error('expected a throw');
};

let warn;
beforeEach(() => {
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => warn.mockRestore());

describe('guardSQLiteProperties', () => {
  it('accepts an app that sets no expo-sqlite properties', () => {
    expect(() => guard({})).not.toThrow();
    expect(warn).not.toHaveBeenCalled();
  });

  it('ignores the properties when expo-sqlite is not autolinked', () => {
    const properties = {
      'expo.sqlite.useSQLCipher': 'true',
      'expo.sqlite.customBuildFlags': '-DSQLITE_MAX_LENGTH=1000',
      'expo.sqlite.enableFTS': 'false',
      'expo.sqlite.withSQLiteVecExtension': 'true',
    };
    expect(() => guard(properties, ['expo-crypto'])).not.toThrow();
    expect(warn).not.toHaveBeenCalled();
  });

  it('fails the sync when SQLCipher is on, since SwiftPM would store the data unencrypted', () => {
    const error = thrownBy(() => guard({ 'expo.sqlite.useSQLCipher': 'true' }));
    expect(isPluginError(error)).toBe(true);
    expect(error.message).toMatch(/^\[expo-spm-plugin\] /);
    expect(error.message).toContain('expo.sqlite.useSQLCipher');
    expect(error.message).toContain('PRAGMA key');
    expect(error.message).toContain('unencrypted');
    expect(error.message).toContain('CocoaPods');
  });

  it.each([['false'], [true], ['TRUE']])(
    'reads useSQLCipher %p as off, as ExpoSQLite.podspec does',
    (value) => {
      expect(() => guard({ 'expo.sqlite.useSQLCipher': value })).not.toThrow();
    }
  );

  it('fails the sync when custom build flags are set, since SwiftPM would drop them', () => {
    const error = thrownBy(() =>
      guard({ 'expo.sqlite.customBuildFlags': '-DSQLITE_MAX_LENGTH=1000' })
    );
    expect(isPluginError(error)).toBe(true);
    expect(error.message).toContain('expo.sqlite.customBuildFlags');
    expect(error.message).toContain('-DSQLITE_MAX_LENGTH=1000');
    expect(error.message).not.toContain('useSQLCipher');
  });

  it.each([[''], ['  ']])('accepts custom build flags of %p, which add no flag', (flags) => {
    expect(() => guard({ 'expo.sqlite.customBuildFlags': flags })).not.toThrow();
  });

  it('names both properties in one error when both are set', () => {
    const error = thrownBy(() =>
      guard({
        'expo.sqlite.useSQLCipher': 'true',
        'expo.sqlite.customBuildFlags': '-DSQLITE_MAX_LENGTH=1000',
      })
    );
    expect(isPluginError(error)).toBe(true);
    expect(error.message).toContain('expo.sqlite.useSQLCipher');
    expect(error.message).toContain('expo.sqlite.customBuildFlags');
  });

  it('warns that full-text search stays on when enableFTS is "false"', () => {
    expect(() => guard({ 'expo.sqlite.enableFTS': 'false' })).not.toThrow();
    expect(warn).toHaveBeenCalledTimes(1);
    const [message] = warn.mock.calls[0];
    expect(message).toMatch(/^\[expo-spm-plugin\] WARNING: /);
    expect(message).toContain('expo.sqlite.enableFTS');
    expect(message).toContain('FTS5');
  });

  it('does not warn when enableFTS is "true"', () => {
    guard({ 'expo.sqlite.enableFTS': 'true' });
    expect(warn).not.toHaveBeenCalled();
  });

  it('warns that the sqlite-vec extension is not linked', () => {
    expect(() => guard({ 'expo.sqlite.withSQLiteVecExtension': 'true' })).not.toThrow();
    expect(warn).toHaveBeenCalledTimes(1);
    const [message] = warn.mock.calls[0];
    expect(message).toMatch(/^\[expo-spm-plugin\] WARNING: /);
    expect(message).toContain('expo.sqlite.withSQLiteVecExtension');
  });
});

// Xcode builds with the packages of the last good sync when a sync fails, so a refusal must
// leave nothing that still resolves expo-sqlite.
describe('guardSQLiteSync', () => {
  let outDir;
  let moduleRoot;
  let link;

  beforeEach(() => {
    const tmp = makeTempDir('spm-sqlite-guard-');
    moduleRoot = path.join(tmp, 'node_modules', 'expo-sqlite');
    fs.mkdirSync(moduleRoot, { recursive: true });
    fs.writeFileSync(path.join(moduleRoot, 'Package.swift'), '// swift-tools-version: 6.2\n');
    outDir = path.join(tmp, 'out', 'expo');
    link = path.join(outDir, 'direct', 'expo-sqlite');
    fs.mkdirSync(path.dirname(link), { recursive: true });
    fs.symlinkSync(path.relative(path.dirname(link), moduleRoot), link);
  });
  afterEach(removeTempDirs);

  const sync = (podfileProperties) =>
    guardSQLiteSync({ podfileProperties, autolinkedPackages: new Set(['expo-sqlite']) }, outDir);
  const linked = () => fs.lstatSync(link, { throwIfNoEntry: false }) != null;

  it.each([
    [{ 'expo.sqlite.useSQLCipher': 'true' }],
    [{ 'expo.sqlite.customBuildFlags': '-DSQLITE_MAX_LENGTH=1000' }],
  ])('unlinks the generated expo-sqlite package before it refuses %p', (properties) => {
    const error = thrownBy(() => sync(properties));
    expect(isPluginError(error)).toBe(true);
    expect(linked()).toBe(false);
    expect(fs.existsSync(path.join(moduleRoot, 'Package.swift'))).toBe(true);
  });

  it('keeps the link when the properties only warn', () => {
    sync({ 'expo.sqlite.enableFTS': 'false', 'expo.sqlite.withSQLiteVecExtension': 'true' });
    expect(linked()).toBe(true);
  });

  it('keeps the link when no expo-sqlite property is set', () => {
    sync({});
    expect(linked()).toBe(true);
  });
});

'use strict';

const { isPluginError } = require('../diagnostics');
const { guardSQLiteProperties } = require('../sqlite-guard');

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

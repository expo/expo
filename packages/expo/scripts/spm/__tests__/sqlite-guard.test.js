'use strict';

const { warnSQLiteProperties } = require('../sqlite-guard');

const guard = (podfileProperties, autolinkedPackages = ['expo-sqlite']) =>
  warnSQLiteProperties({ podfileProperties, autolinkedPackages: new Set(autolinkedPackages) });

let warn;
beforeEach(() => {
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => warn.mockRestore());

describe('warnSQLiteProperties', () => {
  it('accepts an app that sets no expo-sqlite properties', () => {
    expect(() => guard({})).not.toThrow();
    expect(warn).not.toHaveBeenCalled();
  });

  it('ignores the properties when expo-sqlite is not autolinked', () => {
    const properties = {
      'expo.sqlite.useSQLCipher': 'true',
      'expo.sqlite.customBuildFlags': '-O2',
      'expo.sqlite.withSQLiteVecExtension': 'true',
    };
    expect(() => guard(properties, ['expo-crypto'])).not.toThrow();
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    [{ 'expo.sqlite.useSQLCipher': 'true' }],
    [{ 'expo.sqlite.customBuildFlags': '-DSQLITE_MAX_LENGTH=1000 -USQLITE_ENABLE_FTS5' }],
    [{ 'expo.sqlite.enableFTS': 'false' }],
  ])('accepts %p, which the ExpoSQLiteConfig package carries, with no warning', (properties) => {
    expect(() => guard(properties)).not.toThrow();
    expect(warn).not.toHaveBeenCalled();
  });

  it('warns once for each custom build flag SwiftPM leaves out', () => {
    const dropped = ['-O2', '-D', 'NAME', '-DX=1.5', '-DX="1"', '-DX=(1<<20)'];
    expect(() =>
      guard({
        'expo.sqlite.customBuildFlags':
          '-O2 -D NAME -DSQLITE_MAX_LENGTH=1000 -DX=1.5 -DX="1" -DX=(1<<20)',
      })
    ).not.toThrow();
    const messages = warn.mock.calls.map(([message]) => message);
    expect(messages).toHaveLength(dropped.length);
    expect(messages.every((message) => message.startsWith('[expo-spm-plugin] WARNING: '))).toBe(
      true
    );
    dropped.forEach((flag, index) => expect(messages[index]).toContain(`\`${flag}\``));
  });

  it('warns that the sqlite-vec extension is not linked', () => {
    expect(() => guard({ 'expo.sqlite.withSQLiteVecExtension': 'true' })).not.toThrow();
    expect(warn).toHaveBeenCalledTimes(1);
    const [message] = warn.mock.calls[0];
    expect(message).toMatch(/^\[expo-spm-plugin\] WARNING: /);
    expect(message).toContain('expo.sqlite.withSQLiteVecExtension');
  });
});

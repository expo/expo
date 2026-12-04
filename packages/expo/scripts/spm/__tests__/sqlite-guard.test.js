'use strict';

const { warnSQLiteProperties, warnUnlinkedSQLiteVec } = require('../sqlite-guard');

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

  it('leaves the sqlite-vec warning to warnUnlinkedSQLiteVec', () => {
    expect(() => guard({ 'expo.sqlite.withSQLiteVecExtension': 'true' })).not.toThrow();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('warnUnlinkedSQLiteVec', () => {
  const VEC = { 'expo.sqlite.withSQLiteVecExtension': 'true' };
  const sqlite = (linkedAs, settingsPackages = [], products = []) => ({
    identity: { packageName: 'expo-sqlite' },
    linkedAs,
    settingsPackages,
    emission: { productDeps: products.map((name) => ({ name, package: 'expo-sqlite' })) },
  });
  const warnFor = (
    podfileProperties,
    linked,
    {
      autolinkedPackages = ['expo-sqlite'],
      productDependencies = linked.flatMap(({ emission }) => emission.productDeps),
    } = {}
  ) =>
    warnUnlinkedSQLiteVec(
      { podfileProperties, autolinkedPackages: new Set(autolinkedPackages) },
      linked,
      productDependencies
    );

  it('does not warn when the sync links the ExpoSQLiteVec product', () => {
    warnFor(VEC, [sqlite('manifest', ['ExpoSQLiteConfig'], ['ExpoSQLite', 'ExpoSQLiteVec'])]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('warns when the manifest depends on ExpoSQLiteConfig but does not declare ExpoSQLiteVec', () => {
    warnFor(VEC, [sqlite('manifest', ['ExpoSQLiteConfig'], ['ExpoSQLite'])]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('does not declare the ExpoSQLiteVec product');
  });

  it('warns when the manifest declares ExpoSQLiteVec but its autolinkWhen condition withholds it', () => {
    const declared = sqlite('manifest', ['ExpoSQLiteConfig'], ['ExpoSQLite', 'ExpoSQLiteVec']);
    warnFor(VEC, [declared], {
      productDependencies: [{ name: 'ExpoSQLite', package: 'expo-sqlite' }],
    });
    expect(warn).toHaveBeenCalledTimes(1);
    const [message] = warn.mock.calls[0];
    expect(message).toContain(
      'The spm.config.json of the installed expo-sqlite gates its ExpoSQLiteVec product on a different autolinkWhen condition, so the sync leaves the product out.'
    );
    expect(message).not.toContain('is not met');
  });

  it.each([
    ['links its precompiled artifact', [sqlite('precompiled')], 'precompiled'],
    [
      'builds it from a manifest that does not depend on ExpoSQLiteConfig',
      [sqlite('manifest')],
      'does not declare the ExpoSQLiteVec product',
    ],
    [
      'does not build it as an Expo module',
      [],
      'so the app does not link its ExpoSQLiteVec product',
    ],
  ])('warns that sqlite-vec is not linked when the sync %s', (_, linked, why) => {
    warnFor(VEC, linked);
    expect(warn).toHaveBeenCalledTimes(1);
    const [message] = warn.mock.calls[0];
    expect(message).toMatch(/^\[expo-spm-plugin\] WARNING: /);
    expect(message).toContain('expo.sqlite.withSQLiteVecExtension');
    expect(message).toContain(why);
    expect(message).not.toContain('ExpoSQLiteConfig');
  });

  it.each([
    ['withSQLiteVecExtension is not "true"', {}, ['expo-sqlite']],
    ['expo-sqlite is not autolinked', VEC, ['expo-crypto']],
  ])('does not warn when %s', (_, podfileProperties, autolinked) => {
    warnFor(podfileProperties, [], { autolinkedPackages: autolinked });
    expect(warn).not.toHaveBeenCalled();
  });
});

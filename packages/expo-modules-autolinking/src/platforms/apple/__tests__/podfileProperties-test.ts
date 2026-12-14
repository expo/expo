import { vol } from 'memfs';

import {
  PodfilePropertiesError,
  readExtraPods,
  readJsonArrayProperty,
  readPodfileProperties,
} from '../podfileProperties';

const propertiesPath = '/app/ios/Podfile.properties.json';

afterEach(() => {
  vol.reset();
});

describe(readPodfileProperties, () => {
  it.each([null, undefined, ''])('returns {} for the path %p', (emptyPath) => {
    expect(readPodfileProperties(emptyPath)).toEqual({});
    expect(readPodfileProperties(emptyPath, { strict: true })).toEqual({});
  });

  it('returns {} for a missing file in both modes', () => {
    expect(readPodfileProperties(propertiesPath)).toEqual({});
    expect(readPodfileProperties(propertiesPath, { strict: true })).toEqual({});
  });

  it('returns the parsed object', () => {
    vol.fromJSON({ [propertiesPath]: '{"expo.jsEngine":"hermes"}' });

    expect(readPodfileProperties(propertiesPath, { strict: true })).toEqual({
      'expo.jsEngine': 'hermes',
    });
  });

  const brokenFiles: [string, () => void][] = [
    ['is unreadable', () => vol.mkdirSync(propertiesPath, { recursive: true })],
    ['is not valid JSON', () => vol.fromJSON({ [propertiesPath]: '{ not json' })],
    ['is empty', () => vol.fromJSON({ [propertiesPath]: '' })],
    ...['null', '[]', '42', '"text"'].map((json): [string, () => void] => [
      `holds ${json}`,
      () => vol.fromJSON({ [propertiesPath]: json }),
    ]),
  ];

  describe.each(brokenFiles)('when the file %s', (_, writeFile) => {
    beforeEach(writeFile);

    it('throws PodfilePropertiesError in strict mode', () => {
      expect.assertions(3);
      try {
        readPodfileProperties(propertiesPath, { strict: true });
      } catch (error) {
        expect(error).toBeInstanceOf(PodfilePropertiesError);
        expect((error as PodfilePropertiesError).propertiesPath).toBe(propertiesPath);
        expect((error as PodfilePropertiesError).reason).toEqual(expect.any(String));
      }
    });

    it('advises fixing the file, not apple.extraPods', () => {
      const read = () => readPodfileProperties(propertiesPath, { strict: true });

      expect(read).toThrow(/Restore the file to one JSON object of properties/);
      expect(read).not.toThrow(/extraPods/);
    });

    it('returns {} in lenient mode', () => {
      expect(readPodfileProperties(propertiesPath)).toEqual({});
    });
  });
});

describe(readExtraPods, () => {
  it.each([{}, { 'apple.extraPods': '' }])(
    'returns null when apple.extraPods is absent: %p',
    (properties) => {
      expect(readExtraPods(properties)).toBeNull();
      expect(readExtraPods(properties, { strict: true })).toBeNull();
    }
  );

  it('returns the parsed array', () => {
    const properties = { 'apple.extraPods': '[{"name":"test"}]' };

    expect(readExtraPods(properties, { strict: true })).toEqual([{ name: 'test' }]);
    expect(readExtraPods(properties)).toEqual([{ name: 'test' }]);
  });

  describe.each([
    ['not valid JSON', '[{ name }]', null],
    ['an object', '{"name":"test"}', { name: 'test' }],
    ['a number', '42', 42],
  ])('when apple.extraPods is %s', (_, extraPods, lenientResult) => {
    const properties = { 'apple.extraPods': extraPods };

    it('throws a PodfilePropertiesError naming the key in strict mode', () => {
      expect(() => readExtraPods(properties, { strict: true })).toThrow(PodfilePropertiesError);
      expect(() => readExtraPods(properties, { strict: true })).toThrow(
        expect.objectContaining({ reason: expect.stringContaining('apple.extraPods') })
      );
    });

    it('returns the parsed value, or null for invalid JSON, in lenient mode', () => {
      expect(readExtraPods(properties)).toEqual(lenientResult);
    });
  });
});

describe(readJsonArrayProperty, () => {
  const key = 'apple.swiftPackages';

  it.each([
    ['a number', 42, /the "apple\.swiftPackages" key holds a number, not a JSON string/],
    ['invalid JSON', '[{ name }]', /the "apple\.swiftPackages" key is not valid JSON: /],
    [
      'a non-array',
      '{"name":"test"}',
      /the "apple\.swiftPackages" key holds an object, not an array/,
    ],
  ])('throws for %s in strict mode, naming the key', (_, value, reason) => {
    expect(() =>
      readJsonArrayProperty({ [key]: value }, key, { strict: true, propertiesPath })
    ).toThrow(
      expect.objectContaining({
        name: 'PodfilePropertiesError',
        propertiesPath,
        reason: expect.stringMatching(reason),
      })
    );
  });

  it('keeps the JSON error as the cause', () => {
    expect.assertions(1);
    try {
      readJsonArrayProperty({ [key]: '[' }, key, { strict: true });
    } catch (error) {
      expect((error as Error).cause).toBeInstanceOf(SyntaxError);
    }
  });

  it('advises fixing the config key when one is given', () => {
    expect(() =>
      readJsonArrayProperty({ [key]: '{}' }, key, { strict: true, configKey: 'ios.swiftPackages' })
    ).toThrow(
      'Its "apple.swiftPackages" value was probably edited by hand or written by another tool. ' +
        'Fix `ios.swiftPackages` in the expo-build-properties config and re-run `npx expo prebuild`.'
    );
  });

  it('advises fixing the value in the file without a config key', () => {
    const read = () => readJsonArrayProperty({ [key]: '{}' }, key, { strict: true });

    expect(read).toThrow(/Its "apple\.swiftPackages" value was probably edited by hand/);
    expect(read).toThrow(/Fix the "apple\.swiftPackages" value in the file/);
    expect(read).not.toThrow(/expo-build-properties/);
  });
});

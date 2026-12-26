import { vol } from 'memfs';

import rnFixture from '../../../prebuild/__tests__/fixtures/react-native-project';
import { resolveOptionsAsync } from '../resolveOptions';

describe(resolveOptionsAsync, () => {
  afterEach(() => vol.reset());

  it.each([
    { mode: 'development', variant: 'debug' },
    { mode: 'production', variant: 'release' },
  ] as const)(`resolves the $variant variant for $mode`, async ({ mode, variant }) => {
    vol.fromJSON(rnFixture, '/app');

    expect(
      await resolveOptionsAsync('/app', { mode, outputType: 'apk', buildCache: true })
    ).toEqual({
      mode,
      outputType: 'apk',
      buildCache: true,
      variant,
    });
  });

  it(`rejects a missing android project`, async () => {
    vol.fromJSON({ 'package.json': '{}' }, '/app');

    await expect(
      resolveOptionsAsync('/app', { mode: 'development', outputType: 'apk', buildCache: true })
    ).rejects.toThrow(
      'Android project not found in project: /app. You can generate a project with `npx expo prebuild`'
    );
  });

  it(`rejects a malformed android project`, async () => {
    vol.fromJSON({ 'android/build.gradle': '' }, '/app');

    await expect(
      resolveOptionsAsync('/app', { mode: 'development', outputType: 'apk', buildCache: true })
    ).rejects.toThrow(
      'The android project is malformed. You can regenerate it with `npx expo prebuild`'
    );
  });
});

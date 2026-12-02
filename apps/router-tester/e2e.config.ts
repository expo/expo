import { expoSimulators } from '@e2e-dev/eas';
import { mobile } from '@e2e-dev/mobile';
import type { E2EConfig } from 'e2e';

const app = { bundleId: 'dev.expo.routertester' };
const iosBuildId = process.env.E2E_IOS_BUILD_ID;
const androidBuildId = process.env.E2E_ANDROID_BUILD_ID;

export default {
  tests: 'e2e/**/*.e2e.ts',
  targets: [
    {
      name: 'ios',
      engine: mobile({
        platform: 'ios',
        device: iosBuildId ? expoSimulators({ buildId: iosBuildId }) : undefined,
        videoTouches: iosBuildId ? false : undefined,
      }),
      app,
    },
    {
      name: 'android',
      engine: mobile({
        platform: 'android',
        device: androidBuildId ? expoSimulators({ buildId: androidBuildId }) : undefined,
        videoTouches: androidBuildId ? false : undefined,
      }),
      app,
    },
  ],
  workers: 1,
  retries: 0,
} satisfies E2EConfig;

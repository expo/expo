import { expoSimulators } from '@e2e-dev/eas';
import { mobile } from '@e2e-dev/mobile';
import type { E2EConfig } from 'e2e';

const iosBuildId = process.env.ROUTER_TESTER_IOS_BUILD_ID;
const androidBuildId = process.env.ROUTER_TESTER_ANDROID_BUILD_ID;
const app = { bundleId: 'dev.expo.routertester' };

export default {
  tests: 'e2e/**/*.e2e.ts',
  targets: [
    {
      name: 'ios',
      engine: mobile({
        platform: 'ios',
        device: iosBuildId ? expoSimulators({ buildId: iosBuildId }) : undefined,
        // Drawing touches into an Expo Simulators recording outlasts cleanup, so no video is saved.
        videoTouches: !iosBuildId,
      }),
      app,
    },
    {
      name: 'android',
      engine: mobile({
        platform: 'android',
        device: androidBuildId ? expoSimulators({ buildId: androidBuildId }) : undefined,
      }),
      app,
    },
  ],
  workers: 1,
  retries: 0,
} satisfies E2EConfig;

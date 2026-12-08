import { expoSimulators } from '@e2e-dev/eas';
import { mobile } from '@e2e-dev/mobile';
import type { E2EConfig } from 'e2e';

import appConfig from './app.json';

const app = { bundleId: 'dev.expo.observe.demo' };
const projectId = appConfig.expo.extra.eas.projectId;
const iosBuildId = process.env.OBSERVE_TESTER_IOS_BUILD_ID;
const androidBuildId = process.env.OBSERVE_TESTER_ANDROID_BUILD_ID;

export default {
  tests: 'e2e/**/*.e2e.ts',
  targets: [
    {
      name: 'ios',
      engine: mobile({
        platform: 'ios',
        device: iosBuildId
          ? expoSimulators({ projectId, buildId: iosBuildId })
          : process.env.OBSERVE_E2E_IOS_DEVICE,
        // Drawing touches into a hosted iOS recording exceeds the runner's cleanup time.
        videoTouches: !iosBuildId,
      }),
      app,
    },
    {
      name: 'android',
      engine: mobile({
        platform: 'android',
        device: androidBuildId
          ? expoSimulators({ projectId, buildId: androidBuildId })
          : process.env.OBSERVE_E2E_ANDROID_DEVICE,
      }),
      app,
    },
  ],
  workers: 1,
  retries: 0,
} satisfies E2EConfig;

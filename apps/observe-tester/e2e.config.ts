import { expoSimulators } from '@e2e-dev/eas';
import { mobile } from '@e2e-dev/mobile';
import type { E2EConfig } from 'e2e';

const buildId = process.env.OBSERVE_ANDROID_BUILD_ID;

export default {
  tests: 'e2e/**/*.e2e.ts',
  targets: [
    {
      name: 'android',
      engine: mobile({
        platform: 'android',
        device: buildId
          ? expoSimulators({ buildId, projectId: process.env.OBSERVE_PROJECT_ID })
          : undefined,
      }),
      app: { bundleId: 'dev.expo.observe.demo' },
    },
  ],
  workers: 1,
  retries: 0,
} satisfies E2EConfig;

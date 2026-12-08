import { mobile } from '@e2e-dev/mobile';
import type { E2EConfig } from 'e2e';

const app = { bundleId: 'dev.expo.observe.demo' };

export default {
  tests: 'e2e/**/*.e2e.ts',
  targets: [
    {
      name: 'ios',
      engine: mobile({ platform: 'ios', device: process.env.OBSERVE_E2E_IOS_DEVICE }),
      app,
    },
    {
      name: 'android',
      engine: mobile({ platform: 'android', device: process.env.OBSERVE_E2E_ANDROID_DEVICE }),
      app,
    },
  ],
  workers: 1,
  retries: 0,
} satisfies E2EConfig;

import { mobile } from '@e2e-dev/mobile';
import type { E2EConfig } from 'e2e';

const app = { bundleId: 'dev.expo.routertester' };

export default {
  tests: 'e2e/**/*.e2e.ts',
  targets: [
    { name: 'ios', engine: mobile({ platform: 'ios' }), app },
    { name: 'android', engine: mobile({ platform: 'android' }), app },
  ],
  workers: 1,
  retries: 0,
} satisfies E2EConfig;

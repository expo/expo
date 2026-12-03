import { mobile } from '@e2e-dev/mobile';
import type { E2EConfig } from 'e2e';

import { easSimulatorDevice } from './eas-simulator-device';

const device = process.env.ROUTER_TESTER_EAS_BUILD_ID ? easSimulatorDevice() : undefined;
const app = { bundleId: 'dev.expo.routertester' };

export default {
  tests: 'e2e/**/*.e2e.ts',
  targets: [
    { name: 'ios', engine: mobile({ platform: 'ios', device }), app },
    { name: 'android', engine: mobile({ platform: 'android', device }), app },
  ],
  workers: 1,
  retries: 0,
} satisfies E2EConfig;

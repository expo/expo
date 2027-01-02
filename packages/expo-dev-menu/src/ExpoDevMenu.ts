import { requireOptionalNativeModule } from 'expo';

import type { ExpoDevMenu } from './ExpoDevMenu.types';

export default requireOptionalNativeModule<ExpoDevMenu>('ExpoDevMenu');

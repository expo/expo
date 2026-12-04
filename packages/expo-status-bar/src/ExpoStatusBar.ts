import { requireOptionalNativeModule, type NativeModule } from 'expo';

import type { VerticalBarBehaviorIOS } from './types';

declare class ExpoStatusBarModule extends NativeModule {
  setVerticalBarBehavior(behavior: VerticalBarBehaviorIOS): void;
}

export default requireOptionalNativeModule<ExpoStatusBarModule>('ExpoStatusBar');

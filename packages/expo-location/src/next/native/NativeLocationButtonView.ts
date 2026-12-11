import { requireNativeView } from 'expo';

import type { NativeLocationButtonViewProps } from './types/NativeLocationButtonView.types';

export const NativeLocationButtonView = requireNativeView<NativeLocationButtonViewProps>(
  'LocationModuleNext',
  'LocationButton'
);

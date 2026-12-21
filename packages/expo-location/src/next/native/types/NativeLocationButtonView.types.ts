import type { NativeSyntheticEvent } from 'react-native';

import type {
  LocationButtonAndroidText,
  LocationButtonError,
  LocationButtonProps,
  LocationPermissionResponse,
} from '../../types';

export type NativeLocationButtonViewProps = Omit<
  LocationButtonProps,
  'text' | 'onPermissionResult' | 'onError'
> & {
  text?: LocationButtonAndroidText;
  stretchesWidth?: boolean;
  onPermissionResult?: (event: NativeSyntheticEvent<LocationPermissionResponse>) => void;
  onError?: (event: NativeSyntheticEvent<LocationButtonError>) => void;
};

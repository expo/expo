import type { ColorValue, NativeSyntheticEvent, StyleProp } from 'react-native';

import type {
  LocationButtonAndroidText,
  LocationButtonError,
  LocationButtonPermissionResult,
  LocationButtonStyle,
} from '../../types';

export type NativeLocationButtonViewProps = {
  text?: LocationButtonAndroidText;
  backgroundColor?: ColorValue;
  tintColor?: ColorValue;
  cornerRadius?: number;
  style?: StyleProp<LocationButtonStyle>;
  onPermissionResult?: (event: NativeSyntheticEvent<LocationButtonPermissionResult>) => void;
  onError?: (event: NativeSyntheticEvent<LocationButtonError>) => void;
};

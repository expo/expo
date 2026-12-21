import type { ColorValue, NativeSyntheticEvent, StyleProp } from 'react-native';

import type {
  LocationButtonAndroidText,
  LocationButtonError,
  LocationButtonStyle,
  LocationPermissionResponse,
} from '../../types';

export type NativeLocationButtonViewProps = {
  text?: LocationButtonAndroidText;
  backgroundColor?: ColorValue;
  tintColor?: ColorValue;
  cornerRadius?: number;
  style?: StyleProp<LocationButtonStyle>;
  accessibilityLabel?: string;
  testID?: string;
  stretchesWidth?: boolean;
  onPermissionResult?: (event: NativeSyntheticEvent<LocationPermissionResponse>) => void;
  onError?: (event: NativeSyntheticEvent<LocationButtonError>) => void;
};

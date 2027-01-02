import { Platform, UnavailabilityError, requireNativeView } from 'expo';
import type { ComponentType } from 'react';
import { StyleSheet, type NativeSyntheticEvent } from 'react-native';

import type { NativeLocationButtonViewProps } from '../native/types/NativeLocationButtonView.types';
import type {
  LocationButtonError,
  LocationButtonProps,
  LocationPermissionResponse,
} from '../types';

let NativeLocationButtonView: ComponentType<NativeLocationButtonViewProps> | undefined;

/**
 * A button that asks for the precise location with a text that the user recognizes from the
 * system.
 *
 * On Android, the component renders the location button of the Android platform. On Android API
 * 37 and higher, the system handles the tap and can grant the location for the current session
 * only. On Android API 36 and lower, a tap asks for the precise location with the normal
 * permission dialog.
 *
 * On Android API 37 and higher, a system process draws the button above all views of the app
 * window. Other views cannot cover it and `zIndex` has no effect. A scroll view does not clip it,
 * so the button stays visible when it scrolls out of the scroll view. A separate window, such as
 * a `Modal`, does cover it. Put the button outside scrollable content, where no view overlaps it.
 *
 * The component is available on Android only. On other platforms, it throws an
 * `UnavailabilityError`.
 *
 * @example
 * ```tsx
 * {Platform.OS === 'android' && (
 *   <LocationButton
 *     text={{
 *       ios: LocationButtonIOSText.SHARE_CURRENT_LOCATION,
 *       android: LocationButtonAndroidText.SHARE_PRECISE_LOCATION,
 *     }}
 *     onPermissionResult={({ accuracy }) => {
 *       if (accuracy === LocationAccuracy.FULL) {
 *         Location.getPosition().then(setPosition);
 *       }
 *     }}
 *     onError={({ message }) => console.warn(message)}
 *   />
 * )}
 * ```
 * @platform android
 */
export function LocationButton(props: LocationButtonProps) {
  if (Platform.OS !== 'android') {
    throw new UnavailabilityError('expo-location', 'LocationButton');
  }
  NativeLocationButtonView ??= requireNativeView<NativeLocationButtonViewProps>(
    'LocationModuleNext',
    'LocationButton'
  );
  const { text, style, onPermissionResult, onError } = props;
  const stretchesWidth = StyleSheet.flatten(style)?.alignSelf === 'stretch';

  return (
    <NativeLocationButtonView
      {...props}
      text={text?.android}
      stretchesWidth={stretchesWidth}
      onPermissionResult={(event: NativeSyntheticEvent<LocationPermissionResponse>) => {
        const { status, granted, canAskAgain, expires, scope, accuracy } = event.nativeEvent;
        onPermissionResult?.({ status, granted, canAskAgain, expires, scope, accuracy });
      }}
      onError={(event: NativeSyntheticEvent<LocationButtonError>) => {
        onError?.({ code: event.nativeEvent.code, message: event.nativeEvent.message });
      }}
    />
  );
}

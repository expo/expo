import type { ColorValue, StyleProp, ViewStyle } from 'react-native';

/**
 * Shape of the native event passed to `onChange`.
 * Matches `@react-native-segmented-control/segmented-control`.
 */
export type NativeSegmentedControlChangeEvent = {
  nativeEvent: {
    selectedSegmentIndex: number;
    value: string;
  };
};

/**
 * Shape of the native event passed to `onChange`.
 * Matches `@react-native-segmented-control/segmented-control`.
 * @deprecated use NativeSegmentedControlChangeEvent
 */
export type NativeSegmentedControlIOSChangeEvent = NativeSegmentedControlChangeEvent;

export interface SegmentedControlProps {
  /**
   * The labels for the control's segment buttons, in order.
   */
  values?: string[];
  /**
   * The index of the selected segment.
   */
  selectedIndex?: number;
  /**
   * If `false`, the user cannot interact with the control.
   * @default true
   */
  enabled?: boolean;
  /**
   * Called when the user taps a segment.
   * The event carries `nativeEvent.selectedSegmentIndex` and `nativeEvent.value`.
   */
  onChange?: (event: NativeSegmentedControlChangeEvent) => void;
  /**
   * Called when the user taps a segment. Receives the segment's string value.
   */
  onValueChange?: (value: string) => void;
  /**
   * Accent color of the control.
   */
  tintColor?: string;
  /**
   * Overrides the control's appearance irrespective of the system theme.
   */
  appearance?: 'dark' | 'light';
  /**
   * Seed color used to generate a Material 3 palette (`SchemeTonalSpot`) for the control.
   * When omitted, the palette follows the device wallpaper on Android 12+ (Material You)
   * or the static Material 3 baseline otherwise.
   * @platform android
   */
  seedColor?: ColorValue;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /**
   * The name of the control that screen readers announce.
   * @platform ios
   */
  accessibilityLabel?: string;
}

/**
 * Builds a synthetic `onChange` event matching the community library shape.
 */
export function buildChangeEvent(index: number, value: string): NativeSegmentedControlChangeEvent {
  return {
    nativeEvent: {
      selectedSegmentIndex: index,
      value,
    },
  };
}

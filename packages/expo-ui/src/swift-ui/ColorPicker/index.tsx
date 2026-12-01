import { useCallback } from 'react';
import { type NativeSyntheticEvent, processColor } from 'react-native';

import { type CommonViewModifierProps } from '../types';
import { requireExpoUIView, withModifiers } from '../utils';

export interface ColorPickerProps extends CommonViewModifierProps {
  /**
   * The currently selected color in the format `#RRGGBB` or `#RRGGBBAA`.
   */
  selection: string | null;
  /**
   * A label displayed on the `ColorPicker`.
   */
  label?: string;
  /**
   * Callback function that is called when a new color is selected.
   */
  onSelectionChange?: (value: string) => void;
  /**
   * Whether the color picker should support opacity.
   */
  supportsOpacity?: boolean;
}

type onSelectionChangeEvent = NativeSyntheticEvent<{ value: string }>;

const ColorPickerNativeView = requireExpoUIView<
  Omit<ColorPickerProps, 'selection' | 'onSelectionChange'> & {
    selection: ReturnType<typeof processColor>;
    onSelectionChange: (event: onSelectionChangeEvent) => void;
  }
>('ColorPickerView');

/**
 * Renders a `ColorPicker` component using SwiftUI.
 * @platform ios
 */
export function ColorPicker({ selection, onSelectionChange, ...restProps }: ColorPickerProps) {
  const onNativeValueChanged = useCallback(
    (event: onSelectionChangeEvent) => {
      onSelectionChange?.(event.nativeEvent.value);
    },
    [onSelectionChange]
  );
  return (
    <ColorPickerNativeView
      {...withModifiers(restProps)}
      selection={processColor(selection || '')}
      onSelectionChange={onNativeValueChanged}
    />
  );
}

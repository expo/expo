import { requireOptionalNative } from 'expo';
import type { ComponentType } from 'react';

import { Slot } from '../SlotView';
import type { MenuProps } from './types';

export type { MenuProps } from './types';

type NativeMenuProps = Omit<MenuProps, 'label' | 'onPrimaryAction'> & {
  label?: string;
  hasPrimaryAction?: boolean;
  onPrimaryAction?: () => void;
};

// Only iOS has native views in `expo.packages`. Android also loads this file
// (through `@expo/ui/swift-ui`), and there `requireNative` would throw.
const MenuNativeView: ComponentType<NativeMenuProps> = requireOptionalNative('@expo/ui')?.MenuView;

/**
 * Displays a dropdown menu when tapped.
 */
export function Menu(props: MenuProps) {
  const { label, children, systemImage, onPrimaryAction, ...rest } = props;

  const isStringLabel = typeof label === 'string';

  return (
    <MenuNativeView
      label={isStringLabel ? label : undefined}
      systemImage={systemImage}
      hasPrimaryAction={onPrimaryAction != null}
      onPrimaryAction={onPrimaryAction}
      {...rest}>
      {!isStringLabel && <Slot name="label">{label}</Slot>}
      {children}
    </MenuNativeView>
  );
}

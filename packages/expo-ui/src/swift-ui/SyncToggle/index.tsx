import { requireOptionalNative, type SharedObject } from 'expo';
import { type SFSymbol } from 'sf-symbols-typescript';

import { type ObservableState, useWorkletProp } from '../../State';
import { createViewModifierEventListener } from '../modifiers/utils';
import { type CommonViewModifierProps } from '../types';

export interface SyncToggleProps extends CommonViewModifierProps {
  /**
   * An observable state that drives the toggle.
   * Create one with `useNativeState(false)`.
   */
  isOn: ObservableState<boolean>;
  /**
   * A string that describes the purpose of the toggle.
   */
  label?: string;
  /**
   * The name of the SF Symbol to display alongside the label.
   */
  systemImage?: SFSymbol;
  /**
   * A worklet callback that runs synchronously on the UI thread when the toggle changes.
   * Must be marked with the `'worklet'` directive.
   */
  onIsOnChangeSync?: (isOn: boolean) => void;
}

type NativeSyncToggleProps = Omit<SyncToggleProps, 'onIsOnChangeSync'> & {
  onIsOnChangeSync?: SharedObject | null;
};

// Only iOS has native views in `expo.packages`. Android also loads this file
// (through `@expo/ui/swift-ui`), and there `requireNative` would throw.
const SyncToggleNativeView: React.ComponentType<NativeSyncToggleProps> =
  requireOptionalNative('@expo/ui')?.SyncToggleView;

/**
 * A toggle driven by observable native state.
 * Use `useNativeState(false)` to create the state.
 */
export function SyncToggle(props: SyncToggleProps) {
  const { isOn, onIsOnChangeSync, modifiers, ...restProps } = props;
  const workletCallback = useWorkletProp(onIsOnChangeSync, 'onIsOnChangeSync');

  return (
    <SyncToggleNativeView
      {...restProps}
      isOn={isOn}
      onIsOnChangeSync={workletCallback}
      modifiers={modifiers}
      {...(modifiers ? createViewModifierEventListener(modifiers) : undefined)}
    />
  );
}

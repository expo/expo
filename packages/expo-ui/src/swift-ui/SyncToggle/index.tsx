import { type SharedObject } from 'expo';
import { type SFSymbol } from 'sf-symbols-typescript';

import { type ObservableState, useWorkletProp } from '../../State';
import { type CommonViewModifierProps } from '../types';
import { requireExpoUIView, withModifiers } from '../utils';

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

const SyncToggleNativeView = requireExpoUIView<NativeSyncToggleProps>('SyncToggleView');

/**
 * A toggle driven by observable native state.
 * Use `useNativeState(false)` to create the state.
 */
export function SyncToggle(props: SyncToggleProps) {
  const { isOn, onIsOnChangeSync, ...restProps } = props;
  const workletCallback = useWorkletProp(onIsOnChangeSync, 'onIsOnChangeSync');

  return (
    <SyncToggleNativeView
      {...withModifiers(restProps)}
      isOn={isOn}
      onIsOnChangeSync={workletCallback}
    />
  );
}

import { requireNativeView } from 'expo';
import { useState } from 'react';
import type { NativeSyntheticEvent } from 'react-native';
import type { SFSymbol } from 'sf-symbols-typescript';

import { createViewModifierEventListener } from '../modifiers/utils';
import { type CommonViewModifierProps } from '../types';

export interface ToggleProps extends CommonViewModifierProps {
  /**
   * A Boolean value that determines the on/off state of the toggle.
   */
  isOn?: boolean;
  /**
   * A string that describes the purpose of the toggle.
   */
  label?: string;
  /**
   * The name of the SF Symbol to display alongside the label.
   */
  systemImage?: SFSymbol;
  /**
   * A callback that is called when the toggle's state changes.
   * @param isOn The new state of the toggle.
   */
  onIsOnChange?: (isOn: boolean) => void;
  /**
   * Custom content for the toggle label. Use multiple `Text` views where
   * the first represents the title and the second represents the subtitle.
   */
  children?: React.ReactNode;
}

type NativeToggleProps = Omit<ToggleProps, 'onIsOnChange'> & {
  mostRecentEventCount: number;
  onIsOnChange: (event: NativeSyntheticEvent<{ isOn: boolean; eventCount: number }>) => void;
};

const ToggleNativeView: React.ComponentType<NativeToggleProps> = requireNativeView(
  'ExpoUI',
  'ToggleView'
);

/**
 * A control that toggles between on and off states.
 */
export function Toggle(props: ToggleProps) {
  const { children, onIsOnChange, modifiers, ...restProps } = props;
  const [mostRecentEventCount, setMostRecentEventCount] = useState(0);

  const baseProps = {
    ...restProps,
    modifiers,
    ...(modifiers ? createViewModifierEventListener(modifiers) : undefined),
    mostRecentEventCount,
    onIsOnChange: ({
      nativeEvent: { isOn, eventCount },
    }: NativeSyntheticEvent<{ isOn: boolean; eventCount: number }>) => {
      setMostRecentEventCount(eventCount);
      return onIsOnChange?.(isOn);
    },
  };

  return <ToggleNativeView {...baseProps}>{children}</ToggleNativeView>;
}

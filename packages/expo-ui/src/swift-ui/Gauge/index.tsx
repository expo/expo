import { requireNativeView } from 'expo';

import { Slot } from '../SlotView';
import { type CommonViewModifierProps } from '../types';
import { withModifiers } from '../utils';

export interface GaugeProps extends CommonViewModifierProps {
  /**
   * The current value of the gauge.
   */
  value: number;
  /**
   * The minimum value of the gauge range.
   * @default 0
   */
  min?: number;
  /**
   * The maximum value of the gauge range.
   * @default 1
   */
  max?: number;
  /**
   * A label describing the gauge's purpose.
   */
  children?: React.ReactNode;
  /**
   * A label showing the current value. Use `Text` or `Label` to display the value.
   */
  currentValueLabel?: React.ReactNode;
  /**
   * A label showing the minimum value. Use `Text` or `Label` to display the value.
   */
  minimumValueLabel?: React.ReactNode;
  /**
   * A label showing the maximum value. Use `Text` or `Label` to display the value.
   */
  maximumValueLabel?: React.ReactNode;
}

type NativeGaugeProps = Omit<
  GaugeProps,
  'currentValueLabel' | 'minimumValueLabel' | 'maximumValueLabel'
> & {
  children?: React.ReactNode;
};

const GaugeNativeView: React.ComponentType<NativeGaugeProps> = requireNativeView(
  'ExpoUI',
  'GaugeView'
);

/**
 * Renders a SwiftUI `Gauge` component.
 */
export function Gauge(props: GaugeProps) {
  const { children, currentValueLabel, minimumValueLabel, maximumValueLabel, ...restProps } = props;

  return (
    <GaugeNativeView {...withModifiers(restProps)}>
      {children && <Slot name="label">{children}</Slot>}
      {currentValueLabel && <Slot name="currentValue">{currentValueLabel}</Slot>}
      {minimumValueLabel && <Slot name="minimumValue">{minimumValueLabel}</Slot>}
      {maximumValueLabel && <Slot name="maximumValue">{maximumValueLabel}</Slot>}
    </GaugeNativeView>
  );
}

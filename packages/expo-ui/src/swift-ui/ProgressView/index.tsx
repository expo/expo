import { requireNativeView } from 'expo';

import { type ClosedRangeDate, type CommonViewModifierProps } from '../types';
import { withModifiers } from '../utils';

export interface ProgressViewProps extends CommonViewModifierProps {
  /**
   * The current progress value. A value between `0` and `1`.
   * When `undefined`, the progress view displays an indeterminate indicator.
   */
  value?: number | null;
  /**
   * The lower and upper bounds for automatic timer progress.
   * @platform ios 16.0+
   * @platform tvos 16.0+
   */
  timerInterval?: ClosedRangeDate;
  /**
   * A Boolean value that determines whether the view empties or fills as time passes. If `true`, which is the default, the view empties.
   * @default true
   * @platform ios 16.0+
   * @platform tvos 16.0+
   */
  countsDown?: boolean;
  /**
   * A label describing the progress view's purpose.
   */
  children?: React.ReactNode;
}

type NativeProgressViewProps = Omit<ProgressViewProps, 'timerInterval'> & {
  timerInterval?: { lower: number; upper: number };
};

const NativeProgressView: React.ComponentType<NativeProgressViewProps> = requireNativeView(
  'ExpoUI',
  'ProgressView'
);

/**
 * Renders a SwiftUI `ProgressView` component.
 */
export function ProgressView(props: ProgressViewProps) {
  const { timerInterval, ...restProps } = props;
  return (
    <NativeProgressView
      {...withModifiers(restProps)}
      timerInterval={
        timerInterval
          ? {
              lower: timerInterval.lower.getTime(),
              upper: timerInterval.upper.getTime(),
            }
          : undefined
      }
    />
  );
}

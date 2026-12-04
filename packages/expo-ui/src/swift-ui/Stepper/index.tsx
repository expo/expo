import { type ViewEvent } from '../../types';
import { type CommonViewModifierProps } from '../types';
import { requireExpoUIView, withModifiers } from '../utils';

export interface StepperProps extends CommonViewModifierProps {
  /**
   * The label text displayed with the stepper.
   */
  label: string;
  /**
   * The current value of the stepper.
   */
  value?: number;
  /**
   * The step value for increment/decrement operations.
   */
  step?: number;
  /**
   * The minimum value allowed.
   */
  min?: number;
  /**
   * The maximum value allowed.
   */
  max?: number;
  /**
   * Called when the stepper value changes.
   */
  onValueChange: (value: number) => void;
}

type NativeStepperProps = Omit<StepperProps, 'onValueChange'> &
  ViewEvent<'onValueChange', { value: number }>;

const StepperNativeView = requireExpoUIView<NativeStepperProps>('StepperView');

function transformStepperProps(props: StepperProps): NativeStepperProps {
  return {
    ...withModifiers(props),
    onValueChange: ({ nativeEvent: { value } }) => {
      props.onValueChange(value);
    },
  };
}

export function Stepper(props: StepperProps) {
  return <StepperNativeView {...transformStepperProps(props)} />;
}

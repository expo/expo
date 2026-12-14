import { type CommonViewModifierProps } from '../types';
import { requireExpoUIView, withModifiers } from '../utils';

export interface FormProps extends CommonViewModifierProps {
  /**
   * The content of the form.
   */
  children: React.ReactNode;
}

const FormNativeView = requireExpoUIView<FormProps>('FormView');

export function Form(props: FormProps) {
  return <FormNativeView {...withModifiers(props)} />;
}

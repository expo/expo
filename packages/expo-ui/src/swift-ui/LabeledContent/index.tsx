import { Slot } from '../SlotView';
import { type CommonViewModifierProps } from '../types';
import { requireExpoUIView, withModifiers } from '../utils';

export interface LabeledContentProps extends CommonViewModifierProps {
  /**
   * The label to be displayed in the labeled content.
   */
  label?: string | React.ReactNode;
  children: React.ReactNode;
}

const LabeledContentNativeView = requireExpoUIView<LabeledContentProps>('LabeledContentView');

/**
 * LabeledContent component uses the native [LabeledContent](https://developer.apple.com/documentation/swiftui/labeledcontent) component.
 * A container for attaching a label to a value-bearing view.
 * @platform ios 16.0+
 * @platform tvos 16.0+
 */
export function LabeledContent(props: LabeledContentProps) {
  const { label, children, ...restProps } = props;

  const isLabelString = typeof label === 'string';

  return (
    <LabeledContentNativeView
      label={isLabelString ? label : undefined}
      {...withModifiers(restProps)}>
      {label && !isLabelString && <Slot name="label">{label}</Slot>}
      <Slot name="content">{children}</Slot>
    </LabeledContentNativeView>
  );
}

import { requireOptionalNative } from 'expo';

import { Slot } from '../SlotView';
import { createViewModifierEventListener } from '../modifiers/utils';
import { type CommonViewModifierProps } from '../types';

export interface LabeledContentProps extends CommonViewModifierProps {
  /**
   * The label to be displayed in the labeled content.
   */
  label?: string | React.ReactNode;
  children: React.ReactNode;
}

// Only iOS has native views in `expo.packages`. Android also loads this file
// (through `@expo/ui/swift-ui`), and there `requireNative` would throw.
const LabeledContentNativeView: React.ComponentType<LabeledContentProps> =
  requireOptionalNative('@expo/ui')?.LabeledContentView;

/**
 * LabeledContent component uses the native [LabeledContent](https://developer.apple.com/documentation/swiftui/labeledcontent) component.
 * A container for attaching a label to a value-bearing view.
 * @platform ios 16.0+
 * @platform tvos 16.0+
 */
export function LabeledContent(props: LabeledContentProps) {
  const { modifiers, label, children, ...restProps } = props;

  const isLabelString = typeof label === 'string';

  return (
    <LabeledContentNativeView
      modifiers={modifiers}
      label={isLabelString ? label : undefined}
      {...(modifiers ? createViewModifierEventListener(modifiers) : undefined)}
      {...restProps}>
      {label && !isLabelString && <Slot name="label">{label}</Slot>}
      <Slot name="content">{children}</Slot>
    </LabeledContentNativeView>
  );
}

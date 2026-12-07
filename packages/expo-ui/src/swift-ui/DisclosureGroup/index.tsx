import { type ViewEvent } from '../../types';
import { Slot } from '../SlotView';
import { type CommonViewModifierProps } from '../types';
import { requireExpoUIView, withModifiers } from '../utils';

export interface DisclosureGroupProps extends CommonViewModifierProps {
  /**
   * Text label for the disclosure group. Use `DisclosureGroup.Label` for custom label content.
   */
  label?: string;
  children: React.ReactNode;
  /**
   * Controls whether the disclosure group is expanded.
   */
  isExpanded?: boolean;
  /**
   * A callback that is called when the expansion state changes.
   */
  onIsExpandedChange?: (isExpanded: boolean) => void;
}

type StateChangeEvent = ViewEvent<'onIsExpandedChange', { isExpanded: boolean }>;

type NativeDisclosureGroupProps = Omit<DisclosureGroupProps, 'onIsExpandedChange'> &
  StateChangeEvent;

const DisclosureGroupNativeView =
  requireExpoUIView<NativeDisclosureGroupProps>('DisclosureGroupView');

function Label({ children }: { children: React.ReactNode }) {
  return <Slot name="label">{children}</Slot>;
}

function DisclosureGroupComponent(props: DisclosureGroupProps) {
  const { onIsExpandedChange, ...rest } = props;

  function handleStateChange(event: { nativeEvent: { isExpanded: boolean } }) {
    onIsExpandedChange?.(event.nativeEvent.isExpanded);
  }

  return (
    <DisclosureGroupNativeView {...withModifiers(rest)} onIsExpandedChange={handleStateChange} />
  );
}

DisclosureGroupComponent.Label = Label;

export { DisclosureGroupComponent as DisclosureGroup };

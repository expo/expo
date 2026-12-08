import { requireNativeView } from 'expo';

import { Slot } from '../SlotView';
import { type Alignment, type CommonViewModifierProps } from '../types';
import { withModifiers } from '../utils';

export interface OverlayProps extends CommonViewModifierProps {
  children: React.ReactNode;
  /**
   * The alignment of the overlay content relative to the base content.
   * @default 'center'
   */
  alignment?: Alignment;
}

const OverlayNativeView: React.ComponentType<OverlayProps> = requireNativeView(
  'ExpoUI',
  'OverlayView'
);

function OverlayContent(props: { children: React.ReactNode }) {
  return <Slot name="content">{props.children}</Slot>;
}

Overlay.Content = OverlayContent;

export function Overlay(props: OverlayProps) {
  return <OverlayNativeView {...withModifiers(props)} />;
}

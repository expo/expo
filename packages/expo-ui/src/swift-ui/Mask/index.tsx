import { requireNativeView } from 'expo';

import { Slot } from '../SlotView';
import { type Alignment, type CommonViewModifierProps } from '../types';
import { withModifiers } from '../utils';

export interface MaskProps extends CommonViewModifierProps {
  children: React.ReactNode;
  /**
   * The alignment of the mask content relative to the base content.
   * @default 'center'
   */
  alignment?: Alignment;
}

const MaskNativeView: React.ComponentType<MaskProps> = requireNativeView('ExpoUI', 'MaskView');

function MaskContent(props: { children: React.ReactNode }) {
  return <Slot name="content">{props.children}</Slot>;
}

Mask.Content = MaskContent;

export function Mask(props: MaskProps) {
  return <MaskNativeView {...withModifiers(props)} />;
}

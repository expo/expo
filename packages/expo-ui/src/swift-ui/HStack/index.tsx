import { requireNativeView } from 'expo';

import { type CommonViewModifierProps } from '../types';
import { withModifiers } from '../utils';

export interface HStackProps extends CommonViewModifierProps {
  children: React.ReactNode;
  /**
   * The spacing between children.
   */
  spacing?: number;
  /**
   * The vertical alignment of children within the stack.
   */
  alignment?: 'top' | 'center' | 'bottom' | 'firstTextBaseline' | 'lastTextBaseline';
  /**
   * When `true`, a child percentage is a fraction of this stack.
   * Universal `Row` sets this. Leave it unset to keep the SwiftUI `HStack`.
   * @hidden
   */
  resolvesChildPercentages?: boolean;
}

const HStackNativeView: React.ComponentType<HStackProps> = requireNativeView(
  'ExpoUI',
  'HStackView'
);

export function HStack(props: HStackProps) {
  return <HStackNativeView {...withModifiers(props)} />;
}

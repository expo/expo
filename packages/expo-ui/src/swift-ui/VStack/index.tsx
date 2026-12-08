import { requireNativeView } from 'expo';

import { type CommonViewModifierProps } from '../types';
import { withModifiers } from '../utils';

export interface VStackProps extends CommonViewModifierProps {
  children: React.ReactNode;
  /**
   * The horizontal alignment of children within the stack.
   */
  alignment?: 'leading' | 'center' | 'trailing';
  /**
   * The spacing between children.
   */
  spacing?: number;
  /**
   * When `true`, a child percentage is a fraction of this stack.
   * Universal `Column` sets this. Leave it unset to keep the SwiftUI `VStack`.
   * @hidden
   */
  resolvesChildPercentages?: boolean;
}

const VStackNativeView: React.ComponentType<VStackProps> = requireNativeView(
  'ExpoUI',
  'VStackView'
);

export function VStack(props: VStackProps) {
  return <VStackNativeView {...withModifiers(props)} />;
}

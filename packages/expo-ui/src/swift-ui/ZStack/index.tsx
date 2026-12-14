import { requireNativeView } from 'expo';

import { type Alignment, type CommonViewModifierProps } from '../types';
import { withModifiers } from '../utils';

export interface ZStackProps extends CommonViewModifierProps {
  children: React.ReactNode;
  /**
   * The alignment of children within the stack.
   */
  alignment?: Alignment;
}

const ZStackNativeView: React.ComponentType<ZStackProps> = requireNativeView(
  'ExpoUI',
  'ZStackView'
);

export function ZStack(props: ZStackProps) {
  return <ZStackNativeView {...withModifiers(props)} />;
}

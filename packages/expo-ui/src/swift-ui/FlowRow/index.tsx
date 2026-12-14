import { type CommonViewModifierProps } from '../types';
import { requireExpoUIView, withModifiers } from '../utils';

export interface FlowRowProps extends CommonViewModifierProps {
  /** The views to arrange in rows. */
  children: React.ReactNode;
  /**
   * The horizontal spacing between adjacent views, in points.
   * @default 0
   */
  horizontalSpacing?: number;
  /**
   * The vertical spacing between rows, in points.
   * @default 0
   */
  verticalSpacing?: number;
}

const FlowRowNativeView = requireExpoUIView<FlowRowProps>('FlowRowView');

/** Arranges children horizontally and wraps them onto new rows as needed. */
export function FlowRow(props: FlowRowProps) {
  return <FlowRowNativeView {...withModifiers(props)} />;
}

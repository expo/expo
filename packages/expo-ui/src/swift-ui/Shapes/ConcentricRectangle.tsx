import type { CommonViewModifierProps } from '../types';
import { requireExpoUIView, withModifiers } from '../utils';

export type CornerStyleConfig =
  | {
      type: 'concentric';
      minimumRadius?: number;
    }
  | {
      type: 'fixed';
      radius: number;
    };

export interface ConcentricRectangleCornerParams {
  topLeadingCorner?: CornerStyleConfig;
  topTrailingCorner?: CornerStyleConfig;
  bottomLeadingCorner?: CornerStyleConfig;
  bottomTrailingCorner?: CornerStyleConfig;
}

export interface ConcentricRectangleProps extends CommonViewModifierProps {
  corners?: ConcentricRectangleCornerParams;
}

export const EdgeCornerStyle = {
  concentric: (minimumRadius?: number): CornerStyleConfig => ({
    type: 'concentric',
    minimumRadius,
  }),
  fixed: (radius: number): CornerStyleConfig => ({
    type: 'fixed',
    radius,
  }),
};

const ConcentricRectangleNativeView =
  requireExpoUIView<ConcentricRectangleProps>('ConcentricRectangleView');

export function ConcentricRectangle(props: ConcentricRectangleProps) {
  return <ConcentricRectangleNativeView {...withModifiers(props)} />;
}

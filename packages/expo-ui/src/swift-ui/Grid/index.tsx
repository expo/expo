import React from 'react';

import { type CommonViewModifierProps } from '../types';
import { requireExpoUIView, withModifiers } from '../utils';

export interface GridProps extends CommonViewModifierProps {
  /**
   * The guide for aligning the child views within the space allocated for a given cell. The default is center.
   */
  alignment?:
    | 'center'
    | 'leading'
    | 'trailing'
    | 'top'
    | 'bottom'
    | 'topLeading'
    | 'topTrailing'
    | 'bottomLeading'
    | 'bottomTrailing'
    | 'centerFirstTextBaseline'
    | 'centerLastTextBaseline'
    | 'leadingFirstTextBaseline'
    | 'leadingLastTextBaseline'
    | 'trailingFirstTextBaseline'
    | 'trailingLastTextBaseline';
  /**
   * The vertical distance between each cell, given in points. The value is nil by default, which results in a default distance between cells that’s appropriate for the platform.
   */
  verticalSpacing?: number;
  /**
   * The horizontal distance between each cell, given in points. The value is nil by default, which results in a default distance between cells that’s appropriate for the platform.
   */
  horizontalSpacing?: number;
  children: React.ReactNode;
}

const GridNativeView = requireExpoUIView<GridProps>('GridView');
const GridRowNativeView = requireExpoUIView<{ children: React.ReactNode }>('GridRowView');

const GridRow: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return <GridRowNativeView>{children}</GridRowNativeView>;
};

Grid.Row = GridRow;

/**
 * Grid component uses the native [Grid](https://developer.apple.com/documentation/swiftui/grid) component.
 */
export function Grid(props: GridProps) {
  return <GridNativeView {...withModifiers(props)} />;
}

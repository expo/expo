import type { ReactNode, Ref } from 'react';

export type MultiColumnName = 'primary' | 'supplementary' | 'secondary';

export interface MultiColumnRef {
  /** Shows a column when the native layout supports showing it. */
  show(column: MultiColumnName): void;
  /** Hides a column when the native layout supports hiding it. */
  hide(column: MultiColumnName): void;
}

export interface MultiColumnProps {
  /** The leading column on iOS and the drawer content on Android. */
  primary?: ReactNode;
  /** The middle column on iOS and the list pane on Android. Requires `primary`. */
  supplementary?: ReactNode;
  /** The main content. On iOS, pass `ExperimentalStack` as the sole child for native Split integration. */
  secondary: ReactNode;
  /** Reports the foreground column in compact layouts and drawer changes on Android. */
  onForegroundColumnChange?: (column: MultiColumnName) => void;
  /** Controls native column presentation. */
  ref?: Ref<MultiColumnRef>;
}

export function hasColumnContent(node: ReactNode) {
  return node != null && typeof node !== 'boolean';
}

export function validateColumns(hasPrimary: boolean, hasSupplementary: boolean) {
  if (hasSupplementary && !hasPrimary) {
    throw new Error(
      'MultiColumn received a supplementary column without a primary column. The supplementary column is shown between the primary and the secondary column. Pass the primary prop, or move the content to primary.'
    );
  }
}

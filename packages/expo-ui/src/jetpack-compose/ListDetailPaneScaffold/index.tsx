import type { ReactNode, Ref } from 'react';

import { type ModifierConfig } from '../../types';
import { Slot } from '../SlotView';
import {
  NativeThreePaneScaffold,
  requireNativeThreePaneScaffoldView,
} from '../ThreePaneScaffold/NativeThreePaneScaffold';
import type {
  ThreePaneScaffoldDestinationItem,
  ThreePaneScaffoldNavigator,
  ThreePaneScaffoldValue,
} from '../ThreePaneScaffold/types';

export type * from '../ThreePaneScaffold/types';

/**
 * A pane of the list-detail scaffold. Mirrors Compose's `ListDetailPaneScaffoldRole`.
 */
export type ListDetailPaneScaffoldRole = 'list' | 'detail';

export type ListDetailPaneScaffoldRef = ThreePaneScaffoldNavigator<ListDetailPaneScaffoldRole>;

export type ListDetailPaneScaffoldProps = {
  /**
   * Controls the navigator imperatively.
   */
  ref?: Ref<ListDetailPaneScaffoldRef>;
  /**
   * The navigator history when the component mounts. Later changes have no effect.
   * When omitted or empty, the history has one `list` entry.
   * Mirrors the `initialDestinationHistory` parameter of `rememberListDetailPaneScaffoldNavigator`.
   * To open a detail directly, start the history with the list entry, for example
   * `[{ pane: 'list' }, { pane: 'detail', contentKey: '1' }]`. On a narrow window, going back then
   * returns to the list. On a wide window, both entries show the same panes, so use
   * `navigateBack('popLatest')` to remove the detail entry.
   */
  initialDestinationHistory?: ThreePaneScaffoldDestinationItem<ListDetailPaneScaffoldRole>[];
  /**
   * Called on mount and each time the visible panes change, for example after navigation or a window size change.
   */
  onScaffoldValueChange?: (value: ThreePaneScaffoldValue<ListDetailPaneScaffoldRole>) => void;
  /**
   * Called on mount and each time the latest entry of the navigator history changes.
   * It is not called when a new latest entry is equal to the previous one.
   */
  onCurrentDestinationChange?: (
    destination: ThreePaneScaffoldDestinationItem<ListDetailPaneScaffoldRole>
  ) => void;
  /**
   * Modifiers for the component.
   */
  modifiers?: ModifierConfig[];
  /**
   * `ListPane` and `DetailPane` slots.
   */
  children: ReactNode;
};

const NativeView = requireNativeThreePaneScaffoldView<ListDetailPaneScaffoldRole>(
  'ListDetailPaneScaffoldView'
);

/**
 * The content of the list pane.
 */
function ListPane(props: { children: ReactNode }) {
  return <Slot slotName="listPane">{props.children}</Slot>;
}

/**
 * The content of the detail pane.
 */
function DetailPane(props: { children: ReactNode }) {
  return <Slot slotName="detailPane">{props.children}</Slot>;
}

/**
 * A layout that shows a list pane and a detail pane side by side on a wide window,
 * and one pane on a narrow window. Matches Compose's `ListDetailPaneScaffold`, with its
 * state held by a `ThreePaneScaffoldNavigator`.
 *
 * It does not handle the system Back gesture. Call `navigateBack` on the ref to go back.
 *
 * The window width, not the size of the component, decides how many panes are visible.
 * Two panes show at the expanded width class (840dp and wider).
 *
 * @platform android
 */
export function ListDetailPaneScaffold(props: ListDetailPaneScaffoldProps) {
  return <NativeThreePaneScaffold {...props} NativeView={NativeView} />;
}

ListDetailPaneScaffold.ListPane = ListPane;
ListDetailPaneScaffold.DetailPane = DetailPane;

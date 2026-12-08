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
 * A pane of the supporting-pane scaffold. Mirrors Compose's `SupportingPaneScaffoldRole`.
 */
export type SupportingPaneScaffoldRole = 'main' | 'supporting';

export type SupportingPaneScaffoldRef = ThreePaneScaffoldNavigator<SupportingPaneScaffoldRole>;

export type SupportingPaneScaffoldProps = {
  /**
   * Controls the navigator imperatively.
   */
  ref?: Ref<SupportingPaneScaffoldRef>;
  /**
   * The navigator history when the component mounts. Later changes have no effect.
   * When omitted or empty, the history has one `main` entry.
   * Mirrors the `initialDestinationHistory` parameter of `rememberSupportingPaneScaffoldNavigator`.
   * To open the supporting pane directly, start the history with the main entry, for example
   * `[{ pane: 'main' }, { pane: 'supporting', contentKey: '1' }]`. On a narrow window, going back then
   * returns to the main pane. On a wide window, both entries show the same panes, so use
   * `navigateBack('popLatest')` to remove the supporting entry.
   */
  initialDestinationHistory?: ThreePaneScaffoldDestinationItem<SupportingPaneScaffoldRole>[];
  /**
   * How the supporting pane adapts when only one pane fits the window width.
   * Mirrors the `supportingPaneAdaptStrategy` parameter of `SupportingPaneScaffoldDefaults.adaptStrategies`.
   * - `reflow`: On a window that is 900dp or taller, or in tabletop posture, the supporting pane shows
   *   under the main pane, also while the main pane is the current destination. On other windows,
   *   only the current destination shows.
   * - `hide`: Only the current destination shows, so the main pane shows alone until you call
   *   `navigateTo('supporting')`.
   *
   * Set it when the component mounts.
   * @default 'reflow'
   */
  supportingPaneAdaptStrategy?: 'reflow' | 'hide';
  /**
   * Called on mount and each time the visible panes change, for example after navigation or a window size change.
   */
  onScaffoldValueChange?: (value: ThreePaneScaffoldValue<SupportingPaneScaffoldRole>) => void;
  /**
   * Called on mount and each time the latest entry of the navigator history changes.
   * It is not called when a new latest entry is equal to the previous one.
   */
  onCurrentDestinationChange?: (
    destination: ThreePaneScaffoldDestinationItem<SupportingPaneScaffoldRole>
  ) => void;
  /**
   * Modifiers for the component.
   */
  modifiers?: ModifierConfig[];
  /**
   * `MainPane` and `SupportingPane` slots.
   */
  children: ReactNode;
};

const NativeView = requireNativeThreePaneScaffoldView<SupportingPaneScaffoldRole>(
  'SupportingPaneScaffoldView'
);

/**
 * The content of the main pane.
 */
function MainPane(props: { children: ReactNode }) {
  return <Slot slotName="mainPane">{props.children}</Slot>;
}

/**
 * The content of the supporting pane.
 */
function SupportingPane(props: { children: ReactNode }) {
  return <Slot slotName="supportingPane">{props.children}</Slot>;
}

/**
 * A layout that shows a main pane and a supporting pane with related content.
 * Matches Compose's `SupportingPaneScaffold`, with its state held by a `ThreePaneScaffoldNavigator`.
 *
 * On a window 840dp or wider, both panes show side by side. On a narrower window that is 900dp
 * or taller, or in tabletop posture, the supporting pane shows under the main pane (`reflowed`).
 * On a narrower window that is less than 900dp tall, only the main pane shows until you call
 * `navigateTo('supporting')`. Set `supportingPaneAdaptStrategy` to `'hide'` to show one pane on
 * every narrower window.
 *
 * It does not handle the system Back gesture. Call `navigateBack` on the ref to go back.
 *
 * The window size, not the size of the component, decides how panes are shown.
 *
 * @platform android
 */
export function SupportingPaneScaffold(props: SupportingPaneScaffoldProps) {
  return <NativeThreePaneScaffold {...props} NativeView={NativeView} />;
}

SupportingPaneScaffold.MainPane = MainPane;
SupportingPaneScaffold.SupportingPane = SupportingPane;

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
   * To open the supporting pane directly, start with the main entry, for example
   * `[{ pane: 'main' }, { pane: 'supporting', contentKey: '1' }]`.
   */
  initialDestinationHistory?: ThreePaneScaffoldDestinationItem<SupportingPaneScaffoldRole>[];
  /**
   * How the supporting pane adapts when only one pane fits the window width.
   * Mirrors the `supportingPaneAdaptStrategy` parameter of `SupportingPaneScaffoldDefaults.adaptStrategies`.
   * - `reflow`: The supporting pane can show under the main pane.
   * - `hide`: Only the current destination shows.
   *
   * A change applies right away.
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
 * Shows a main pane and a supporting pane with related content. Matches Compose's
 * `SupportingPaneScaffold`. The window size decides how the panes show.
 *
 * It does not handle the system Back gesture. Call `navigateBack` on the ref to go back.
 *
 * @platform android
 */
export function SupportingPaneScaffold(props: SupportingPaneScaffoldProps) {
  return <NativeThreePaneScaffold {...props} NativeView={NativeView} />;
}

SupportingPaneScaffold.MainPane = MainPane;
SupportingPaneScaffold.SupportingPane = SupportingPane;

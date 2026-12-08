import type { ReactNode, Ref } from 'react';

import { type ModifierConfig } from '../../types';
import { Slot } from '../SlotView';
import {
  NativeThreePaneScaffold,
  requireNativeThreePaneScaffoldView,
} from '../ThreePaneScaffold/NativeThreePaneScaffold';
import type {
  BackNavigationBehavior,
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

export type NavigableSupportingPaneScaffoldProps = SupportingPaneScaffoldProps & {
  /**
   * Which entries the system Back gesture removes.
   * @default 'popUntilScaffoldValueChange'
   */
  defaultBackBehavior?: BackNavigationBehavior;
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
 * `navigateTo('supporting')`.
 *
 * It does not handle the system Back gesture. Call `navigateBack` on the ref to go back,
 * or use `NavigableSupportingPaneScaffold`.
 *
 * The window size, not the size of the component, decides how panes are shown.
 *
 * @platform android
 */
export function SupportingPaneScaffold(props: SupportingPaneScaffoldProps) {
  return <NativeThreePaneScaffold {...props} NativeView={NativeView} navigable={false} />;
}

SupportingPaneScaffold.MainPane = MainPane;
SupportingPaneScaffold.SupportingPane = SupportingPane;

/**
 * A `SupportingPaneScaffold` that also handles the system Back gesture.
 * Matches Compose's `NavigableSupportingPaneScaffold`.
 *
 * When predictive back is on (`android.predictiveBackGestureEnabled: true` in the app config),
 * the scaffold handles Back before React Native's `BackHandler` while the navigator can go back,
 * and shows a predictive back animation. With the default (`false`), React Native gets Back first.
 * The scaffold then handles Back only when no `BackHandler` listener does. In an Expo Router app,
 * that is usually only on the first route.
 *
 * @platform android
 */
export function NavigableSupportingPaneScaffold(props: NavigableSupportingPaneScaffoldProps) {
  return <NativeThreePaneScaffold {...props} NativeView={NativeView} navigable />;
}

NavigableSupportingPaneScaffold.MainPane = MainPane;
NavigableSupportingPaneScaffold.SupportingPane = SupportingPane;

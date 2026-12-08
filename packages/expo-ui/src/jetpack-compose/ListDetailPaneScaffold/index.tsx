import { requireNativeView } from 'expo';
import type { ComponentType, ReactNode, Ref } from 'react';

import { type ModifierConfig, type ViewEvent } from '../../types';
import { Slot } from '../SlotView';
import { createViewModifierEventListener } from '../modifiers/utils';

/**
 * A pane of the list-detail scaffold. Mirrors Compose's `ListDetailPaneScaffoldRole`.
 */
export type ListDetailPaneScaffoldRole = 'list' | 'detail';

/**
 * How a pane is shown. Mirrors Compose's `PaneAdaptedValue`.
 */
export type PaneAdaptedValue = 'expanded' | 'hidden';

/**
 * The visible state of each pane. Mirrors Compose's `ThreePaneScaffoldValue`, keyed by pane role.
 * On a narrow window, one pane is `expanded`. On a wide window, both panes can be `expanded`.
 */
export type ThreePaneScaffoldValue = Record<ListDetailPaneScaffoldRole, PaneAdaptedValue>;

/**
 * An entry of the navigator history. Mirrors Compose's `ThreePaneScaffoldDestinationItem`.
 */
export type ThreePaneScaffoldDestinationItem = {
  /**
   * The pane that is active for this entry.
   */
  pane: ListDetailPaneScaffoldRole;
  /**
   * An app-defined key for the content of the pane, for example the ID of the selected item.
   */
  contentKey?: string | null;
};

/**
 * Which entries the navigator removes when it goes back. Mirrors Compose's `BackNavigationBehavior`.
 * - `popLatest`: Removes the latest entry.
 * - `popUntilScaffoldValueChange`: Removes entries until the visible panes change.
 * - `popUntilCurrentDestinationChange`: Removes entries until the active pane changes.
 * - `popUntilContentChange`: Removes entries until the content key or the visible panes change.
 */
export type BackNavigationBehavior =
  | 'popLatest'
  | 'popUntilScaffoldValueChange'
  | 'popUntilCurrentDestinationChange'
  | 'popUntilContentChange';

export type ListDetailPaneScaffoldRef = {
  /**
   * Adds an entry to the navigator history and animates the panes to show it.
   * Mirrors Compose's `ThreePaneScaffoldNavigator.navigateTo`.
   */
  navigateTo: (pane: ListDetailPaneScaffoldRole, contentKey?: string | null) => Promise<void>;
  /**
   * Removes entries from the navigator history and animates the panes to the previous state.
   * Mirrors Compose's `ThreePaneScaffoldNavigator.navigateBack`.
   * @param backNavigationBehavior Which entries to remove. Defaults to `popUntilScaffoldValueChange`.
   * @returns A promise that resolves to `false` when there is no entry to go back to. The history then stays the same.
   */
  navigateBack: (backNavigationBehavior?: BackNavigationBehavior) => Promise<boolean>;
};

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
   * `[{ pane: 'list' }, { pane: 'detail', contentKey: '1' }]`, so that going back returns to the list.
   */
  initialDestinationHistory?: ThreePaneScaffoldDestinationItem[];
  /**
   * Called on mount and each time the visible panes change, for example after navigation or a window size change.
   */
  onScaffoldValueChange?: (value: ThreePaneScaffoldValue) => void;
  /**
   * Called on mount and each time the latest entry of the navigator history changes.
   * It is not called when a new latest entry is equal to the previous one.
   */
  onCurrentDestinationChange?: (destination: ThreePaneScaffoldDestinationItem) => void;
  /**
   * Modifiers for the component.
   */
  modifiers?: ModifierConfig[];
  /**
   * `ListPane` and `DetailPane` slots.
   */
  children: ReactNode;
};

export type NavigableListDetailPaneScaffoldProps = ListDetailPaneScaffoldProps & {
  /**
   * Which entries the system Back gesture removes.
   * @default 'popUntilScaffoldValueChange'
   */
  defaultBackBehavior?: BackNavigationBehavior;
};

type NativeListDetailPaneScaffoldProps = Omit<
  NavigableListDetailPaneScaffoldProps,
  'onScaffoldValueChange' | 'onCurrentDestinationChange'
> &
  ViewEvent<'onScaffoldValueChange', ThreePaneScaffoldValue> &
  ViewEvent<'onCurrentDestinationChange', ThreePaneScaffoldDestinationItem> & {
    navigable: boolean;
  };

const NativeView: ComponentType<NativeListDetailPaneScaffoldProps> = requireNativeView(
  'ExpoUI',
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

function NativeListDetailPaneScaffold(
  props: NavigableListDetailPaneScaffoldProps & { navigable: boolean }
) {
  const { modifiers, onScaffoldValueChange, onCurrentDestinationChange, ...restProps } = props;
  return (
    <NativeView
      {...restProps}
      modifiers={modifiers}
      {...(modifiers ? createViewModifierEventListener(modifiers) : undefined)}
      onScaffoldValueChange={
        onScaffoldValueChange ? ({ nativeEvent }) => onScaffoldValueChange(nativeEvent) : undefined
      }
      onCurrentDestinationChange={
        onCurrentDestinationChange
          ? ({ nativeEvent }) => onCurrentDestinationChange(nativeEvent)
          : undefined
      }
    />
  );
}

/**
 * A layout that shows a list pane and a detail pane side by side on a wide window,
 * and one pane on a narrow window. Matches Compose's `ListDetailPaneScaffold`, with its
 * state held by a `ThreePaneScaffoldNavigator`.
 *
 * It does not handle the system Back gesture. Call `navigateBack` on the ref to go back,
 * or use `NavigableListDetailPaneScaffold`.
 *
 * The window width, not the size of the component, decides how many panes are visible.
 * Two panes show at the expanded width class (840dp and wider).
 *
 * @platform android
 */
export function ListDetailPaneScaffold(props: ListDetailPaneScaffoldProps) {
  return <NativeListDetailPaneScaffold {...props} navigable={false} />;
}

ListDetailPaneScaffold.ListPane = ListPane;
ListDetailPaneScaffold.DetailPane = DetailPane;

/**
 * A `ListDetailPaneScaffold` that also handles the system Back gesture.
 * Matches Compose's `NavigableListDetailPaneScaffold`.
 *
 * When predictive back is on (`android.predictiveBackGestureEnabled: true` in the app config),
 * the scaffold handles Back before React Native's `BackHandler` while the navigator can go back,
 * and shows a predictive back animation. With the default (`false`), React Native gets Back first.
 * The scaffold then handles Back only when no `BackHandler` listener does. In an Expo Router app,
 * that is usually only on the first route.
 *
 * @platform android
 */
export function NavigableListDetailPaneScaffold(props: NavigableListDetailPaneScaffoldProps) {
  return <NativeListDetailPaneScaffold {...props} navigable />;
}

NavigableListDetailPaneScaffold.ListPane = ListPane;
NavigableListDetailPaneScaffold.DetailPane = DetailPane;

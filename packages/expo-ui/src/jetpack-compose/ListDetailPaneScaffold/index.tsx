import { requireNativeView } from 'expo';
import type { ReactNode, Ref } from 'react';

import { type ModifierConfig, type ViewEvent } from '../../types';
import { Slot } from '../SlotView';
import { createViewModifierEventListener } from '../modifiers/utils';
import type {
  ThreePaneScaffoldDestinationItem,
  ThreePaneScaffoldNavigator,
  ThreePaneScaffoldValue,
} from './types';

export type * from './types';

/**
 * A pane of the list-detail scaffold. Mirrors Compose's `ListDetailPaneScaffoldRole`.
 */
export type ListDetailPaneScaffoldRole = 'list' | 'detail';

/**
 * Ref type of `ListDetailPaneScaffold`, which exposes `navigateTo` and `navigateBack`.
 */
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
   * To open a detail directly, start with the list entry, for example
   * `[{ pane: 'list' }, { pane: 'detail', contentKey: '1' }]`.
   */
  initialDestinationHistory?: ThreePaneScaffoldDestinationItem<ListDetailPaneScaffoldRole>[];
  /**
   * Called on mount and each time the visible panes change, for example after navigation or a window size change.
   */
  onScaffoldValueChange?: (value: ThreePaneScaffoldValue<ListDetailPaneScaffoldRole>) => void;
  /**
   * Called when the latest entry of the navigator history changes after mount.
   * Use `initialDestinationHistory` to determine the initial destination.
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

type NativeListDetailPaneScaffoldProps = Omit<
  ListDetailPaneScaffoldProps,
  'onScaffoldValueChange' | 'onCurrentDestinationChange'
> &
  ViewEvent<'onScaffoldValueChange', ThreePaneScaffoldValue<ListDetailPaneScaffoldRole>> &
  ViewEvent<
    'onCurrentDestinationChange',
    ThreePaneScaffoldDestinationItem<ListDetailPaneScaffoldRole>
  >;

const NativeView = requireNativeView<NativeListDetailPaneScaffoldProps>(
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

/**
 * Shows a list pane and a detail pane. Matches Compose's `ListDetailPaneScaffold`.
 * Both panes show on a window 840dp or wider. A narrower window shows one pane.
 *
 * It does not handle the system Back gesture. Call `navigateBack` on the ref to go back.
 *
 * @experimental
 * @platform android
 */
export function ListDetailPaneScaffold(props: ListDetailPaneScaffoldProps) {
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

ListDetailPaneScaffold.ListPane = ListPane;
ListDetailPaneScaffold.DetailPane = DetailPane;

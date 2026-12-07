import { requireNativeView } from 'expo';
import type { ComponentType, ReactNode, Ref } from 'react';

import { type ModifierConfig } from '../../types';
import { createViewModifierEventListener } from '../modifiers/utils';
import type {
  BackNavigationBehavior,
  ThreePaneScaffoldDestinationItem,
  ThreePaneScaffoldNavigator,
  ThreePaneScaffoldValue,
} from './types';

type NativeThreePaneScaffoldViewProps<Role extends string> = {
  ref?: Ref<ThreePaneScaffoldNavigator<Role>>;
  navigable?: boolean;
  defaultBackBehavior?: BackNavigationBehavior;
  initialDestinationHistory?: ThreePaneScaffoldDestinationItem<Role>[];
  modifiers?: ModifierConfig[];
  children: ReactNode;
  // Written out instead of `ViewEvent`, which TypeScript cannot resolve for a generic `Role`.
  onScaffoldValueChange?: (event: { nativeEvent: ThreePaneScaffoldValue<Role> }) => void;
  onCurrentDestinationChange?: (event: {
    nativeEvent: ThreePaneScaffoldDestinationItem<Role>;
  }) => void;
};

type NativeThreePaneScaffoldProps<Role extends string> = Omit<
  NativeThreePaneScaffoldViewProps<Role>,
  'onScaffoldValueChange' | 'onCurrentDestinationChange'
> & {
  onScaffoldValueChange?: (value: ThreePaneScaffoldValue<Role>) => void;
  onCurrentDestinationChange?: (destination: ThreePaneScaffoldDestinationItem<Role>) => void;
  NativeView: ComponentType<NativeThreePaneScaffoldViewProps<Role>>;
};

/**
 * Loads the native view of a pane scaffold.
 */
export function requireNativeThreePaneScaffoldView<Role extends string>(
  viewName: string
): ComponentType<NativeThreePaneScaffoldViewProps<Role>> {
  return requireNativeView('ExpoUI', viewName);
}

/**
 * Passes the props of a pane scaffold to its native view and unwraps the native events.
 */
export function NativeThreePaneScaffold<Role extends string>({
  NativeView,
  modifiers,
  onScaffoldValueChange,
  onCurrentDestinationChange,
  ...restProps
}: NativeThreePaneScaffoldProps<Role>) {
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

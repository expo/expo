'use client';

import { type ComponentProps } from 'react';
import { createStandardNavigator } from 'standard-navigation';

import { useRequiredScreensBelow } from '../layouts/stack-utils/requiredScreensBelow';
import { PaneLayoutRouter } from '../pane-layout/router';
import { usePaneLayoutScreenOptions } from '../pane-layout/usePaneLayoutScreenOptions';
import type {
  ParamListBase,
  StackNavigationState,
  StackRouterOptions,
} from '../react-navigation/native';
import { integrateWithRouterInternal } from '../standard-navigation';
import { ListDetailContent } from './ListDetailContent';

const ListDetailNavigator = integrateWithRouterInternal<
  object,
  StackNavigationState<ParamListBase>,
  Record<string, never>,
  object,
  StackRouterOptions
>(
  createStandardNavigator<object, Record<string, never>, object>(ListDetailContent),
  PaneLayoutRouter,
  // The list stays visible next to the focused detail.
  { activityDefaultThreshold: 2 },
  // Adds the list route below a detail that opens without it, for example from a deep link.
  useRequiredScreensBelow
);

export type ListDetailProps = ComponentProps<typeof ListDetailNavigator>;

/**
 * A layout that shows a list and the selected detail. The anchor route, or `index` when the layout
 * has no anchor, is the list pane. Every other route is the detail pane.
 *
 * On Android, it uses `ListDetailPaneScaffold` from `@expo/ui`. At the expanded width (840dp and
 * wider), the list and the detail show side by side. On a narrower window, the detail replaces the
 * list. Selecting another detail replaces the current detail, so Back always returns to the list.
 * On a wide window, Back from a detail clears the selection and leaves the detail pane empty.
 *
 * On iOS and web, it shows one route at a time.
 *
 * @platform android
 */
export const ListDetail = Object.assign(
  function ListDetail(props: ListDetailProps) {
    const screenOptions = usePaneLayoutScreenOptions(
      props.screenOptions,
      'ListDetail could not find its list route, because the layout has no `index` route and no `unstable_settings.anchor`. Add an `index` route for the list pane, or set `unstable_settings.anchor` to the list route.'
    );
    return <ListDetailNavigator {...props} screenOptions={screenOptions} />;
  },
  {
    Screen: ListDetailNavigator.Screen,
    Protected: ListDetailNavigator.Protected,
  }
);

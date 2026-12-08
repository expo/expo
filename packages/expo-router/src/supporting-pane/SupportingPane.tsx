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
import { SupportingPaneContent } from './SupportingPaneContent';

const SupportingPaneNavigator = integrateWithRouterInternal<
  object,
  StackNavigationState<ParamListBase>,
  Record<string, never>,
  object,
  StackRouterOptions
>(
  createStandardNavigator<object, Record<string, never>, object>(SupportingPaneContent),
  PaneLayoutRouter,
  // The main route stays visible next to the focused supporting route.
  { activityDefaultThreshold: 2 },
  // Adds the main route below a supporting route that opens without it, for example from a deep link.
  useRequiredScreensBelow
);

export type SupportingPaneProps = ComponentProps<typeof SupportingPaneNavigator>;

/**
 * A layout that shows a main pane and a supporting pane with related content. The anchor route, or
 * `index` when the layout has no anchor, is the main pane. Every other route is the supporting pane.
 *
 * On Android, it uses `SupportingPaneScaffold` from `@expo/ui`. At the expanded width (840dp and
 * wider), the panes show side by side. On a narrower window that is 900dp or taller, or in tabletop
 * posture, the supporting pane shows under the main pane. On other narrower windows, the supporting
 * route replaces the main route. The supporting pane is empty while no supporting route is open. Opening another
 * supporting route replaces the current one, so Back always returns to the main route.
 *
 * On iOS and web, it shows one route at a time.
 *
 * @platform android
 */
export const SupportingPane = Object.assign(
  function SupportingPane(props: SupportingPaneProps) {
    const screenOptions = usePaneLayoutScreenOptions(
      props.screenOptions,
      'SupportingPane could not find its main route, because the layout has no `index` route and no `unstable_settings.anchor`. Add an `index` route for the main pane, or set `unstable_settings.anchor` to the main route.'
    );
    return <SupportingPaneNavigator {...props} screenOptions={screenOptions} />;
  },
  {
    Screen: SupportingPaneNavigator.Screen,
    Protected: SupportingPaneNavigator.Protected,
  }
);

import { Fragment } from 'react';
import { Text, View } from 'react-native';
import { type NavigatorArgs } from 'standard-navigation';

import { findFocusedRoute } from '../../fork/findFocusedRoute';
import { usePathname } from '../../hooks/usePathname';
import { router } from '../../imperative-api';
import type { ParamListBase } from '../../react-navigation/core';
import {
  TabRouter,
  type TabNavigationState,
  type TabRouterOptions,
} from '../../react-navigation/routers';
import { act, renderRouter, screen } from '../../testing-library';
import {
  appendMissingPlaceholderTabDescriptors,
  appendMissingPlaceholderTabRoutes,
} from '../appendMissingPlaceholderTabRoutes';
import { createStandardRouterNavigator } from '../index';

// Integration: useBuildHref through the real useStateForPath → getRouteInfoFromState pipeline, resolving
// hrefs for a real navigator's routes via renderRouter. Isolated nesting logic is unit-tested in
// useBuildHref.test.ios.tsx.
const contentSpy = jest.fn();

function NavigatorContent(args: NavigatorArgs<Record<string, never>, Record<string, never>>) {
  contentSpy(args);
  return (
    <>
      {args.state.routes.map((r) => (
        <Fragment key={r.key}>{args.descriptors[r.key]!.render()}</Fragment>
      ))}
    </>
  );
}

const StandardTabs = createStandardRouterNavigator<
  Record<string, never>,
  TabNavigationState<ParamListBase>,
  Record<string, never>,
  object,
  TabRouterOptions
>(NavigatorContent, TabRouter, {
  processDescriptors: appendMissingPlaceholderTabDescriptors,
  processState: appendMissingPlaceholderTabRoutes,
});

describe('useBuildHref (integration)', () => {
  it('resolves real hrefs (index → /, group segment stripped) for navigator routes', async () => {
    await renderRouter({
      _layout: () => (
        <StandardTabs>
          <StandardTabs.Screen name="index" />
          <StandardTabs.Screen name="(group)/feed" />
        </StandardTabs>
      ),
      index: () => <View testID="index" />,
      '(group)/feed': () => <View testID="feed" />,
    });
    const lastArgs = () =>
      contentSpy.mock.calls.at(-1)![0] as NavigatorArgs<
        Record<string, never>,
        Record<string, never>
      >;

    expect(
      lastArgs()
        .state.routes.map((r) => r.href)
        .sort()
    ).toEqual(['/', '/feed']);
  });

  it('round-trips escaped catch-all segments through a navigator href', async () => {
    const result = await renderRouter(
      {
        _layout: () => (
          <StandardTabs>
            <StandardTabs.Screen name="index" />
            <StandardTabs.Screen name="docs/[...slug]" />
          </StandardTabs>
        ),
        index: () => <View />,
        'docs/[...slug]': function Docs() {
          return <Text testID="pathname">{usePathname()}</Text>;
        },
      },
      { initialUrl: '/docs/a%2Fb/intro/c%252Fd?view=full#details' }
    );

    const { state } = contentSpy.mock.lastCall![0];
    const href = state.routes[state.index].href ?? '';
    expect(href).toBe('/docs/a%2Fb/intro/c%252Fd?view=full#details');

    await act(() => router.navigate('/'));
    expect(findFocusedRoute(result.getRouterState()!)?.name).toBe('index');

    await act(() => router.navigate(href));

    expect(findFocusedRoute(result.getRouterState()!)?.params).toEqual({
      slug: ['a/b', 'intro', 'c%2Fd'],
      view: 'full',
      '#': 'details',
    });
    expect(screen.getByTestId('pathname')).toHaveTextContent('/docs/a/b/intro/c/d', {
      exact: true,
    });
  });
});

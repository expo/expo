import { act, render, renderHook } from '@testing-library/react-native';
import * as React from 'react';
import { Text } from 'react-native';

import type { ParamListBase } from '../../routers';
import { Screen } from '../Screen';
import { createNavigationContainerRef } from '../createNavigationContainerRef';
import {
  FocusedRouteKeyContext,
  IsFocusedContext,
  useIsFocused,
  useIsRouteFocused,
} from '../useIsFocused';
import { useNavigationBuilder } from '../useNavigationBuilder';
import { useRoute } from '../useRoute';
import { BaseNavigationContainer } from './__fixtures__/BaseNavigationContainer';
import { MockRouter, MockRouterKey } from './__fixtures__/MockRouter';

beforeEach(() => {
  MockRouterKey.current = 0;
});

test('uses the focus context without a navigation object', async () => {
  const Test = () => {
    const isFocused = useIsFocused();

    return <Text>{isFocused ? 'focused' : 'unfocused'}</Text>;
  };

  const root = await render(
    <IsFocusedContext.Provider value>
      <Test />
    </IsFocusedContext.Provider>
  );

  expect(root).toMatchInlineSnapshot(`
    <Text>
      focused
    </Text>
  `);
});

test.each([
  {
    routeKey: undefined,
    parentIsFocused: undefined,
    focusedRouteKey: 'route',
    expected: true,
  },
  {
    routeKey: undefined,
    parentIsFocused: false,
    focusedRouteKey: 'route',
    expected: false,
  },
  {
    routeKey: undefined,
    parentIsFocused: true,
    focusedRouteKey: 'route',
    expected: true,
  },
  {
    routeKey: 'route',
    parentIsFocused: undefined,
    focusedRouteKey: 'route',
    expected: true,
  },
  {
    routeKey: 'route',
    parentIsFocused: true,
    focusedRouteKey: 'other',
    expected: false,
  },
  {
    routeKey: 'route',
    parentIsFocused: false,
    focusedRouteKey: 'route',
    expected: false,
  },
])(
  'returns $expected for route $routeKey with parent focus $parentIsFocused and focused route $focusedRouteKey',
  async ({ routeKey, parentIsFocused, focusedRouteKey, expected }) => {
    const wrapper = ({ children }: React.PropsWithChildren) => (
      <IsFocusedContext.Provider value={parentIsFocused}>
        <FocusedRouteKeyContext.Provider value={focusedRouteKey}>
          {children}
        </FocusedRouteKeyContext.Provider>
      </IsFocusedContext.Provider>
    );

    const { result } = await renderHook(() => useIsRouteFocused(routeKey), {
      wrapper,
    });

    expect(result.current).toBe(expected);
  }
);

test('returns correct focus state after conditional rendering', async () => {
  const TestNavigator = (props: any): any => {
    const { state, descriptors, NavigationContent } = useNavigationBuilder(MockRouter, props);
    const focusedRouteKey = state.routes[state.index]?.key;

    return (
      <NavigationContent>
        {focusedRouteKey ? descriptors[focusedRouteKey]?.render() : null}
      </NavigationContent>
    );
  };

  const TestScreen = () => {
    const route = useRoute();
    const isFocused = useIsFocused();

    // Ensure that there is no tearing
    expect(isFocused).toBe(true);

    return <Text>{`${route.name}, ${isFocused ? 'focused' : 'not-focused'}`}</Text>;
  };

  const navigation = createNavigationContainerRef<ParamListBase>();

  let update: (condition: boolean) => void;

  const Test = () => {
    const [condition, setCondition] = React.useState(false);

    update = setCondition;

    return (
      <BaseNavigationContainer ref={navigation}>
        <TestNavigator>
          {condition ? (
            <Screen name="bar" component={TestScreen} />
          ) : (
            <Screen name="foo" component={TestScreen} />
          )}
        </TestNavigator>
      </BaseNavigationContainer>
    );
  };

  const element = await render(<Test />);

  expect(element).toMatchInlineSnapshot(`
    <Text>
      foo, focused
    </Text>
  `);

  await act(() => update(true));

  expect(element).toMatchInlineSnapshot(`
    <Text>
      bar, focused
    </Text>
  `);
});

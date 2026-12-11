/** @jest-environment jsdom */
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  jest,
  test,
} from '@jest/globals';
import { fireEvent, render } from '@testing-library/react';

import { NavigationContainer } from '../../core/__tests__/__fixtures__/NavigationContainer';
import {
  createTestState,
  expectNoUnexpectedWarnings,
  initialState,
} from '../../core/__tests__/__fixtures__/renderTestState';
import { useHeaderHeight } from '../../elements';
import { createNativeStackNavigator, type NativeStackScreenProps } from '../index';

type StackParamList = {
  A: undefined;
  B: undefined;
};

type NestedStackParamList = {
  C: undefined;
};

const nestedInitialState = createTestState(['A', 'B'], { B: ['C'] });

expectNoUnexpectedWarnings();

const resizeObserverDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');

beforeAll(() => {
  // The web Stack observes its frame, which jsdom does not implement.
  Object.defineProperty(globalThis, 'ResizeObserver', {
    configurable: true,
    value: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
});

afterAll(() => {
  if (resizeObserverDescriptor) {
    Object.defineProperty(globalThis, 'ResizeObserver', resizeObserverDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, 'ResizeObserver');
  }
});

describe('useHeaderHeight in native-stack', () => {
  beforeEach(() => {
    // Keep the default height before React Native Web measures the header in jsdom.
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('returns header height on Web', () => {
    let headerHeight;
    const Test = ({ navigation }: NativeStackScreenProps<StackParamList>) => {
      headerHeight = useHeaderHeight();
      return <button onClick={() => navigation.navigate('B')}>Go to B</button>;
    };

    const Stack = createNativeStackNavigator<StackParamList>();

    const { getByRole } = render(
      <NavigationContainer initialState={initialState}>
        <Stack.Navigator>
          <Stack.Screen name="A" component={Test} />
          <Stack.Screen name="B" component={Test} />
        </Stack.Navigator>
      </NavigationContainer>
    );

    expect(headerHeight).toBe(64);
    fireEvent.click(getByRole('button', { name: 'Go to B' }));
    expect(headerHeight).toBe(64);
  });

  test("doesn't return header height with headerShown: false on Web", () => {
    let headerHeight;
    const Test = ({ navigation }: NativeStackScreenProps<StackParamList>) => {
      headerHeight = useHeaderHeight();
      return <button onClick={() => navigation.navigate('B')}>Go to B</button>;
    };

    const Stack = createNativeStackNavigator<StackParamList>();

    const { getByRole } = render(
      <NavigationContainer initialState={initialState}>
        <Stack.Navigator>
          <Stack.Screen name="A" component={Test} options={{ headerShown: false }} />
          <Stack.Screen name="B" component={Test} />
        </Stack.Navigator>
      </NavigationContainer>
    );

    expect(headerHeight).toBe(0);
    fireEvent.click(getByRole('button', { name: 'Go to B' }));
    expect(headerHeight).toBe(64);
  });

  test('returns header height in nested stack on Web', () => {
    let headerHeight;
    const Test = ({ navigation }: NativeStackScreenProps<StackParamList>) => {
      headerHeight = useHeaderHeight();
      return <button onClick={() => navigation.navigate('B')}>Go to B</button>;
    };

    const Stack = createNativeStackNavigator<StackParamList>();
    const NestedStack = createNativeStackNavigator<NestedStackParamList>();

    const { getByRole } = render(
      <NavigationContainer initialState={nestedInitialState}>
        <Stack.Navigator>
          <Stack.Screen name="A" component={Test} />
          <Stack.Screen name="B">
            {() => (
              <NestedStack.Navigator>
                <NestedStack.Screen name="C" component={Test} />
              </NestedStack.Navigator>
            )}
          </Stack.Screen>
        </Stack.Navigator>
      </NavigationContainer>
    );

    expect(headerHeight).toBe(64);
    fireEvent.click(getByRole('button', { name: 'Go to B' }));
    expect(headerHeight).toBe(64);
  });

  test('returns parent header height in nested stack when headerShown: false on Web', () => {
    let headerHeight;
    const Test = ({ navigation }: NativeStackScreenProps<StackParamList>) => {
      headerHeight = useHeaderHeight();
      return <button onClick={() => navigation.navigate('B')}>Go to B</button>;
    };

    const Stack = createNativeStackNavigator<StackParamList>();
    const NestedStack = createNativeStackNavigator<NestedStackParamList>();

    const { getByRole } = render(
      <NavigationContainer initialState={nestedInitialState}>
        <Stack.Navigator>
          <Stack.Screen name="A" component={Test} />
          <Stack.Screen name="B">
            {() => (
              <NestedStack.Navigator>
                <NestedStack.Screen name="C" component={Test} options={{ headerShown: false }} />
              </NestedStack.Navigator>
            )}
          </Stack.Screen>
        </Stack.Navigator>
      </NavigationContainer>
    );

    expect(headerHeight).toBe(64);
    fireEvent.click(getByRole('button', { name: 'Go to B' }));
    expect(headerHeight).toBe(64);
  });

  test('returns header height 0 in nested stack when headerShown: false on both screens on Web', () => {
    let headerHeight;
    const Test = ({ navigation }: NativeStackScreenProps<StackParamList>) => {
      headerHeight = useHeaderHeight();
      return <button onClick={() => navigation.navigate('B')}>Go to B</button>;
    };

    const Stack = createNativeStackNavigator<StackParamList>();
    const NestedStack = createNativeStackNavigator<NestedStackParamList>();

    const { getByRole } = render(
      <NavigationContainer initialState={nestedInitialState}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="A" component={Test} />
          <Stack.Screen name="B">
            {() => (
              <NestedStack.Navigator screenOptions={{ headerShown: false }}>
                <NestedStack.Screen name="C" component={Test} />
              </NestedStack.Navigator>
            )}
          </Stack.Screen>
        </Stack.Navigator>
      </NavigationContainer>
    );

    expect(headerHeight).toBe(0);
    fireEvent.click(getByRole('button', { name: 'Go to B' }));
    expect(headerHeight).toBe(0);
  });
});

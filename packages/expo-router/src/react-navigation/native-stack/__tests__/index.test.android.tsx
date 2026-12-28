import { describe, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render } from '@testing-library/react-native';
import { Button } from 'react-native';

import { NavigationContainer } from '../../core/__tests__/__fixtures__/NavigationContainer';
import {
  createTestState,
  expectNoUnexpectedWarnings,
  initialState,
} from '../../core/__tests__/__fixtures__/renderTestState';
import { useHeaderHeight } from '../../elements';
import { createNativeStackNavigator, type NativeStackScreenProps } from '../index';

// The native screens debug container mounts React Native's unrelated LogBox subscription UI.
jest.mock('react-native/Libraries/LogBox/LogBoxNotificationContainer', () => () => null);

type StackParamList = {
  A: undefined;
  B: undefined;
};

type NestedStackParamList = {
  C: undefined;
};

const nestedInitialState = createTestState(['A', 'B'], { B: ['C'] });

expectNoUnexpectedWarnings();

describe('useHeaderHeight in native-stack', () => {
  test('returns header height on Android', async () => {
    let headerHeight;
    const Test = ({ navigation }: NativeStackScreenProps<StackParamList>) => {
      headerHeight = useHeaderHeight();
      return <Button onPress={() => navigation.navigate('B')} title="Go to B" />;
    };

    const Stack = createNativeStackNavigator<StackParamList>();

    const { findByText } = await render(
      <NavigationContainer initialState={initialState}>
        <Stack.Navigator>
          <Stack.Screen name="A" component={Test} />
          <Stack.Screen name="B" component={Test} />
        </Stack.Navigator>
      </NavigationContainer>
    );

    expect(headerHeight).toBe(56);
    await act(async () => {
      await fireEvent.press(await findByText(/go to b/i));
    });
    expect(headerHeight).toBe(56);
  });

  test('returns header height with transparent header on Android', async () => {
    let headerHeight;
    const Test = ({ navigation }: NativeStackScreenProps<StackParamList>) => {
      headerHeight = useHeaderHeight();
      return <Button onPress={() => navigation.navigate('B')} title="Go to B" />;
    };

    const Stack = createNativeStackNavigator<StackParamList>();

    const { findByText } = await render(
      <NavigationContainer initialState={initialState}>
        <Stack.Navigator>
          <Stack.Screen
            name="A"
            component={Test}
            options={{
              headerTransparent: true,
            }}
          />
          <Stack.Screen
            name="B"
            component={Test}
            options={{
              presentation: 'modal',
              headerTransparent: true,
            }}
          />
        </Stack.Navigator>
      </NavigationContainer>
    );

    expect(headerHeight).toBe(56);
    await act(async () => {
      await fireEvent.press(await findByText(/go to b/i));
    });
    expect(headerHeight).toBe(56);
  });

  test("doesn't return header height with headerShown: false on Android", async () => {
    let headerHeight;
    const Test = ({ navigation }: NativeStackScreenProps<StackParamList>) => {
      headerHeight = useHeaderHeight();
      return <Button onPress={() => navigation.navigate('B')} title="Go to B" />;
    };

    const Stack = createNativeStackNavigator<StackParamList>();

    const { findByText } = await render(
      <NavigationContainer initialState={initialState}>
        <Stack.Navigator>
          <Stack.Screen name="A" component={Test} options={{ headerShown: false }} />
          <Stack.Screen name="B" component={Test} />
        </Stack.Navigator>
      </NavigationContainer>
    );

    expect(headerHeight).toBe(0);
    await act(async () => {
      await fireEvent.press(await findByText(/go to b/i));
    });
    expect(headerHeight).toBe(56);
  });

  test('returns header height in nested stack on Android', async () => {
    let headerHeight;
    const Test = ({ navigation }: NativeStackScreenProps<StackParamList>) => {
      headerHeight = useHeaderHeight();
      return <Button onPress={() => navigation.navigate('B')} title="Go to B" />;
    };

    const Stack = createNativeStackNavigator<StackParamList>();
    const NestedStack = createNativeStackNavigator<NestedStackParamList>();

    const { findByText } = await render(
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

    expect(headerHeight).toBe(56);
    await act(async () => {
      await fireEvent.press(await findByText(/go to b/i));
    });
    expect(headerHeight).toBe(56);
  });

  test('returns parent header height in nested stack when headerShown: false on Android', async () => {
    let headerHeight;
    const Test = ({ navigation }: NativeStackScreenProps<StackParamList>) => {
      headerHeight = useHeaderHeight();
      return <Button onPress={() => navigation.navigate('B')} title="Go to B" />;
    };

    const Stack = createNativeStackNavigator<StackParamList>();
    const NestedStack = createNativeStackNavigator<NestedStackParamList>();

    const { findByText } = await render(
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

    expect(headerHeight).toBe(56);
    await act(async () => {
      await fireEvent.press(await findByText(/go to b/i));
    });
    expect(headerHeight).toBe(56);
  });

  test('returns header height 0 in nested stack when headerShown: false on both screens on Android', async () => {
    let headerHeight;
    const Test = ({ navigation }: NativeStackScreenProps<StackParamList>) => {
      headerHeight = useHeaderHeight();
      return <Button onPress={() => navigation.navigate('B')} title="Go to B" />;
    };

    const Stack = createNativeStackNavigator<StackParamList>();
    const NestedStack = createNativeStackNavigator<NestedStackParamList>();

    const { findByText } = await render(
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
    await act(async () => {
      await fireEvent.press(await findByText(/go to b/i));
    });
    expect(headerHeight).toBe(0);
  });
});

import { act, fireEvent } from '@testing-library/react-native';
import { useState } from 'react';
import { Button, Text } from 'react-native';
import { ScreenStackItem } from 'react-native-screens';

import { renderRouter, screen } from '../../../testing-library';
import Stack from '../../Stack';

jest.mock('react-native-screens', () => {
  const actualScreens: typeof import('react-native-screens') =
    jest.requireActual('react-native-screens');
  return {
    ...actualScreens,
    ScreenStackItem: jest.fn((props) => <actualScreens.ScreenStackItem {...props} />),
  };
});

const MockedScreenStackItem = jest.mocked(ScreenStackItem);

afterEach(() => jest.useRealTimers());

describe('Stack composition component unmount resets options', () => {
  it('unmounting Stack.Header resets header styling options', async () => {
    function Index() {
      const [show, setShow] = useState(true);
      return (
        <>
          {show && <Stack.Header blurEffect="regular" />}
          <Text testID="content">Content</Text>
          <Button testID="toggle" title="Toggle" onPress={() => setShow((v) => !v)} />
        </>
      );
    }

    // Setting headerShown to false to also test that unmounting composition components can reset options that hide the header
    await renderRouter({
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      index: Index,
    });

    // [0] is initial layout render, [1] is composition registration
    const initialProps = MockedScreenStackItem.mock.calls[1]![0];
    expect(initialProps.headerConfig?.blurEffect).toBe('regular');
    expect(initialProps.headerConfig?.hidden).toBe(false);

    jest.clearAllMocks();

    await act(async () => {
      await fireEvent.press(screen.getByTestId('toggle'));
    });

    expect(MockedScreenStackItem).toHaveBeenCalledTimes(1);

    const finalProps = MockedScreenStackItem.mock.calls[0]![0];
    expect(finalProps.headerConfig?.blurEffect).toBeUndefined();
    expect(finalProps.headerConfig?.hidden).toBe(true);
  });
});

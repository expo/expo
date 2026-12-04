import { fireEvent, screen } from '@testing-library/react-native';
import { type ComponentProps, useCallback, useState } from 'react';
import { Button, Text } from 'react-native';
import type { ScreenStackHeaderSearchBarView, SearchBarProps } from 'react-native-screens';

import { renderRouter } from '../../../testing-library';
import Stack from '../../StackClient';

jest.mock('react-native-screens', () => {
  const actual: typeof import('react-native-screens') = jest.requireActual('react-native-screens');
  const { View }: typeof import('react-native') = jest.requireActual('react-native');

  return {
    ...actual,
    SearchBar: ({ ref, ...props }: SearchBarProps) => (
      <View testID="native-search-bar" {...props} {...{ searchRef: ref }} />
    ),
    ScreenStackHeaderSearchBarView: ({
      children,
    }: ComponentProps<typeof ScreenStackHeaderSearchBarView>) => (
      <View testID="header-search-view">{children}</View>
    ),
  };
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('forwards live iOS placement, integration, and scroll visibility options', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [placement, setPlacement] = useState<SearchBarProps['placement']>('integratedButton');
      const [allowToolbarIntegration, setAllowToolbarIntegration] = useState(false);
      const [hideWhenScrolling, setHideWhenScrolling] = useState(false);
      const [tintColor, setTintColor] = useState('blue');
      return (
        <>
          <Stack.SearchBar
            placement={placement}
            allowToolbarIntegration={allowToolbarIntegration}
            hideWhenScrolling={hideWhenScrolling}
            tintColor={tintColor}
          />
          <Button title="Stack search" onPress={() => setPlacement('stacked')} />
          <Button title="Allow integration" onPress={() => setAllowToolbarIntegration(true)} />
          <Button title="Hide on scroll" onPress={() => setHideWhenScrolling(true)} />
          <Button title="Change caret color" onPress={() => setTintColor('purple')} />
        </>
      );
    },
  });

  expect(screen.getByTestId('native-search-bar').props).toMatchObject({
    placement: 'integratedButton',
    allowToolbarIntegration: false,
    hideWhenScrolling: false,
    tintColor: 'blue',
  });

  await fireEvent.press(screen.getByRole('button', { name: 'Stack search' }));
  expect(screen.getByTestId('native-search-bar').props.placement).toBe('stacked');

  await fireEvent.press(screen.getByRole('button', { name: 'Allow integration' }));
  expect(screen.getByTestId('native-search-bar').props.allowToolbarIntegration).toBe(true);

  await fireEvent.press(screen.getByRole('button', { name: 'Hide on scroll' }));
  expect(screen.getByTestId('native-search-bar').props.hideWhenScrolling).toBe(true);

  await fireEvent.press(screen.getByRole('button', { name: 'Change caret color' }));
  expect(screen.getByTestId('native-search-bar').props.tintColor).toBe('purple');
});

it('forwards cancel to the current handler and continues delivering text changes afterward', async () => {
  type CancelHandler = NonNullable<SearchBarProps['onCancelButtonPress']>;
  const cancel = jest.fn();
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [query, setQuery] = useState('');
      const onChangeText = useCallback<NonNullable<SearchBarProps['onChangeText']>>(
        (event) => setQuery(event.nativeEvent.text),
        []
      );
      const [onCancelButtonPress, setOnCancelButtonPress] = useState<CancelHandler>(
        () => (event: Parameters<CancelHandler>[0]) => {
          cancel(event);
          setQuery('');
        }
      );
      return (
        <>
          <Stack.SearchBar onChangeText={onChangeText} onCancelButtonPress={onCancelButtonPress} />
          <Text>Query: {query || 'empty'}</Text>
          <Button
            title="Replace cancel handler"
            onPress={() => setOnCancelButtonPress(() => () => setQuery('cancelled again'))}
          />
        </>
      );
    },
  });

  await fireEvent(screen.getByTestId('native-search-bar'), 'changeText', {
    nativeEvent: { text: 'memo', target: 12 },
  });
  expect(screen.getByText('Query: memo')).toBeVisible();

  await fireEvent(screen.getByTestId('native-search-bar'), 'cancelButtonPress', {
    nativeEvent: { target: 12 },
  });
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(cancel).toHaveBeenCalledWith({ nativeEvent: { target: 12 } });
  expect(screen.getByText('Query: empty')).toBeVisible();

  await fireEvent(screen.getByTestId('native-search-bar'), 'changeText', {
    nativeEvent: { text: 'notes', target: 12 },
  });
  expect(screen.getByText('Query: notes')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Replace cancel handler' }));
  await fireEvent(screen.getByTestId('native-search-bar'), 'cancelButtonPress', {
    nativeEvent: { target: 12 },
  });

  expect(screen.getByText('Query: cancelled again')).toBeVisible();
  expect(cancel).toHaveBeenCalledTimes(1);
});

it('forwards live iOS cancel text, navigation bar visibility, and background options', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [options, setOptions] = useState({
        cancelButtonText: 'Done',
        hideNavigationBar: false,
        obscureBackground: true,
      });
      return (
        <>
          <Stack.SearchBar {...options} />
          <Button
            title="Update search appearance"
            onPress={() =>
              setOptions({
                cancelButtonText: 'Close',
                hideNavigationBar: true,
                obscureBackground: false,
              })
            }
          />
        </>
      );
    },
  });

  expect(screen.getByTestId('native-search-bar').props).toMatchObject({
    cancelButtonText: 'Done',
    hideNavigationBar: false,
    obscureBackground: true,
  });

  await fireEvent.press(screen.getByRole('button', { name: 'Update search appearance' }));

  expect(screen.getByTestId('native-search-bar').props).toMatchObject({
    cancelButtonText: 'Close',
    hideNavigationBar: true,
    obscureBackground: false,
  });
});

import { fireEvent, screen } from '@testing-library/react-native';
import { type ComponentProps, useState } from 'react';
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

it('forwards changes to Android input, back, and icon settings', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [inputType, setInputType] = useState<SearchBarProps['inputType']>('email');
      const [autoFocus, setAutoFocus] = useState(true);
      const [disableBackButtonOverride, setDisableBackButtonOverride] = useState(true);
      const [shouldShowHintSearchIcon, setShouldShowHintSearchIcon] = useState(false);
      const [headerIconColor, setHeaderIconColor] = useState('gray');
      return (
        <>
          <Stack.SearchBar
            inputType={inputType}
            autoFocus={autoFocus}
            disableBackButtonOverride={disableBackButtonOverride}
            shouldShowHintSearchIcon={shouldShowHintSearchIcon}
            hintTextColor="black"
            headerIconColor={headerIconColor}
          />
          <Button title="Use numeric input" onPress={() => setInputType('number')} />
          <Button title="Disable autofocus" onPress={() => setAutoFocus(false)} />
          <Button
            title="Close search on back"
            onPress={() => setDisableBackButtonOverride(false)}
          />
          <Button title="Show hint icon" onPress={() => setShouldShowHintSearchIcon(true)} />
          <Button title="Change header icon color" onPress={() => setHeaderIconColor('navy')} />
        </>
      );
    },
  });

  expect(screen.getByTestId('native-search-bar').props).toMatchObject({
    inputType: 'email',
    autoFocus: true,
    disableBackButtonOverride: true,
    shouldShowHintSearchIcon: false,
    hintTextColor: 'black',
    headerIconColor: 'gray',
  });

  await fireEvent.press(screen.getByRole('button', { name: 'USE NUMERIC INPUT' }));
  expect(screen.getByTestId('native-search-bar').props.inputType).toBe('number');

  await fireEvent.press(screen.getByRole('button', { name: 'DISABLE AUTOFOCUS' }));
  expect(screen.getByTestId('native-search-bar').props.autoFocus).toBe(false);

  await fireEvent.press(screen.getByRole('button', { name: 'CLOSE SEARCH ON BACK' }));
  expect(screen.getByTestId('native-search-bar').props.disableBackButtonOverride).toBe(false);

  await fireEvent.press(screen.getByRole('button', { name: 'SHOW HINT ICON' }));
  expect(screen.getByTestId('native-search-bar').props.shouldShowHintSearchIcon).toBe(true);

  await fireEvent.press(screen.getByRole('button', { name: 'CHANGE HEADER ICON COLOR' }));
  expect(screen.getByTestId('native-search-bar').props.headerIconColor).toBe('navy');
});

it('dispatches opening and closing to their current Android handlers', async () => {
  const initialOpen = jest.fn();
  const updatedOpen = jest.fn();
  const initialClose = jest.fn();
  const updatedClose = jest.fn();
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [status, setStatus] = useState('Ready');
      const [onOpen, setOnOpen] = useState(() => () => {
        initialOpen();
        setStatus('Opened');
      });
      const [onClose, setOnClose] = useState(() => () => {
        initialClose();
        setStatus('Closed');
      });
      return (
        <>
          <Stack.SearchBar onOpen={onOpen} onClose={onClose} />
          <Text>{status}</Text>
          <Button
            title="Replace open handler"
            onPress={() =>
              setOnOpen(() => () => {
                updatedOpen();
                setStatus('Opened again');
              })
            }
          />
          <Button
            title="Replace close handler"
            onPress={() =>
              setOnClose(() => () => {
                updatedClose();
                setStatus('Closed again');
              })
            }
          />
        </>
      );
    },
  });

  await fireEvent(screen.getByTestId('native-search-bar'), 'open');
  expect(screen.getByText('Opened')).toBeVisible();
  expect(initialClose).not.toHaveBeenCalled();

  await fireEvent(screen.getByTestId('native-search-bar'), 'close');
  expect(screen.getByText('Closed')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'REPLACE OPEN HANDLER' }));
  await fireEvent(screen.getByTestId('native-search-bar'), 'open');
  expect(screen.getByText('Opened again')).toBeVisible();
  expect(updatedClose).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByRole('button', { name: 'REPLACE CLOSE HANDLER' }));
  await fireEvent(screen.getByTestId('native-search-bar'), 'close');
  expect(screen.getByText('Closed again')).toBeVisible();

  expect(initialOpen).toHaveBeenCalledTimes(1);
  expect(initialClose).toHaveBeenCalledTimes(1);
  expect(updatedOpen).toHaveBeenCalledTimes(1);
  expect(updatedClose).toHaveBeenCalledTimes(1);
});

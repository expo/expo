import { fireEvent, screen, within } from '@testing-library/react-native';
import { type ComponentProps, createRef, useState } from 'react';
import { Pressable, Text } from 'react-native';
import {
  type ScreenStackHeaderSearchBarView,
  ScreenStackItem,
  type SearchBarCommands,
  type SearchBarProps,
} from 'react-native-screens';

import { renderRouter } from '../../../testing-library';
import Stack from '../../StackClient';

jest.mock('react-native-screens', () => {
  const actual: typeof import('react-native-screens') = jest.requireActual('react-native-screens');
  const { View }: typeof import('react-native') = jest.requireActual('react-native');

  return {
    ...actual,
    ScreenStackItem: jest.fn((props: ComponentProps<typeof ScreenStackItem>) => (
      <actual.ScreenStackItem {...props} />
    )),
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

it('shows the native header while the search bar is mounted and restores it on removal', async () => {
  const nativeScreen = jest.mocked(ScreenStackItem);
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: function Home() {
      const [showSearch, setShowSearch] = useState(true);
      const [status, setStatus] = useState('Home');
      return (
        <>
          {showSearch && <Stack.SearchBar placeholder="Find notes" />}
          <Text>{status}</Text>
          <Pressable accessibilityRole="button" onPress={() => setStatus('Home draft')}>
            <Text>Mark home</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => setShowSearch(!showSearch)}>
            <Text>Toggle search</Text>
          </Pressable>
        </>
      );
    },
  });

  expect(nativeScreen).toHaveBeenCalledTimes(2);
  expect(nativeScreen.mock.lastCall?.[0].headerConfig?.hidden).toBe(false);
  expect(
    within(screen.getByTestId('header-search-view')).getByTestId('native-search-bar')
  ).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Mark home' }));
  nativeScreen.mockClear();
  await fireEvent.press(screen.getByRole('button', { name: 'Toggle search' }));

  expect(nativeScreen).toHaveBeenCalledTimes(1);
  expect(nativeScreen.mock.lastCall?.[0].headerConfig?.hidden).toBe(true);
  expect(screen.queryByTestId('header-search-view', { includeHiddenElements: true })).toBeNull();
  expect(screen.getByText('Home draft')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Toggle search' }));

  expect(nativeScreen.mock.lastCall?.[0].headerConfig?.hidden).toBe(false);
  expect(
    within(screen.getByTestId('header-search-view')).getByTestId('native-search-bar')
  ).toBeVisible();
  expect(screen.getByText('Home draft')).toBeVisible();
});

it('updates the live search placeholder, capitalization, and bar tint and forwards the ref', async () => {
  const commands = createRef<SearchBarCommands>();
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [placeholder, setPlaceholder] = useState('Find notes');
      const [autoCapitalize, setAutoCapitalize] =
        useState<SearchBarProps['autoCapitalize']>('words');
      const [barTintColor, setBarTintColor] = useState<string | undefined>('ivory');
      return (
        <>
          <Stack.SearchBar
            ref={commands}
            placeholder={placeholder}
            autoCapitalize={autoCapitalize}
            barTintColor={barTintColor}
            textColor="black"
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => setPlaceholder('Find archived notes')}>
            <Text>Search archive</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => setAutoCapitalize('none')}>
            <Text>Disable capitalization</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => setBarTintColor(undefined)}>
            <Text>Reset tint</Text>
          </Pressable>
        </>
      );
    },
  });

  expect(screen.getByTestId('native-search-bar').props).toMatchObject({
    placeholder: 'Find notes',
    autoCapitalize: 'words',
    barTintColor: 'ivory',
    textColor: 'black',
  });
  expect(screen.getByTestId('native-search-bar').props.searchRef).toBe(commands);

  await fireEvent.press(screen.getByRole('button', { name: 'Search archive' }));
  expect(screen.getByTestId('native-search-bar').props.placeholder).toBe('Find archived notes');

  await fireEvent.press(screen.getByRole('button', { name: 'Disable capitalization' }));
  expect(screen.getByTestId('native-search-bar').props.autoCapitalize).toBe('none');

  await fireEvent.press(screen.getByRole('button', { name: 'Reset tint' }));
  const search = screen.getByTestId('native-search-bar');
  expect(search.props).toMatchObject({
    placeholder: 'Find archived notes',
    autoCapitalize: 'none',
    textColor: 'black',
  });
  expect(search.props.barTintColor).toBeUndefined();
  expect(search.props.searchRef).toBe(commands);
});

type TextEvent = Parameters<NonNullable<SearchBarProps['onChangeText']>>[0];
type FocusEvent = Parameters<NonNullable<SearchBarProps['onFocus']>>[0];

it('dispatches text changes and search submissions to their current handlers', async () => {
  const onChange = jest.fn();
  const onArchiveChange = jest.fn();
  const onSubmit = jest.fn();
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [changed, setChanged] = useState('Changed: none');
      const [submitted, setSubmitted] = useState('Submitted: none');
      const [onChangeText, setOnChangeText] = useState<NonNullable<SearchBarProps['onChangeText']>>(
        () => (event: TextEvent) => {
          onChange(event);
          setChanged('Changed: ' + event.nativeEvent.text);
        }
      );
      const [onSearchButtonPress, setOnSearchButtonPress] = useState<
        NonNullable<SearchBarProps['onSearchButtonPress']>
      >(() => (event: TextEvent) => {
        onSubmit(event);
        setSubmitted('Submitted: ' + event.nativeEvent.text);
      });
      return (
        <>
          <Stack.SearchBar onChangeText={onChangeText} onSearchButtonPress={onSearchButtonPress} />
          <Text>{changed}</Text>
          <Text>{submitted}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              setOnChangeText(() => (event: TextEvent) => {
                onArchiveChange(event);
                setChanged('Archive changed: ' + event.nativeEvent.text);
              })
            }>
            <Text>Replace change handler</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              setOnSearchButtonPress(() => (event: TextEvent) => {
                setSubmitted('Archive submitted: ' + event.nativeEvent.text);
              })
            }>
            <Text>Replace submit handler</Text>
          </Pressable>
        </>
      );
    },
  });

  await fireEvent(screen.getByTestId('native-search-bar'), 'changeText', {
    nativeEvent: { text: 'memo', target: 10 },
  });
  expect(screen.getByText('Changed: memo')).toBeVisible();
  expect(screen.getByText('Submitted: none')).toBeVisible();

  await fireEvent(screen.getByTestId('native-search-bar'), 'searchButtonPress', {
    nativeEvent: { text: 'memo draft', target: 10 },
  });
  expect(screen.getByText('Submitted: memo draft')).toBeVisible();
  expect(screen.getByText('Changed: memo')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Replace change handler' }));
  await fireEvent(screen.getByTestId('native-search-bar'), 'changeText', {
    nativeEvent: { text: 'archive', target: 10 },
  });

  expect(screen.getByText('Archive changed: archive')).toBeVisible();
  expect(screen.getByText('Submitted: memo draft')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Replace submit handler' }));
  await fireEvent(screen.getByTestId('native-search-bar'), 'searchButtonPress', {
    nativeEvent: { text: 'archive', target: 10 },
  });

  expect(screen.getByText('Archive submitted: archive')).toBeVisible();
  expect(screen.getByText('Archive changed: archive')).toBeVisible();
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onChange).toHaveBeenCalledWith({ nativeEvent: { text: 'memo', target: 10 } });
  expect(onArchiveChange).toHaveBeenCalledTimes(1);
  expect(onArchiveChange).toHaveBeenCalledWith({ nativeEvent: { text: 'archive', target: 10 } });
  expect(onSubmit).toHaveBeenCalledTimes(1);
  expect(onSubmit).toHaveBeenCalledWith({ nativeEvent: { text: 'memo draft', target: 10 } });
});

it('forwards focus and blur events after either handler is replaced', async () => {
  const initialFocus = jest.fn();
  const updatedFocus = jest.fn();
  const initialBlur = jest.fn();
  const updatedBlur = jest.fn();
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [status, setStatus] = useState('Ready');
      const [onFocus, setOnFocus] = useState<NonNullable<SearchBarProps['onFocus']>>(
        () => (event: FocusEvent) => {
          initialFocus(event);
          setStatus('Focused');
        }
      );
      const [onBlur, setOnBlur] = useState<NonNullable<SearchBarProps['onBlur']>>(
        () => (event: FocusEvent) => {
          initialBlur(event);
          setStatus('Blurred');
        }
      );
      return (
        <>
          <Stack.SearchBar onFocus={onFocus} onBlur={onBlur} />
          <Text>{status}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              setOnFocus(() => (event: FocusEvent) => {
                updatedFocus(event);
                setStatus('Focused again');
              })
            }>
            <Text>Replace focus handler</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              setOnBlur(() => (event: FocusEvent) => {
                updatedBlur(event);
                setStatus('Blurred again');
              })
            }>
            <Text>Replace blur handler</Text>
          </Pressable>
        </>
      );
    },
  });

  await fireEvent(screen.getByTestId('native-search-bar'), 'focus', {
    nativeEvent: { target: 10 },
  });
  expect(screen.getByText('Focused')).toBeVisible();
  await fireEvent(screen.getByTestId('native-search-bar'), 'blur', { nativeEvent: { target: 10 } });
  expect(screen.getByText('Blurred')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Replace focus handler' }));
  await fireEvent(screen.getByTestId('native-search-bar'), 'focus', {
    nativeEvent: { target: 10 },
  });
  expect(screen.getByText('Focused again')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Replace blur handler' }));
  await fireEvent(screen.getByTestId('native-search-bar'), 'blur', { nativeEvent: { target: 10 } });
  expect(screen.getByText('Blurred again')).toBeVisible();

  expect(initialFocus).toHaveBeenCalledTimes(1);
  expect(initialFocus).toHaveBeenCalledWith({ nativeEvent: { target: 10 } });
  expect(initialBlur).toHaveBeenCalledTimes(1);
  expect(initialBlur).toHaveBeenCalledWith({ nativeEvent: { target: 10 } });
  expect(updatedFocus).toHaveBeenCalledTimes(1);
  expect(updatedFocus).toHaveBeenCalledWith({ nativeEvent: { target: 10 } });
  expect(updatedBlur).toHaveBeenCalledTimes(1);
  expect(updatedBlur).toHaveBeenCalledWith({ nativeEvent: { target: 10 } });
});

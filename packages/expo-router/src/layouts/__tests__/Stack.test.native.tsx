import { expectTypeOf } from 'expect-type';
import { type ComponentProps, useState } from 'react';
import { Button, Text } from 'react-native';
import { ScreenStackItem } from 'react-native-screens';

import { router, Stack, useLocalSearchParams, useRouter } from '../../index';
import type { NativeStackNavigationOptions } from '../../react-navigation/native-stack';
import StackSubpath, { Stack as NamedStackSubpath } from '../../stack';
import { act, fireEvent, renderRouter, screen } from '../../testing-library';
import type { UnknownOutputParams } from '../../types';

jest.mock('react-native-screens', () => {
  const actual = jest.requireActual<typeof import('react-native-screens')>('react-native-screens');
  return {
    ...actual,
    ScreenStackItem: jest.fn((props) => <actual.ScreenStackItem {...props} />),
  };
});

const stackItem = jest.mocked(ScreenStackItem);
const invalidPresentationMessage =
  'Invalid presentation value "xyz" passed to Stack.Screen. Valid values are: "card", "modal", "transparentModal", "containedModal", "containedTransparentModal", "fullScreenModal", "formSheet", "pageSheet".';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('shares Stack and its title alias across source entry points', async () => {
  expect(StackSubpath).toBe(Stack);
  expect(NamedStackSubpath).toBe(Stack);
  expect(Stack.Screen.Title).toBe(Stack.Title);

  await renderRouter({
    _layout: () => (
      <StackSubpath>
        <Stack.Screen name="index" options={{ title: 'Welcome' }} />
      </StackSubpath>
    ),
    index: () => <Text>Home content</Text>,
  });

  expect(screen.getByText('Home content')).toBeVisible();
  expect(stackItem.mock.lastCall?.[0].headerConfig?.title).toBe('Welcome');
});

it('exposes layout screen options and omits unsupported navigator and screen props', () => {
  type ScreenProps = ComponentProps<typeof Stack.Screen>;

  expectTypeOf<ComponentProps<typeof Stack>>().not.toHaveProperty('initialRouteName');
  expectTypeOf<ScreenProps>().not.toHaveProperty('redirect');
  expectTypeOf<ScreenProps>().not.toHaveProperty('initialParams');
  expectTypeOf({ name: 'settings', dangerouslySingular: true }).toExtend<ScreenProps>();
  expectTypeOf({
    name: 'details',
    dangerouslySingular: (name, params) => `${name}-${params.id}`,
  } satisfies ScreenProps).toExtend<ScreenProps>();
  expectTypeOf({
    name: 'page',
    listeners: { transitionStart: () => {} },
  }).toExtend<ScreenProps>();
  expectTypeOf({
    name: 'page',
    listeners: ({ navigation }) => ({ focus: () => navigation.isFocused() }),
  } satisfies ScreenProps).toExtend<ScreenProps>();
  expectTypeOf({
    name: 'page',
    getId: ({ params }) => params?.id,
  } satisfies ScreenProps).toExtend<ScreenProps>();
  expectTypeOf({
    name: 'profile',
    options: ({ route }) => ({ title: route.name }),
  } satisfies ScreenProps).toExtend<ScreenProps>();
});

it('applies Stack screenOptions to declared and inferred screens with per-screen overrides', async () => {
  await renderRouter({
    _layout: () => (
      <Stack screenOptions={{ title: 'Library', headerTintColor: 'purple' }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="detail" options={{ title: 'Book details' }} />
      </Stack>
    ),
    index: () => <Text>Home content</Text>,
    detail: () => <Text>Book content</Text>,
    settings: () => <Text>Settings content</Text>,
  });

  expect(screen.getByText('Home content')).toBeVisible();
  expect(stackItem.mock.lastCall?.[0].headerConfig).toMatchObject({
    title: 'Library',
    color: 'purple',
  });

  await act(() => router.push('/detail'));
  expect(screen.getByText('Book content')).toBeVisible();
  expect(
    stackItem.mock.calls.findLast(([props]) => props.screenId?.startsWith('detail:'))?.[0]
      .headerConfig
  ).toMatchObject({ title: 'Book details', color: 'purple' });

  await act(() => router.push('/settings'));
  expect(screen.getByText('Settings content')).toBeVisible();
  expect(
    stackItem.mock.calls.findLast(([props]) => props.screenId?.startsWith('settings:'))?.[0]
      .headerConfig
  ).toMatchObject({ title: 'Library', color: 'purple' });
});

it('updates a title computed by Stack screenOptions when route params change', async () => {
  await renderRouter({
    _layout: () => (
      <Stack
        screenOptions={({ route }) => {
          // The fixture only supplies an edition query param to the book route.
          const params = route.params as { edition?: string } | undefined;
          return { title: `${route.name}: ${params?.edition ?? 'all'}` };
        }}
      />
    ),
    index: () => <Text>Home content</Text>,
    'books/[id]': function Book() {
      const router = useRouter();
      return (
        <Button
          accessibilityLabel="Choose second edition"
          title="Choose second edition"
          onPress={() => router.setParams({ edition: 'second' })}
        />
      );
    },
  });
  expect(stackItem.mock.lastCall?.[0].headerConfig?.title).toBe('index: all');

  await act(() => router.push('/books/42?edition=first'));
  expect(
    stackItem.mock.calls.findLast(([props]) => props.screenId?.startsWith('books/[id]:'))?.[0]
      .headerConfig?.title
  ).toBe('books/[id]: first');

  await fireEvent.press(screen.getByRole('button', { name: 'Choose second edition' }));
  expect(
    stackItem.mock.calls.findLast(([props]) => props.screenId?.startsWith('books/[id]:'))?.[0]
      .headerConfig?.title
  ).toBe('books/[id]: second');

  await act(() => router.back());
  expect(screen.getByText('Home content')).toBeVisible();
  expect(stackItem.mock.lastCall?.[0].headerConfig?.title).toBe('index: all');
});

it('uses the current route and navigation in a named Stack.Screen options callback', async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="index" options={{ title: 'Library' }} />
        <Stack.Screen
          name="books/[id]"
          options={({ route, navigation }) => {
            // The book route supplies the URL's id and edition.
            const params = route.params as { id: string; edition: string };
            return {
              title: `Book ${params.id}: ${params.edition}`,
              headerRight: () => (
                <Button
                  accessibilityLabel="Return to library"
                  title="Return to library"
                  onPress={navigation.goBack}
                />
              ),
            };
          }}
        />
      </Stack>
    ),
    index: () => <Text>Home content</Text>,
    'books/[id]': () => (
      <Button
        accessibilityLabel="Choose second edition"
        title="Choose second edition"
        onPress={() => router.setParams({ edition: 'second' })}
      />
    ),
  });

  await act(() => router.push('/books/42?edition=first'));
  expect(
    stackItem.mock.calls.findLast(([props]) => props.screenId?.startsWith('books/[id]:'))?.[0]
      .headerConfig?.title
  ).toBe('Book 42: first');

  await fireEvent.press(screen.getByRole('button', { name: 'Choose second edition' }));
  expect(
    stackItem.mock.calls.findLast(([props]) => props.screenId?.startsWith('books/[id]:'))?.[0]
      .headerConfig?.title
  ).toBe('Book 42: second');

  await fireEvent.press(screen.getByRole('button', { name: 'Return to library' }));
  expect(screen.getByText('Home content')).toBeVisible();
  expect(stackItem.mock.lastCall?.[0].headerConfig?.title).toBe('Library');
});

it('updates unnamed Stack.Screen options without resetting the page or changing sibling options', async () => {
  await renderRouter({
    _layout: () => (
      <Stack screenOptions={{ title: 'Library' }}>
        <Stack.Screen name="detail" options={{ title: 'Layout detail' }} />
      </Stack>
    ),
    index: () => <Text>Home content</Text>,
    detail: function Detail() {
      const [title, setTitle] = useState('Page detail');
      const [draft, setDraft] = useState('Empty draft');
      return (
        <>
          <Stack.Screen options={{ title }} />
          <Button
            accessibilityLabel={draft}
            title={draft}
            onPress={() => setDraft('Saved draft')}
          />
          <Button
            accessibilityLabel="Rename"
            title="Rename"
            onPress={() => setTitle('Renamed detail')}
          />
        </>
      );
    },
    settings: () => <Text>Settings content</Text>,
  });

  await act(() => router.push('/detail'));
  expect(
    stackItem.mock.calls.findLast(([props]) => props.screenId?.startsWith('detail:'))?.[0]
      .headerConfig?.title
  ).toBe('Page detail');
  await fireEvent.press(screen.getByRole('button', { name: 'Empty draft' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Rename' }));
  expect(screen.getByRole('button', { name: 'Saved draft' })).toBeVisible();
  expect(
    stackItem.mock.calls.findLast(([props]) => props.screenId?.startsWith('detail:'))?.[0]
      .headerConfig?.title
  ).toBe('Renamed detail');

  await act(() => router.push('/settings'));
  expect(screen.getByText('Settings content')).toBeVisible();
  expect(
    stackItem.mock.calls.findLast(([props]) => props.screenId?.startsWith('settings:'))?.[0]
      .headerConfig?.title
  ).toBe('Library');

  await act(() => router.back());
  expect(screen.getByRole('button', { name: 'Saved draft' })).toBeVisible();
  expect(
    stackItem.mock.calls.findLast(([props]) => props.screenId?.startsWith('detail:'))?.[0]
      .headerConfig?.title
  ).toBe('Renamed detail');
});

it('warns and keeps the layout title when page-level Stack.Screen receives function options', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const options = jest.fn(() => ({ title: 'Callback title' }));

  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="index" options={{ title: 'Welcome' }} />
      </Stack>
    ),
    index: () => (
      <>
        <Stack.Screen options={options} />
        <Text>Home content</Text>
      </>
    ),
  });

  expect(screen.getByText('Home content')).toBeVisible();
  expect(stackItem.mock.lastCall?.[0].headerConfig?.title).toBe('Welcome');
  expect(options).not.toHaveBeenCalled();
  expect(warn).toHaveBeenCalledWith(
    'Stack.Screen: Function-form options are not supported inside page components. Pass an options object directly.'
  );
});

describe('presentation validation', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('rejects an invalid presentation in a Stack screenOptions object', async () => {
    // @ts-expect-error Exercise runtime validation for callers without TypeScript.
    const options: NativeStackNavigationOptions = { presentation: 'xyz' };

    await expect(
      renderRouter({
        _layout: () => <Stack screenOptions={options} />,
        index: () => <Text>Home content</Text>,
      })
    ).rejects.toThrow(new Error(invalidPresentationMessage));
  });

  it('rejects an invalid presentation returned from Stack screenOptions', async () => {
    // @ts-expect-error Exercise runtime validation for callers without TypeScript.
    const options: NativeStackNavigationOptions = { presentation: 'xyz' };

    await expect(
      renderRouter({
        _layout: () => <Stack screenOptions={() => options} />,
        index: () => <Text>Home content</Text>,
      })
    ).rejects.toThrow(new Error(invalidPresentationMessage));
  });

  it('rejects an invalid presentation from a named layout Stack.Screen', async () => {
    // @ts-expect-error Exercise runtime validation for callers without TypeScript.
    const options: NativeStackNavigationOptions = { presentation: 'xyz' };

    await expect(
      renderRouter({
        _layout: () => (
          <Stack>
            <Stack.Screen name="index" options={options} />
          </Stack>
        ),
        index: () => <Text>Home content</Text>,
      })
    ).rejects.toThrow(new Error(invalidPresentationMessage));
  });

  it('rejects an invalid presentation from a page-level Stack.Screen', async () => {
    // @ts-expect-error Exercise runtime validation for callers without TypeScript.
    const options: NativeStackNavigationOptions = { presentation: 'xyz' };

    await expect(
      renderRouter({
        _layout: () => <Stack />,
        index: () => <Stack.Screen options={options} />,
      })
    ).rejects.toThrow(new Error(invalidPresentationMessage));
  });
});

it('reuses the visit with the same dynamic path when dangerouslySingular is true', async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="[slug]" dangerouslySingular />
      </Stack>
    ),
    index: () => <Text>Home content</Text>,
    '[slug]': function Fruit() {
      const { slug, mode } = useLocalSearchParams();
      const [draft, setDraft] = useState('Empty draft');
      return (
        <>
          <Text>
            {slug}: {mode}
          </Text>
          <Button
            accessibilityLabel={draft}
            title={draft}
            onPress={() => setDraft('Saved draft')}
          />
        </>
      );
    },
  });

  await act(() => router.push('/apple?mode=read'));
  expect(screen.getByText('apple: read')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Empty draft' }));
  await act(() => router.push('/apple?mode=read'));
  expect(screen.getByRole('button', { name: 'Saved draft' })).toBeVisible();

  await act(() => router.push('/banana?mode=read'));
  expect(screen.getByRole('button', { name: 'Empty draft' })).toBeVisible();

  await act(() => router.push('/apple?mode=edit'));
  expect(screen.getByText('apple: edit')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Saved draft' })).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('banana: read')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home content')).toBeVisible();
});

it('reuses a visit selected by a dangerouslySingular callback across different path params', async () => {
  const singular = jest.fn((_name: string, params: UnknownOutputParams) =>
    params.bucket?.toString()
  );

  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="users/[id]" dangerouslySingular={singular} />
      </Stack>
    ),
    index: () => <Text>Home content</Text>,
    'users/[id]': function User() {
      const { id, bucket } = useLocalSearchParams();
      const [draft, setDraft] = useState('Empty draft');
      return (
        <>
          <Text>
            User {id}: {bucket}
          </Text>
          <Button
            accessibilityLabel={draft}
            title={draft}
            onPress={() => setDraft('Saved team draft')}
          />
        </>
      );
    },
  });

  await act(() => router.push('/users/42?bucket=team'));
  expect(screen.getByText('User 42: team')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Empty draft' }));
  await act(() => router.push('/users/7?bucket=solo'));
  expect(screen.getByRole('button', { name: 'Empty draft' })).toBeVisible();

  await act(() => router.push('/users/9?bucket=team'));
  expect(singular).toHaveBeenCalledWith('users/[id]', { id: '9', bucket: 'team' });
  expect(screen.getByText('User 9: team')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Saved team draft' })).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('User 7: solo')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home content')).toBeVisible();
});

it('creates separate visits for cards whose dangerouslySingular callback returns undefined', async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen
          name="card"
          dangerouslySingular={(_name, params) => params.identity?.toString()}
        />
      </Stack>
    ),
    index: () => <Text>Home content</Text>,
    card: function Card() {
      const [draft, setDraft] = useState('Empty card');
      const { kind } = useLocalSearchParams();
      return (
        <>
          <Text>Card: {kind}</Text>
          <Button
            accessibilityLabel={draft}
            title={draft}
            onPress={() => setDraft('Marked card')}
          />
        </>
      );
    },
  });

  await act(() => router.push('/card?kind=saved&identity=saved'));
  await fireEvent.press(screen.getByRole('button', { name: 'Empty card' }));
  await act(() => router.push('/card?kind=draft'));
  await fireEvent.press(screen.getByRole('button', { name: 'Empty card' }));
  await act(() => router.push('/card?kind=draft'));
  expect(screen.getByRole('button', { name: 'Empty card' })).toBeVisible();

  await act(() => router.push('/card?kind=saved&identity=saved'));
  expect(screen.getByText('Card: saved')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Marked card' })).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Card: draft')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Empty card' })).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Card: draft')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Marked card' })).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home content')).toBeVisible();
});

it('reuses visits by getId and warns that getId is deprecated', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="editor" getId={({ params }) => params?.document} />
      </Stack>
    ),
    index: () => <Text>Home content</Text>,
    editor: function Editor() {
      const { document } = useLocalSearchParams();
      const [draft, setDraft] = useState('Empty draft');
      return (
        <>
          <Text>Document {document}</Text>
          <Button
            accessibilityLabel={draft}
            title={draft}
            onPress={() => setDraft('Saved draft')}
          />
        </>
      );
    },
  });

  expect(warn).toHaveBeenCalledWith(
    "Deprecated: prop 'getId' on screen editor is deprecated. Please rename the prop to 'dangerouslySingular'"
  );
  await act(() => router.push('/editor?document=A'));
  expect(screen.getByText('Document A')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Empty draft' }));
  await act(() => router.push('/editor?document=B'));
  expect(screen.getByRole('button', { name: 'Empty draft' })).toBeVisible();

  await act(() => router.push('/editor?document=A'));
  expect(screen.getByText('Document A')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Saved draft' })).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Document B')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home content')).toBeVisible();
});

it('warns when a screen declares both getId and dangerouslySingular', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="index" getId={() => 'home'} dangerouslySingular />
      </Stack>
    ),
    index: () => <Text>Home content</Text>,
  });

  expect(warn).toHaveBeenCalledWith(
    'Screen index cannot use both getId and dangerouslySingular together.'
  );
});

it('keeps routes reachable when a layout passes the removed redirect prop', async () => {
  const legacyProps = { redirect: true };

  await renderRouter(
    {
      _layout: () => (
        <Stack>
          <Stack.Screen name="a" {...legacyProps} />
        </Stack>
      ),
      a: () => <Text>Screen A</Text>,
      b: () => <Text>Screen B</Text>,
    },
    { initialUrl: '/a' }
  );

  expect(screen.getByText('Screen A')).toBeVisible();
  await act(() => router.push('/b'));
  expect(screen.getByText('Screen B')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Screen A')).toBeVisible();
});

it('restores the layout title when a page unmounts Stack.Screen.Title', async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="index" options={{ title: 'Base title' }} />
      </Stack>
    ),
    index: function Index() {
      const [show, setShow] = useState(true);
      const [draft, setDraft] = useState('Empty draft');
      return (
        <>
          <Stack.Screen>
            {show && <Stack.Screen.Title>Custom title</Stack.Screen.Title>}
          </Stack.Screen>
          <Button
            accessibilityLabel="Toggle title"
            title="Toggle title"
            onPress={() => setShow((shown) => !shown)}
          />
          <Button
            accessibilityLabel={draft}
            title={draft}
            onPress={() => setDraft('Saved draft')}
          />
        </>
      );
    },
  });

  expect(stackItem.mock.lastCall?.[0].headerConfig?.title).toBe('Custom title');
  await fireEvent.press(screen.getByRole('button', { name: 'Empty draft' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Toggle title' }));
  expect(stackItem.mock.lastCall?.[0].headerConfig?.title).toBe('Base title');
  expect(screen.getByRole('button', { name: 'Saved draft' })).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Toggle title' }));
  expect(stackItem.mock.lastCall?.[0].headerConfig?.title).toBe('Custom title');
});

it('renders a custom title from Stack.Title in a named layout screen', async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="index">
          <Stack.Title asChild>
            <Text>Custom library title</Text>
          </Stack.Title>
        </Stack.Screen>
        <Stack.Screen name="detail" options={{ title: 'Book details' }} />
      </Stack>
    ),
    index: () => <Text>Library content</Text>,
    detail: () => <Text>Book content</Text>,
  });

  expect(screen.getByText('Custom library title')).toBeVisible();
  await act(() => router.push('/detail'));
  expect(screen.getByText('Book content')).toBeVisible();
  expect(screen.queryByText('Custom library title')).toBeNull();
  expect(
    stackItem.mock.calls.findLast(([props]) => props.screenId?.startsWith('detail:'))?.[0]
      .headerConfig?.title
  ).toBe('Book details');

  await act(() => router.back());
  expect(screen.getByText('Custom library title')).toBeVisible();
});

it('updates Stack.Title from route params while preserving Stack.Header styling', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Index() {
      const { name } = useLocalSearchParams<{ name?: string }>();
      return (
        <>
          <Stack.Title>{name ?? 'Default title'}</Stack.Title>
          <Stack.Header style={{ backgroundColor: 'lightblue' }} />
          <Button
            accessibilityLabel="Rename"
            title="Rename"
            onPress={() => router.setParams({ name: 'Updated title' })}
          />
        </>
      );
    },
  });

  expect(stackItem.mock.lastCall?.[0].headerConfig).toMatchObject({
    title: 'Default title',
    backgroundColor: 'lightblue',
  });
  await fireEvent.press(screen.getByRole('button', { name: 'Rename' }));
  expect(stackItem.mock.lastCall?.[0].headerConfig).toMatchObject({
    title: 'Updated title',
    backgroundColor: 'lightblue',
  });
});

// TODO: Merge `Stack.Title` and `Stack.Header` in tree order, and warn when two are mounted at the same time.
it.skip('replaces an earlier custom Stack.Title with the last plain Stack.Title', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Index() {
      const [showPlain, setShowPlain] = useState(true);
      return (
        <>
          <Stack.Title asChild>
            <Text>Custom title component</Text>
          </Stack.Title>
          {showPlain && <Stack.Title>Plain</Stack.Title>}
          <Button
            accessibilityLabel="Remove plain title"
            title="Remove plain title"
            onPress={() => setShowPlain(false)}
          />
        </>
      );
    },
  });

  expect(stackItem.mock.lastCall?.[0].headerConfig?.title).toBe('Plain');
  expect(screen.queryByText('Custom title component')).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: 'Remove plain title' }));
  expect(screen.getByText('Custom title component')).toBeVisible();
});

it('lets a named screen show its header when Stack.Header hides headers by default', async () => {
  await renderRouter({
    _layout: () => (
      <Stack screenOptions={({ route }) => ({ title: `Title: ${route.name}` })}>
        <Stack.Header hidden />
        <Stack.Screen name="detail" options={{ headerShown: true }} />
      </Stack>
    ),
    index: () => <Text>Home content</Text>,
    detail: () => <Text>Detail content</Text>,
  });

  expect(screen.getByText('Home content')).toBeVisible();
  expect(stackItem.mock.lastCall?.[0].headerConfig?.hidden).toBe(true);

  await act(() => router.push('/detail'));
  expect(screen.getByText('Detail content')).toBeVisible();
  expect(
    stackItem.mock.calls.findLast(([props]) => props.screenId?.startsWith('detail:'))?.[0]
      .headerConfig
  ).toMatchObject({ title: 'Title: detail', hidden: false });

  await act(() => router.back());
  expect(screen.getByText('Home content')).toBeVisible();
  expect(stackItem.mock.lastCall?.[0].headerConfig?.hidden).toBe(true);
});

it('renders Stack.Header inside a named Stack.Screen with callback options', async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="index" options={({ route }) => ({ title: route.name })}>
          <Stack.Header asChild>
            <Text>Library banner</Text>
          </Stack.Header>
        </Stack.Screen>
      </Stack>
    ),
    index: () => <Text>Home content</Text>,
    detail: () => <Text>Detail content</Text>,
  });

  expect(screen.getByText('Library banner')).toBeVisible();
  await act(() => router.push('/detail'));
  expect(screen.getByText('Detail content')).toBeVisible();
  expect(screen.queryByText('Library banner')).toBeNull();
  expect(
    stackItem.mock.calls.findLast(([props]) => props.screenId?.startsWith('detail:'))?.[0]
      .headerConfig
  ).toMatchObject({ title: 'detail', hidden: false });
});

it('restores the stock header and preserves the page when a custom Stack.Header unmounts', async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="index" options={{ title: 'Library' }} />
      </Stack>
    ),
    index: function Index() {
      const [show, setShow] = useState(true);
      const [draft, setDraft] = useState('Empty draft');
      return (
        <>
          {show && (
            <Stack.Header asChild>
              <Text>Library banner</Text>
            </Stack.Header>
          )}
          <Button
            accessibilityLabel={draft}
            title={draft}
            onPress={() => setDraft('Saved draft')}
          />
          <Button
            accessibilityLabel="Remove custom header"
            title="Remove custom header"
            onPress={() => setShow(false)}
          />
        </>
      );
    },
  });

  expect(screen.getByText('Library banner')).toBeVisible();
  // A custom header hides the stock native header.
  expect(stackItem.mock.lastCall?.[0].headerConfig?.hidden).toBe(true);
  await fireEvent.press(screen.getByRole('button', { name: 'Empty draft' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Remove custom header' }));

  expect(screen.queryByText('Library banner')).toBeNull();
  expect(stackItem.mock.lastCall?.[0].headerConfig).toMatchObject({
    title: 'Library',
    hidden: false,
  });
  expect(screen.getByRole('button', { name: 'Saved draft' })).toBeVisible();
});

// TODO: Merge `Stack.Title` and `Stack.Header` in tree order, and warn when two are mounted at the same time.
it.skip('shows the last custom Stack.Header over an earlier hidden Stack.Header', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Index() {
      const [showCustom, setShowCustom] = useState(true);
      return (
        <>
          <Stack.Header hidden />
          {showCustom && (
            <Stack.Header asChild>
              <Text>Library banner</Text>
            </Stack.Header>
          )}
          <Button
            accessibilityLabel="Remove custom header"
            title="Remove custom header"
            onPress={() => setShowCustom(false)}
          />
        </>
      );
    },
  });

  expect(screen.getByText('Library banner')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Remove custom header' }));
  expect(screen.queryByText('Library banner')).toBeNull();
  expect(stackItem.mock.lastCall?.[0].headerConfig?.hidden).toBe(true);
});

it('restores the native Back button and its action when a hidden BackButton unmounts', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Library content</Text>,
    detail: function Detail() {
      const [hidden, setHidden] = useState(false);
      return (
        <>
          {hidden && <Stack.Screen.BackButton hidden />}
          <Button
            accessibilityLabel="Toggle Back"
            title="Toggle Back"
            onPress={() => setHidden((value) => !value)}
          />
        </>
      );
    },
  });

  await act(() => router.push('/detail'));
  expect(
    stackItem.mock.calls.findLast(([props]) => props.screenId?.startsWith('detail:'))?.[0]
      .headerConfig?.hideBackButton
  ).toBe(false);

  await fireEvent.press(screen.getByRole('button', { name: 'Toggle Back' }));
  expect(stackItem.mock.lastCall?.[0].headerConfig?.hideBackButton).toBe(true);

  await fireEvent.press(screen.getByRole('button', { name: 'Toggle Back' }));
  const detail = stackItem.mock.lastCall?.[0];
  expect(detail?.headerConfig?.hideBackButton).toBe(false);
  expect(detail?.onHeaderBackButtonClicked).toBeDefined();

  await act(() => detail?.onHeaderBackButtonClicked?.());
  expect(screen.getByText('Library content')).toBeVisible();
});

// TODO: Merge `Stack.Title` and `Stack.Header` in tree order, and warn when two are mounted at the same time.
it.skip('keeps the last Stack.Title after an earlier title updates', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Index() {
      const [earlyTitle, setEarlyTitle] = useState('Early 1');
      const [showLast, setShowLast] = useState(true);
      return (
        <>
          <Stack.Title>{earlyTitle}</Stack.Title>
          {showLast && <Stack.Title>Last</Stack.Title>}
          <Button
            accessibilityLabel="Update earlier title"
            title="Update earlier title"
            onPress={() => setEarlyTitle('Early 2')}
          />
          <Button
            accessibilityLabel="Remove last title"
            title="Remove last title"
            onPress={() => setShowLast(false)}
          />
        </>
      );
    },
  });

  expect(stackItem.mock.lastCall?.[0].headerConfig?.title).toBe('Last');
  await fireEvent.press(screen.getByRole('button', { name: 'Update earlier title' }));
  expect(stackItem.mock.lastCall?.[0].headerConfig?.title).toBe('Last');

  await fireEvent.press(screen.getByRole('button', { name: 'Remove last title' }));
  expect(stackItem.mock.lastCall?.[0].headerConfig?.title).toBe('Early 2');
});

it('uses headerTitle before title and preserves the override when returning from a sibling', async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="account" options={{ title: 'Record', headerTitle: 'Account record' }} />
      </Stack>
    ),
    index: () => <Text>Home content</Text>,
    account: () => <Text>Account content</Text>,
    settings: () => <Text>Settings content</Text>,
  });

  await act(() => router.push('/account'));
  expect(screen.getByText('Account content')).toBeVisible();
  expect(
    stackItem.mock.calls.findLast(([props]) => props.screenId?.startsWith('account:'))?.[0]
      .headerConfig?.title
  ).toBe('Account record');

  await act(() => router.push('/settings'));
  expect(screen.getByText('Settings content')).toBeVisible();
  expect(
    stackItem.mock.calls.findLast(([props]) => props.screenId?.startsWith('settings:'))?.[0]
      .headerConfig?.title
  ).toBe('settings');

  await act(() => router.back());
  expect(screen.getByText('Account content')).toBeVisible();
  expect(
    stackItem.mock.calls.findLast(([props]) => props.screenId?.startsWith('account:'))?.[0]
      .headerConfig?.title
  ).toBe('Account record');
});

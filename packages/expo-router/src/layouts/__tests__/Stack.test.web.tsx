/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { Text } from 'react-native';

import { ExpoRoot, router, Stack, useLocalSearchParams } from '../../index';
import { getMockContext } from '../../testing-library/mock-config';

jest.mock('../../react-navigation/elements/Header/HeaderBackground', () => {
  const actual = jest.requireActual<
    typeof import('../../react-navigation/elements/Header/HeaderBackground')
  >('../../react-navigation/elements/Header/HeaderBackground');
  return {
    ...actual,
    HeaderBackground: (props: Parameters<typeof actual.HeaderBackground>[0]) => (
      <actual.HeaderBackground {...props} testID="header-background" />
    ),
  };
});

// The Node Jest project also matches web files. Composition effects require the client build.
const describeClient = process.env.EXPO_SERVER ? describe.skip : describe;

describeClient('Stack on web', () => {
  const resizeObserverDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');

  beforeAll(() => {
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

  beforeEach(() => {
    jest.replaceProperty(process, 'env', { ...process.env, EXPO_ROUTER_IMPORT_MODE: 'sync' });
  });

  afterEach(() => jest.restoreAllMocks());

  it('restores the layout title when a page unmounts Stack.Screen.Title', () => {
    const context = getMockContext({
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
            <button onClick={() => setShow((shown) => !shown)}>Toggle title</button>
            <button onClick={() => setDraft('Saved draft')}>{draft}</button>
          </>
        );
      },
    });
    render(<ExpoRoot context={context} location="/" />);

    expect(screen.getByRole('heading', { name: 'Custom title' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Empty draft' }));
    fireEvent.click(screen.getByRole('button', { name: 'Toggle title' }));
    expect(screen.getByRole('heading', { name: 'Base title' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Saved draft' })).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Toggle title' }));
    expect(screen.getByRole('heading', { name: 'Custom title' })).toBeVisible();
  });

  it('renders a custom title from Stack.Title in a named layout screen', () => {
    const context = getMockContext({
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
    render(<ExpoRoot context={context} location="/" />);

    expect(screen.getByText('Custom library title')).toBeVisible();
    act(() => router.push('/detail'));
    expect(screen.getByText('Book content')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Book details' })).toBeVisible();

    act(() => router.back());
    expect(screen.getByText('Custom library title')).toBeVisible();
  });

  it('updates Stack.Title from route params while preserving Stack.Header styling', () => {
    const context = getMockContext({
      _layout: () => <Stack />,
      index: function Index() {
        const { name } = useLocalSearchParams<{ name?: string }>();
        return (
          <>
            <Stack.Title>{name ?? 'Default title'}</Stack.Title>
            <Stack.Header style={{ backgroundColor: 'lightblue' }} />
            <button onClick={() => router.setParams({ name: 'Updated title' })}>Rename</button>
          </>
        );
      },
    });
    render(<ExpoRoot context={context} location="/" />);

    expect(screen.getByRole('heading', { name: 'Default title' })).toBeVisible();
    expect(screen.getByTestId('header-background')).toHaveStyle({
      backgroundColor: 'rgb(173, 216, 230)',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
    expect(screen.getByRole('heading', { name: 'Updated title' })).toBeVisible();
    expect(screen.getByTestId('header-background')).toHaveStyle({
      backgroundColor: 'rgb(173, 216, 230)',
    });
  });

  // TODO: Merge `Stack.Title` and `Stack.Header` in tree order, and warn when two are mounted at the same time.
  it.skip('replaces an earlier custom Stack.Title with the last plain Stack.Title', () => {
    const context = getMockContext({
      _layout: () => <Stack />,
      index: function Index() {
        const [showPlain, setShowPlain] = useState(true);
        return (
          <>
            <Stack.Title asChild>
              <Text>Custom title component</Text>
            </Stack.Title>
            {showPlain && <Stack.Title>Plain</Stack.Title>}
            <button onClick={() => setShowPlain(false)}>Remove plain title</button>
          </>
        );
      },
    });
    render(<ExpoRoot context={context} location="/" />);

    expect(screen.queryByText('Custom title component')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Plain' })).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Remove plain title' }));
    expect(screen.getByText('Custom title component')).toBeVisible();
  });

  it('lets a named screen show its header when Stack.Header hides headers by default', () => {
    const context = getMockContext({
      _layout: () => (
        <Stack screenOptions={({ route }) => ({ title: `Title: ${route.name}` })}>
          <Stack.Header hidden />
          <Stack.Screen name="detail" options={{ headerShown: true }} />
        </Stack>
      ),
      index: () => <Text>Home content</Text>,
      detail: () => <Text>Detail content</Text>,
    });
    render(<ExpoRoot context={context} location="/" />);

    expect(screen.getByText('Home content')).toBeVisible();
    expect(screen.queryByRole('heading')).toBeNull();

    act(() => router.push('/detail'));
    expect(screen.getByText('Detail content')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Title: detail' })).toBeVisible();

    act(() => router.back());
    expect(screen.getByText('Home content')).toBeVisible();
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('renders Stack.Header inside a named Stack.Screen with callback options', () => {
    const context = getMockContext({
      _layout: () => (
        <Stack>
          <Stack.Screen name="index" options={({ route }) => ({ title: `Library ${route.name}` })}>
            <Stack.Header asChild>
              <Text>Library banner</Text>
            </Stack.Header>
          </Stack.Screen>
        </Stack>
      ),
      index: () => <Text>Home content</Text>,
      detail: () => <Text>Detail content</Text>,
    });
    render(<ExpoRoot context={context} location="/" />);

    expect(screen.getByText('Library banner')).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Library index' })).toBeNull();

    act(() => router.push('/detail'));
    expect(screen.getByText('Detail content')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'detail' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Library index, back' })).toBeVisible();
  });

  it('restores the stock header and preserves the page when a custom Stack.Header unmounts', () => {
    const context = getMockContext({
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
            <button onClick={() => setDraft('Saved draft')}>{draft}</button>
            <button onClick={() => setShow(false)}>Remove custom header</button>
          </>
        );
      },
    });
    render(<ExpoRoot context={context} location="/" />);

    expect(screen.getByText('Library banner')).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Library' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Empty draft' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove custom header' }));

    expect(screen.queryByText('Library banner')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Library' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Saved draft' })).toBeVisible();
  });

  // TODO: Merge `Stack.Title` and `Stack.Header` in tree order, and warn when two are mounted at the same time.
  it.skip('shows the last custom Stack.Header over an earlier hidden Stack.Header', () => {
    const context = getMockContext({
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
            <button onClick={() => setShowCustom(false)}>Remove custom header</button>
          </>
        );
      },
    });
    render(<ExpoRoot context={context} location="/" />);

    expect(screen.getByText('Library banner')).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Remove custom header' }));
    expect(screen.queryByText('Library banner')).toBeNull();
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('uses the BackButton label from a named layout screen and returns to the previous screen', async () => {
    const context = getMockContext({
      _layout: () => (
        <Stack>
          <Stack.Screen name="detail">
            <Stack.Screen.BackButton>Return to library</Stack.Screen.BackButton>
          </Stack.Screen>
        </Stack>
      ),
      index: () => <Text>Library content</Text>,
      detail: () => <Text>Detail content</Text>,
    });
    render(<ExpoRoot context={context} location="/" />);

    act(() => router.push('/detail'));
    expect(screen.getByText('Detail content')).toBeVisible();

    const back = screen.getByRole('link', { name: 'Return to library, back' });
    expect(back).toBeVisible();
    expect(back).toHaveAttribute('href', '/');
    fireEvent.click(back);

    await waitFor(() => expect(screen.getByText('Library content')).toBeVisible());
    expect(screen.queryByRole('link', { name: 'Return to library, back' })).toBeNull();
  });

  // TODO: The web `NativeStackView` reads `headerBackVisible`.
  it.skip('hides the Back link while a hidden BackButton is mounted and restores it on unmount', async () => {
    const context = getMockContext({
      _layout: () => (
        <Stack>
          <Stack.Screen name="index" options={{ title: 'Return to library' }} />
        </Stack>
      ),
      index: () => <Text>Library content</Text>,
      detail: function Detail() {
        const [hidden, setHidden] = useState(false);
        return (
          <>
            {hidden && <Stack.Screen.BackButton hidden />}
            <button onClick={() => setHidden((value) => !value)}>Toggle Back</button>
          </>
        );
      },
    });
    render(<ExpoRoot context={context} location="/" />);

    act(() => router.push('/detail'));

    const back = screen.getByRole('link', { name: 'Return to library, back' });
    expect(back).toBeVisible();
    expect(back).toHaveAttribute('href', '/');
    fireEvent.click(screen.getByRole('button', { name: 'Toggle Back' }));
    expect(screen.queryByRole('link')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Toggle Back' }));
    fireEvent.click(screen.getByRole('link', { name: 'Return to library, back' }));
    await waitFor(() => expect(screen.getByText('Library content')).toBeVisible());
    expect(screen.queryByRole('link', { name: 'Return to library, back' })).toBeNull();
  });

  // TODO: Merge `Stack.Title` and `Stack.Header` in tree order, and warn when two are mounted at the same time.
  it.skip('keeps the last Stack.Title after an earlier title updates', () => {
    const context = getMockContext({
      _layout: () => <Stack />,
      index: function Index() {
        const [earlyTitle, setEarlyTitle] = useState('Early 1');
        const [showLast, setShowLast] = useState(true);
        return (
          <>
            <Stack.Title>{earlyTitle}</Stack.Title>
            {showLast && <Stack.Title>Last</Stack.Title>}
            <button onClick={() => setEarlyTitle('Early 2')}>Update earlier title</button>
            <button onClick={() => setShowLast(false)}>Remove last title</button>
          </>
        );
      },
    });
    render(<ExpoRoot context={context} location="/" />);

    expect(screen.getByRole('heading', { name: 'Last' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Update earlier title' }));
    expect(screen.getByRole('heading', { name: 'Last' })).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Remove last title' }));
    expect(screen.getByRole('heading', { name: 'Early 2' })).toBeVisible();
  });

  it('uses headerTitle before title and preserves the override when returning from a sibling', () => {
    const context = getMockContext({
      _layout: () => (
        <Stack>
          <Stack.Screen
            name="account"
            options={{ title: 'Record', headerTitle: 'Account record' }}
          />
        </Stack>
      ),
      index: () => <Text>Home content</Text>,
      account: () => <Text>Account content</Text>,
      settings: () => <Text>Settings content</Text>,
    });
    render(<ExpoRoot context={context} location="/" />);

    act(() => router.push('/account'));
    expect(screen.getByText('Account content')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Account record' })).toBeVisible();

    act(() => router.push('/settings'));
    expect(screen.getByText('Settings content')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'settings' })).toBeVisible();

    act(() => router.back());
    expect(screen.getByText('Account content')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Account record' })).toBeVisible();
  });
});

/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import * as Linking from 'expo-linking';
import { useRef, useState, type Ref } from 'react';
import { Pressable, Text, View } from 'react-native';
import { StyleSheet } from 'react-native-web';

import { RoutingQueueProvider } from '../../global-state/routingQueueContext';
import { ExpoRoot, Link, Stack, router, useLocalSearchParams } from '../../index';
import { getMockContext } from '../../testing-library/mock-config';

// The web Stack observes its frame, which jsdom does not implement.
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
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  jest.restoreAllMocks();
});

it('renders an accessible anchor and handles ordinary clicks client-side', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: function Home() {
          const [status, setStatus] = useState('Home');
          return (
            <>
              <Text>{status}</Text>
              <button type="button" onClick={() => setStatus('Marked home')}>
                Mark home
              </button>
              <Link href="/detail">Open detail</Link>
            </>
          );
        },
        detail: () => <Text>Detail</Text>,
      })}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Mark home' }));
  const link = screen.getByRole('link', { name: 'Open detail' });
  expect(link.tagName).toBe('A');
  expect(link).toHaveAttribute('href', '/detail');
  const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });

  fireEvent(link, click);
  expect(click.defaultPrevented).toBe(true);
  expect(await screen.findByText('Detail')).toBeVisible();
  expect(screen.queryByRole('link', { name: 'Open detail' })).toBeNull();

  await act(() => router.back());
  await waitFor(() => expect(screen.getByText('Marked home')).toBeVisible());
});

it('encodes an object href in the anchor and updates it on rerender', () => {
  const { rerender } = render(
    <Link href={{ pathname: '/users/[id]', params: { id: 'A&B', tab: 'notes & drafts' } }}>
      Open user
    </Link>,
    { wrapper: RoutingQueueProvider }
  );
  expect(screen.getByRole('link', { name: 'Open user' })).toHaveAttribute(
    'href',
    '/users/A%26B?tab=notes%20%26%20drafts'
  );

  rerender(
    <Link href={{ pathname: '/users/[id]', params: { id: '7', tab: 'activity' } }}>Open user</Link>
  );
  expect(screen.getByRole('link', { name: 'Open user' })).toHaveAttribute(
    'href',
    '/users/7?tab=activity'
  );
});

it('links to the user index with an undefined dynamic path param', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => (
          <Link href={{ pathname: '/user/[id]', params: { id: undefined } }}>Open user</Link>
        ),
        'user/index': () => <Text>User index</Text>,
        'user/[id]': () => <Text>User details</Text>,
      })}
    />
  );

  const link = screen.getByRole('link', { name: 'Open user' });
  expect(link.tagName).toBe('A');
  expect(link).toHaveAttribute('href', '/user/');
  fireEvent.click(link);
  expect(await screen.findByText('User index')).toBeVisible();
});

it('links to the user index with a null dynamic path param', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => <Link href={{ pathname: '/user/[id]', params: { id: null } }}>Open user</Link>,
        'user/index': () => <Text>User index</Text>,
        'user/[id]': () => <Text>User details</Text>,
      })}
    />
  );

  const link = screen.getByRole('link', { name: 'Open user' });
  expect(link.tagName).toBe('A');
  expect(link).toHaveAttribute('href', '/user/');
  fireEvent.click(link);
  expect(await screen.findByText('User index')).toBeVisible();
});

it('asChild uses the child as the only anchor and preserves its content', () => {
  render(
    <Link asChild href="/foo">
      <View testID="child">
        <Text>Button</Text>
      </View>
    </Link>,
    { wrapper: RoutingQueueProvider }
  );

  const link = screen.getByRole('link', { name: 'Button' });
  expect(link.tagName).toBe('A');
  expect(link).toHaveAttribute('data-testid', 'child');
  expect(link).toHaveAttribute('href', '/foo');
  expect(within(link).getByText('Button')).toBeVisible();
  expect(screen.getAllByRole('link')).toHaveLength(1);
});

it('reports an array style on a slotted child', () => {
  expect(() =>
    render(
      <Link asChild href="/foo">
        <View style={[{ padding: 10 }, { margin: 5 }]}>
          <Text>Foo</Text>
        </View>
      </Link>,
      { wrapper: RoutingQueueProvider }
    )
  ).toThrow(
    new Error(
      '[expo-router]: You are passing an array of styles to a child of <Slot>. Consider flattening the styles with StyleSheet.flatten before passing them to the child component.'
    )
  );
});

it('applies a style function on a slotted child when the Link has no style', () => {
  render(
    <Link asChild href="/foo">
      <Pressable style={({ pressed }) => ({ backgroundColor: pressed ? 'red' : 'blue' })}>
        <Text>Foo</Text>
      </Pressable>
    </Link>,
    { wrapper: RoutingQueueProvider }
  );

  const link = screen.getByRole('link', { name: 'Foo' });
  expect(window.getComputedStyle(link).backgroundColor).toBe('rgb(0, 0, 255)');
});

it('applies a style function on a slotted child when the Link style is null', () => {
  render(
    <Link asChild href="/foo" style={null}>
      <Pressable style={({ pressed }) => ({ backgroundColor: pressed ? 'red' : 'blue' })}>
        <Text>Foo</Text>
      </Pressable>
    </Link>,
    { wrapper: RoutingQueueProvider }
  );

  const link = screen.getByRole('link', { name: 'Foo' });
  expect(window.getComputedStyle(link).backgroundColor).toBe('rgb(0, 0, 255)');
});

it('applies a style function on a slotted child when the Link style is false', () => {
  render(
    <Link asChild href="/foo" style={false}>
      <Pressable style={({ pressed }) => ({ backgroundColor: pressed ? 'red' : 'blue' })}>
        <Text>Foo</Text>
      </Pressable>
    </Link>,
    { wrapper: RoutingQueueProvider }
  );

  const link = screen.getByRole('link', { name: 'Foo' });
  expect(window.getComputedStyle(link).backgroundColor).toBe('rgb(0, 0, 255)');
});

it('reports a style function on a slotted child when the Link has a style', () => {
  expect(() =>
    render(
      <Link asChild href="/foo" style={{ color: 'red' }}>
        <Pressable style={({ pressed }) => ({ backgroundColor: pressed ? 'red' : 'blue' })}>
          <Text>Foo</Text>
        </Pressable>
      </Link>,
      { wrapper: RoutingQueueProvider }
    )
  ).toThrow(
    new Error(
      '[expo-router]: You are passing a style function to a child of <Slot> while <Slot> also has a style. Consider combining both in the child function.'
    )
  );
});

it('passes browser attributes to the default anchor', () => {
  render(
    <Link href="/foo" download="file.png" rel="noopener" target="_blank">
      Download
    </Link>,
    { wrapper: RoutingQueueProvider }
  );

  const link = screen.getByRole('link', { name: 'Download' });
  expect(link).toHaveAttribute('download', 'file.png');
  expect(link).toHaveAttribute('rel', 'noopener');
  expect(link).toHaveAttribute('target', '_blank');
});

it('applies both an inline style and className to the anchor', () => {
  render(
    <Link href="/foo" style={{ color: 'red' }} className="xxx">
      Foo
    </Link>,
    { wrapper: RoutingQueueProvider }
  );

  const link = screen.getByRole('link', { name: 'Foo' });
  expect(link).toHaveClass('xxx');
  expect(window.getComputedStyle(link).color).toBe('rgb(255, 0, 0)');
});

it('applies both a registered style and className to the anchor', () => {
  const styles = StyleSheet.create({ link: { color: 'red' } });
  render(
    <>
      {/* Supply the generated stylesheet when the Node project renders with the server preset. */}
      <style>{StyleSheet.getSheet().textContent}</style>
      <Link href="/foo" style={styles.link} className="xxx">
        Foo
      </Link>
    </>,
    { wrapper: RoutingQueueProvider }
  );

  const link = screen.getByRole('link', { name: 'Foo' });
  expect(link).toHaveClass('xxx');
  expect(window.getComputedStyle(link).color).toBe('rgb(255, 0, 0)');
});

// TODO: Resolve the href once with `relativeToDirectory` for the press, the prefetch, and the web anchor.
it.skip('exposes the directory-relative destination to the browser', async () => {
  window.history.replaceState(null, '', '/parent');
  render(
    <ExpoRoot
      location={new URL(window.location.href)}
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        'parent/index': () => (
          <Link href="./child" relativeToDirectory>
            Open child
          </Link>
        ),
        'parent/child': () => <Text>Nested child</Text>,
        child: () => <Text>Root child</Text>,
      })}
    />
  );

  const link = screen.getByRole('link', { name: 'Open child' });
  expect(link).toHaveProperty('pathname', '/parent/child');
  fireEvent.click(link);
  expect(await screen.findByText('Nested child')).toBeVisible();
});

it('preserves parentheses in search params from an object href', () => {
  render(<Link href={{ pathname: '/test', params: { a: '(a)', b: 'b' } }}>Foo</Link>, {
    wrapper: RoutingQueueProvider,
  });

  expect(screen.getByRole('link', { name: 'Foo' })).toHaveAttribute('href', '/test?a=(a)&b=b');
});

it('strips route groups from the anchor path while preserving the query', () => {
  render(<Link href="/(app)/test?a=(a)">Foo</Link>, { wrapper: RoutingQueueProvider });

  expect(screen.getByRole('link', { name: 'Foo' })).toHaveAttribute('href', '/test?a=(a)');
});

it('renders the root anchor for a group-only href', () => {
  render(<Link href="/(app)">Home</Link>, { wrapper: RoutingQueueProvider });

  expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
});

it('opens an HTTPS link with parentheses intact', () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  render(
    <ExpoRoot
      context={getMockContext({
        index: () => <Link href="https://example.com/my/cool/(file).pdf">Open PDF</Link>,
      })}
    />
  );

  const link = screen.getByRole('link', { name: 'Open PDF' });
  const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
  fireEvent(link, click);

  expect(link).toHaveAttribute('href', 'https://example.com/my/cool/(file).pdf');
  expect([
    { defaultPrevented: false, opened: [] },
    { defaultPrevented: true, opened: [['https://example.com/my/cool/(file).pdf']] },
  ]).toContainEqual({ defaultPrevented: click.defaultPrevented, opened: openURL.mock.calls });
  expect(link).toBeVisible();
});

it('opens a network-path link without adding a scheme', () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  render(
    <ExpoRoot
      context={getMockContext({
        index: () => <Link href="//expo.dev/router">Open Expo Router</Link>,
      })}
    />
  );

  const link = screen.getByRole('link', { name: 'Open Expo Router' });
  const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
  fireEvent(link, click);

  expect(link).toHaveAttribute('href', '//expo.dev/router');
  expect([
    { defaultPrevented: false, opened: [] },
    { defaultPrevented: true, opened: [['//expo.dev/router']] },
  ]).toContainEqual({ defaultPrevented: click.defaultPrevented, opened: openURL.mock.calls });
  expect(link).toBeVisible();
});

it('opens a mailto link with the address intact', () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  render(
    <ExpoRoot
      context={getMockContext({
        index: () => <Link href="mailto:hello@example.com">Send mail</Link>,
      })}
    />
  );

  const link = screen.getByRole('link', { name: 'Send mail' });
  const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
  fireEvent(link, click);

  expect(link).toHaveAttribute('href', 'mailto:hello@example.com');
  expect([
    { defaultPrevented: false, opened: [] },
    { defaultPrevented: true, opened: [['mailto:hello@example.com']] },
  ]).toContainEqual({ defaultPrevented: click.defaultPrevented, opened: openURL.mock.calls });
  expect(link).toBeVisible();
});

it('navigates to the selected group even though the anchor omits it', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => <Link href="/(staff)/test">Open staff test</Link>,
        '(staff)/test': () => <Text>Staff test</Text>,
        '(public)/test': () => <Text>Public test</Text>,
      })}
    />
  );

  const link = screen.getByRole('link', { name: 'Open staff test' });
  expect(link).toHaveAttribute('href', '/test');
  fireEvent.click(link);
  expect(await screen.findByText('Staff test')).toBeVisible();

  await act(() => router.back());
  expect(await screen.findByRole('link', { name: 'Open staff test' })).toBeVisible();
});

it('delivers a relative href fragment to the destination', async () => {
  window.history.replaceState(null, '', '/docs/read');
  render(
    <ExpoRoot
      location={new URL(window.location.href)}
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        'docs/read': () => <Link href="./guide#notes">Open guide notes</Link>,
        'docs/guide': function Guide() {
          const { '#': fragment } = useLocalSearchParams();
          return (
            <>
              <Text>Guide</Text>
              <Text>Section: {fragment}</Text>
            </>
          );
        },
      })}
    />
  );

  const link = screen.getByRole('link', { name: 'Open guide notes' });
  expect(link).toHaveProperty('pathname', '/docs/guide');
  expect(link).toHaveProperty('hash', '#notes');
  fireEvent.click(link);
  expect(await screen.findByText('Guide')).toBeVisible();
  expect(screen.getByText(/^Section:/)).toHaveTextContent('Section: notes');

  await act(() => router.back());
  expect(await screen.findByRole('link', { name: 'Open guide notes' })).toBeVisible();
});

// TODO: Accept `_self` in `eventShouldPreventDefault`.
it.skip('uses client navigation for an explicit _self target', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: function Home() {
          const [status, setStatus] = useState('Home');
          return (
            <>
              <Text>{status}</Text>
              <button type="button" onClick={() => setStatus('Marked home')}>
                Mark home
              </button>
              <Link href="/detail" target="_self">
                Open detail
              </Link>
            </>
          );
        },
        detail: () => <Text>Detail</Text>,
      })}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Mark home' }));
  const link = screen.getByRole('link', { name: 'Open detail' });
  expect(link).toHaveAttribute('target', '_self');
  const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });

  fireEvent(link, click);
  expect(click.defaultPrevented).toBe(true);
  expect(await screen.findByText('Detail')).toBeVisible();

  await act(() => router.back());
  await waitFor(() => expect(screen.getByText('Marked home')).toBeVisible());
});

it('stays on the current page when the Link onPress cancels activation', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: function Home() {
          const [status, setStatus] = useState('Home');
          return (
            <>
              <Text>{status}</Text>
              <Link
                href="/detail"
                onPress={(event) => {
                  event.preventDefault();
                  setStatus('Canceled');
                }}>
                Cancel detail
              </Link>
              <Link href="/detail">Open detail</Link>
            </>
          );
        },
        detail: () => <Text>Detail</Text>,
      })}
    />
  );

  fireEvent.click(screen.getByRole('link', { name: 'Cancel detail' }));
  expect(screen.getByText('Canceled')).toBeVisible();
  expect(screen.queryByText('Detail')).toBeNull();

  fireEvent.click(screen.getByRole('link', { name: 'Open detail' }));
  expect(await screen.findByText('Detail')).toBeVisible();
});

// TODO: Leave `download` clicks to the browser on web.
it.skip('leaves a same-tab download to the browser', () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => (
          <>
            <Text>Home</Text>
            <Link href="/file.txt" download="file.txt">
              Download file
            </Link>
          </>
        ),
        'file.txt': () => <Text>File page</Text>,
      })}
    />
  );

  const link = screen.getByRole('link', { name: 'Download file' });
  expect(link).toHaveAttribute('download', 'file.txt');
  const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
  fireEvent(link, click);

  expect(click.defaultPrevented).toBe(false);
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('File page')).toBeNull();
});

describe('base URL', () => {
  beforeEach(() => {
    process.env.EXPO_BASE_URL = '/base_url';
  });

  it('prefixes internal anchor hrefs with the configured base URL', () => {
    render(<Link href="/foo">Foo</Link>, { wrapper: RoutingQueueProvider });

    expect(screen.getByRole('link', { name: 'Foo' })).toHaveAttribute('href', '/base_url/foo');
  });

  it('keeps network-path anchor hrefs intact with a configured base URL', () => {
    render(<Link href="//www.example.com/foo">Foo</Link>, { wrapper: RoutingQueueProvider });

    expect(screen.getByRole('link', { name: 'Foo' })).toHaveAttribute(
      'href',
      '//www.example.com/foo'
    );
  });

  it('keeps absolute anchor hrefs intact with a configured base URL', () => {
    render(<Link href="https://www.example.com/foo">Foo</Link>, { wrapper: RoutingQueueProvider });

    expect(screen.getByRole('link', { name: 'Foo' })).toHaveAttribute(
      'href',
      'https://www.example.com/foo'
    );
  });
});

it('leaves Meta clicks to the browser', () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => <Link href="/detail">Open detail</Link>,
        detail: () => <Text>Detail</Text>,
      })}
    />
  );

  const link = screen.getByRole('link', { name: 'Open detail' });
  const click = new MouseEvent('click', {
    bubbles: true,
    cancelable: true,
    button: 0,
    metaKey: true,
  });
  fireEvent(link, click);

  expect(click.defaultPrevented).toBe(false);
  expect(link).toBeVisible();
  expect(screen.queryByText('Detail')).toBeNull();
});

it('leaves Alt clicks to the browser', () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => <Link href="/detail">Open detail</Link>,
        detail: () => <Text>Detail</Text>,
      })}
    />
  );

  const link = screen.getByRole('link', { name: 'Open detail' });
  const click = new MouseEvent('click', {
    bubbles: true,
    cancelable: true,
    button: 0,
    altKey: true,
  });
  fireEvent(link, click);

  expect(click.defaultPrevented).toBe(false);
  expect(link).toBeVisible();
  expect(screen.queryByText('Detail')).toBeNull();
});

it('leaves Ctrl clicks to the browser', () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => <Link href="/detail">Open detail</Link>,
        detail: () => <Text>Detail</Text>,
      })}
    />
  );

  const link = screen.getByRole('link', { name: 'Open detail' });
  const click = new MouseEvent('click', {
    bubbles: true,
    cancelable: true,
    button: 0,
    ctrlKey: true,
  });
  fireEvent(link, click);

  expect(click.defaultPrevented).toBe(false);
  expect(link).toBeVisible();
  expect(screen.queryByText('Detail')).toBeNull();
});

it('leaves Shift clicks to the browser', () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => <Link href="/detail">Open detail</Link>,
        detail: () => <Text>Detail</Text>,
      })}
    />
  );

  const link = screen.getByRole('link', { name: 'Open detail' });
  const click = new MouseEvent('click', {
    bubbles: true,
    cancelable: true,
    button: 0,
    shiftKey: true,
  });
  fireEvent(link, click);

  expect(click.defaultPrevented).toBe(false);
  expect(link).toBeVisible();
  expect(screen.queryByText('Detail')).toBeNull();
});

it('leaves middle clicks to the browser', () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => <Link href="/detail">Open detail</Link>,
        detail: () => <Text>Detail</Text>,
      })}
    />
  );

  const link = screen.getByRole('link', { name: 'Open detail' });
  const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 1 });
  fireEvent(link, click);

  expect(click.defaultPrevented).toBe(false);
  expect(link).toBeVisible();
  expect(screen.queryByText('Detail')).toBeNull();
});

it('leaves clicks on a _blank target to the browser', () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => (
          <Link href="/detail" target="_blank">
            Open detail
          </Link>
        ),
        detail: () => <Text>Detail</Text>,
      })}
    />
  );

  const link = screen.getByRole('link', { name: 'Open detail' });
  const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
  fireEvent(link, click);

  expect(click.defaultPrevented).toBe(false);
  expect(link).toBeVisible();
  expect(screen.queryByText('Detail')).toBeNull();
  expect(link).toHaveAttribute('target', '_blank');
});

// TODO: React Native Web adds `_` to a named target. Report it upstream.
it.skip('preserves a named browser target and leaves activation to the browser', () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => (
          // @ts-expect-error A named browsing context is valid in HTML but rejected by Link's type.
          <Link href="/detail" target="reports">
            Open detail
          </Link>
        ),
        detail: () => <Text>Detail</Text>,
      })}
    />
  );

  const link = screen.getByRole('link', { name: 'Open detail' });
  const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
  fireEvent(link, click);

  expect(click.defaultPrevented).toBe(false);
  expect(link).toBeVisible();
  expect(screen.queryByText('Detail')).toBeNull();
  expect(link).toHaveAttribute('target', 'reports');
});

it('runs the custom anchor click handler once and activates the asChild Link', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: function Home() {
          const [clicks, setClicks] = useState(0);
          return (
            <>
              <Text>Clicks: {clicks}</Text>
              <Link asChild href="/detail">
                {/* Link supplies href to this anchor. */}
                <a onClick={() => setClicks((count) => count + 1)}>Open detail</a>
              </Link>
            </>
          );
        },
        detail: () => <Text>Detail</Text>,
      })}
    />
  );

  fireEvent.click(screen.getByRole('link', { name: 'Open detail' }));
  expect(await screen.findByText('Detail')).toBeVisible();

  await act(() => router.back());
  await waitFor(() => expect(screen.getByText('Clicks: 1')).toBeVisible());
});

it('passes browser attributes directly to a slotted anchor', () => {
  render(
    <Link asChild href="/foo" download="file.png" rel="noopener" target="_blank">
      <a>Download</a>
    </Link>,
    { wrapper: RoutingQueueProvider }
  );

  const link = screen.getByRole('link', { name: 'Download' });
  expect(link).toHaveAttribute('href', '/foo');
  expect(link).toHaveAttribute('download', 'file.png');
  expect(link).toHaveAttribute('rel', 'noopener');
  expect(link).toHaveAttribute('target', '_blank');
});

it('focuses and activates a default anchor through the Link ref', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: function Home() {
          const linkRef = useRef<HTMLAnchorElement>(null);
          return (
            <>
              <button type="button" onClick={() => linkRef.current?.focus()}>
                Focus detail link
              </button>
              <Link
                // The web Link forwards its Text-typed ref to an HTML anchor.
                ref={linkRef as unknown as Ref<Text>}
                href="/detail">
                Open detail
              </Link>
            </>
          );
        },
        detail: () => <Text>Detail</Text>,
      })}
    />
  );

  const link = screen.getByRole('link', { name: 'Open detail' });
  fireEvent.click(screen.getByRole('button', { name: 'Focus detail link' }));
  expect(link).toHaveFocus();
  fireEvent.click(link);
  expect(await screen.findByText('Detail')).toBeVisible();
});

it('focuses and activates the asChild anchor through the Link ref', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: function Home() {
          const linkRef = useRef<HTMLAnchorElement>(null);
          return (
            <>
              <button type="button" onClick={() => linkRef.current?.focus()}>
                Focus detail link
              </button>
              <Link
                // The web Link forwards its Text-typed ref to an HTML anchor.
                ref={linkRef as unknown as Ref<Text>}
                asChild
                href="/detail">
                <a>Open detail</a>
              </Link>
            </>
          );
        },
        detail: () => <Text>Detail</Text>,
      })}
    />
  );

  const link = screen.getByRole('link', { name: 'Open detail' });
  fireEvent.click(screen.getByRole('button', { name: 'Focus detail link' }));
  expect(link).toHaveFocus();
  fireEvent.click(link);
  expect(await screen.findByText('Detail')).toBeVisible();

  await act(() => router.back());
  expect(await screen.findByRole('link', { name: 'Open detail' })).toBeVisible();
});

it('goes back to the previous visit when clicking a parent href', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => <Text>Home</Text>,
        sibling: () => <Text>Sibling</Text>,
        'folder/index': () => <Text>Folder index</Text>,
        'folder/current': () => <Link href="..">Return to previous screen</Link>,
      })}
    />
  );

  await act(() => router.push('/sibling'));
  await act(() => router.push('/folder/current'));
  const link = screen.getByRole('link', { name: 'Return to previous screen' });
  expect(link).toHaveAttribute('href', '..');

  fireEvent.click(link);
  await waitFor(() => expect(screen.getByText('Sibling')).toBeVisible());
  expect(screen.queryByText('Folder index')).toBeNull();

  await act(() => router.back());
  await waitFor(() => expect(screen.getByText('Home')).toBeVisible());
  expect(router.canGoBack()).toBe(false);
});

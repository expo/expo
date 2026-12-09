/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useEffect, useState } from 'react';

import { ExpoRoot } from '../../ExpoRoot';
import { DefaultTheme, ThemeProvider } from '../../react-navigation/native';
import { getMockContext } from '../../testing-library/mock-config';
import { Drawer, DrawerItem, DrawerItemList, useDrawerProgress } from '../Drawer';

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
  window.history.replaceState(null, '', '/');
});

// TODO: A `DrawerItem` with `href` renders as `<a role="link">` on web.
it.skip('renders a drawer item with an href as an accessible anchor', () => {
  render(
    <ThemeProvider value={DefaultTheme}>
      <DrawerItem label="Home" href="/home" focused onPress={() => {}} />
    </ThemeProvider>
  );

  const link = screen.getByRole('link', { name: 'Home' });
  expect(link).toHaveAttribute('href', '/home');
  expect(link.tagName).toBe('A');
});

it('builds hrefs for unvisited items and updates the current-page marker after navigation', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => (
          <Drawer
            screenOptions={{ overlayAccessibilityLabel: 'Dismiss catalog menu' }}
            drawerContent={(props) => (
              <nav aria-label="Catalog menu">
                <DrawerItemList {...props} />
              </nav>
            )}>
            <Drawer.Screen name="index" options={{ drawerLabel: 'Home' }} />
            <Drawer.Screen name="catalog/settings" options={{ drawerLabel: 'Settings' }} />
          </Drawer>
        ),
        index: () => <div>Home screen</div>,
        'catalog/settings': () => <div>Settings screen</div>,
      })}
    />
  );

  expect(screen.queryByText('Settings screen')).toBeNull();
  await act(() => fireEvent.click(screen.getByRole('button', { name: 'Show navigation menu' })));
  const menu = within(screen.getByRole('navigation', { name: 'Catalog menu' }));
  const settings = menu.getByText('Settings').closest('[href]');
  expect(settings).toHaveAttribute('href', '/catalog/settings');
  await act(() => fireEvent.click(menu.getByText('Settings')));
  expect(await screen.findByText('Settings screen')).toBeVisible();
  expect(window.location.pathname).toBe('/catalog/settings');
  expect(screen.queryByRole('button', { name: 'Dismiss catalog menu' })).toBeNull();

  await act(() => fireEvent.click(screen.getByRole('button', { name: 'Show navigation menu' })));
  expect(menu.getByText('Settings').closest('[href]')).toHaveAttribute('aria-current', 'page');
  expect(menu.getByText('Home').closest('[href]')).toHaveAttribute('href', '/');
});

it('keeps path and query parameters in the href for a visited dynamic item', async () => {
  const initialUrl = '/user/42?mode=read';
  window.history.replaceState(null, '', initialUrl);

  render(
    <ExpoRoot
      location={initialUrl}
      context={getMockContext({
        _layout: () => (
          <Drawer
            drawerContent={(props) => (
              <nav aria-label="User menu">
                <DrawerItemList {...props} />
              </nav>
            )}>
            <Drawer.Screen name="index" options={{ drawerLabel: 'Home' }} />
            <Drawer.Screen name="user/[id]" options={{ drawerLabel: 'User' }} />
          </Drawer>
        ),
        index: () => <div>Home screen</div>,
        'user/[id]': () => <div>User screen</div>,
      })}
    />
  );

  expect(screen.getByText('User screen')).toBeVisible();
  await act(() => fireEvent.click(screen.getByRole('button', { name: 'Show navigation menu' })));
  const menu = within(screen.getByRole('navigation', { name: 'User menu' }));
  await act(() => fireEvent.click(menu.getByText('Home')));
  expect(await screen.findByText('Home screen')).toBeVisible();

  await act(() => fireEvent.click(screen.getByRole('button', { name: 'Show navigation menu' })));
  expect(menu.getByText('User').closest('[href]')).toHaveAttribute('href', '/user/42?mode=read');
});

it('opens from the default header and closes from the accessible overlay', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => (
          <Drawer screenOptions={{ overlayAccessibilityLabel: 'Dismiss account menu' }}>
            <Drawer.Screen name="index" />
          </Drawer>
        ),
        index: () => <div>Home screen</div>,
      })}
    />
  );

  expect(screen.queryByRole('button', { name: 'Dismiss account menu' })).toBeNull();
  await act(() => fireEvent.click(screen.getByRole('button', { name: 'Show navigation menu' })));
  await act(() => fireEvent.click(screen.getByRole('button', { name: 'Dismiss account menu' })));
  expect(screen.queryByRole('button', { name: 'Dismiss account menu' })).toBeNull();
  expect(screen.getByText('Home screen')).toBeVisible();
  expect(window.location.pathname).toBe('/');

  await act(() => fireEvent.click(screen.getByRole('button', { name: 'Show navigation menu' })));
  expect(screen.getByRole('button', { name: 'Dismiss account menu' })).toBeVisible();
});

it('updates drawer progress from zero to one and back without remounting its content', async () => {
  const mountContent = jest.fn();

  function ProgressReadout() {
    const progress = useDrawerProgress();
    const [value, setValue] = useState(() => progress.get());

    useEffect(() => {
      mountContent();
    }, []);
    useEffect(() => {
      progress.addListener(1, setValue);
      return () => progress.removeListener(1);
    }, [progress]);

    return <output>Drawer progress {value}</output>;
  }

  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => (
          <Drawer
            drawerContent={() => <ProgressReadout />}
            screenOptions={{
              drawerType: 'front',
              overlayAccessibilityLabel: 'Dismiss progress menu',
            }}>
            <Drawer.Screen name="index" />
          </Drawer>
        ),
        index: () => <div>Home screen</div>,
      })}
    />
  );

  expect(screen.getByText('Drawer progress 0')).toBeVisible();
  await act(() => fireEvent.click(screen.getByRole('button', { name: 'Show navigation menu' })));
  expect(screen.getByText('Drawer progress 1')).toBeVisible();
  await act(() => fireEvent.click(screen.getByRole('button', { name: 'Dismiss progress menu' })));
  expect(screen.getByText('Drawer progress 0')).toBeVisible();
  expect(mountContent).toHaveBeenCalledTimes(1);
});

it('marks only a focused drawer item as the current page on web', () => {
  const { rerender } = render(
    <ThemeProvider value={DefaultTheme}>
      <DrawerItem label="Home" href="/home" focused onPress={() => {}} testID="home-item" />
    </ThemeProvider>
  );

  expect(screen.getByTestId('home-item')).toHaveAttribute('aria-current', 'page');
  expect(screen.getByTestId('home-item')).not.toHaveAttribute('aria-selected');

  rerender(
    <ThemeProvider value={DefaultTheme}>
      <DrawerItem label="Home" href="/home" focused={false} onPress={() => {}} testID="home-item" />
    </ThemeProvider>
  );

  expect(screen.getByTestId('home-item')).not.toHaveAttribute('aria-current');
  expect(screen.getByTestId('home-item')).not.toHaveAttribute('aria-selected');
});

it('renders a drawer item without an href as an actionable button', () => {
  function AccountAction() {
    const [label, setLabel] = useState('Mark account');
    return <DrawerItem label={label} onPress={() => setLabel('Account marked')} />;
  }

  render(
    <ThemeProvider value={DefaultTheme}>
      <AccountAction />
    </ThemeProvider>
  );

  const item = screen.getByRole('button', { name: 'Mark account' });
  expect(item).not.toHaveAttribute('href');
  fireEvent.click(item);
  expect(screen.getByRole('button', { name: 'Account marked' })).toBeVisible();
});

it('dismisses the open drawer on Escape and keeps it open for other keys', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => (
          <Drawer screenOptions={{ overlayAccessibilityLabel: 'Dismiss account menu' }}>
            <Drawer.Screen name="index" />
          </Drawer>
        ),
        index: () => <div>Home screen</div>,
      })}
    />
  );

  await act(() => fireEvent.click(screen.getByRole('button', { name: 'Show navigation menu' })));
  await act(() => fireEvent.keyUp(document.body, { key: 'Enter' }));
  expect(screen.getByRole('button', { name: 'Dismiss account menu' })).toBeVisible();

  await act(() => fireEvent.keyUp(document.body, { key: 'Escape' }));
  expect(screen.queryByRole('button', { name: 'Dismiss account menu' })).toBeNull();
  expect(screen.getByText('Home screen')).toBeVisible();
  expect(window.location.pathname).toBe('/');
});

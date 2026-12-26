/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, within } from '@testing-library/react';

import { ExpoRoot } from '../../ExpoRoot';
import { useLocalSearchParams } from '../../hooks';
import { Link } from '../../link/Link';
import { getMockContext } from '../../testing-library/mock-config';
import { Tabs } from '../Tabs';

const resizeObserver = global.ResizeObserver;

beforeEach(() => {
  jest.replaceProperty(process, 'env', { ...process.env, EXPO_ROUTER_IMPORT_MODE: 'sync' });
  window.history.replaceState(null, '', '/');
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(() => {
  global.ResizeObserver = resizeObserver;
  jest.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

it('renders and follows default and overridden tab anchors', async () => {
  const context = getMockContext({
    _layout: () => (
      <Tabs screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="index" options={{ tabBarLabel: 'Home' }} />
        <Tabs.Screen
          name="nested/second"
          options={{ tabBarLabel: 'Second', tabBarAccessibilityLabel: 'Second' }}
        />
        <Tabs.Screen
          name="users/[id]"
          options={{
            tabBarLabel: 'Users',
            tabBarAccessibilityLabel: 'Users',
            href: { pathname: '/users/[id]', params: { id: '1234', mode: 'read' } },
          }}
        />
      </Tabs>
    ),
    index: () => <div>Home screen</div>,
    'nested/second': () => <div>Nested second screen</div>,
    'users/[id]': function User() {
      const { id, mode } = useLocalSearchParams();
      return (
        <div>
          <div>User {id}</div>
          <div>Mode {mode}</div>
        </div>
      );
    },
  });
  render(<ExpoRoot context={context} location="/" />);

  const tabList = within(screen.getByRole('tablist'));
  const second = tabList.getByRole('tab', { name: 'Second' });
  const users = tabList.getByRole('tab', { name: 'Users' });

  expect(second.tagName).toBe('A');
  expect(second).toHaveAttribute('href', '/nested/second');
  expect(users.tagName).toBe('A');
  expect(users).toHaveAttribute('href', '/users/1234?mode=read');

  await act(() => fireEvent.click(users));
  expect(screen.getByText('User 1234')).toBeVisible();
  expect(screen.getByText('Mode read')).toBeVisible();

  await act(() => fireEvent.click(second));
  expect(screen.getByText('Nested second screen')).toBeVisible();
});

it('opens a tab with href null without adding an anchor to the tab bar', async () => {
  const context = getMockContext({
    _layout: () => (
      <Tabs screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="index" options={{ tabBarAccessibilityLabel: 'Home' }} />
        <Tabs.Screen name="hidden" options={{ href: null, tabBarAccessibilityLabel: 'Hidden' }} />
      </Tabs>
    ),
    index: () => <Link href="/hidden">Open hidden screen</Link>,
    hidden: () => <div>Hidden screen</div>,
  });
  render(<ExpoRoot context={context} location="/" />);

  await act(() => fireEvent.click(screen.getByText('Open hidden screen')));

  expect(screen.getByText('Hidden screen')).toBeVisible();
  expect(window.location.pathname).toBe('/hidden');
  const tabList = within(screen.getByRole('tablist'));
  expect(tabList.getByRole('tab', { name: 'Home' })).toBeVisible();
  expect(tabList.queryByRole('tab', { name: 'Hidden' })).toBeNull();
});

it('passes the resolved href to custom tab buttons', () => {
  const context = getMockContext({
    _layout: () => (
      <Tabs
        screenOptions={{
          tabBarButton: ({ href, children, 'aria-label': label }) => (
            <a href={href} aria-label={label}>
              {children}
            </a>
          ),
        }}>
        <Tabs.Screen
          name="index"
          options={{ tabBarLabel: 'Home', tabBarAccessibilityLabel: 'Home' }}
        />
        <Tabs.Screen
          name="nested/second"
          options={{ tabBarLabel: 'Second', tabBarAccessibilityLabel: 'Second' }}
        />
      </Tabs>
    ),
    index: () => null,
    'nested/second': () => null,
  });
  render(<ExpoRoot context={context} location="/" />);

  const tabList = within(screen.getByRole('tablist'));
  expect(tabList.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
  expect(tabList.getByRole('link', { name: 'Second' })).toHaveAttribute('href', '/nested/second');
});

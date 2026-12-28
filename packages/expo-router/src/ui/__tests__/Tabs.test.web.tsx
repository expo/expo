/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';

import { ExpoRoot } from '../../ExpoRoot';
import { useSegments } from '../../hooks';
import { getMockContext } from '../../testing-library/mock-config';
import { TabList, TabSlot, TabTrigger, Tabs } from '../index';

beforeEach(() => {
  jest.replaceProperty(process, 'env', { ...process.env, EXPO_ROUTER_IMPORT_MODE: 'sync' });
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  jest.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

it('renders a group-free anchor href and opens the specified route group on a plain click', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => (
          <Tabs>
            <TabList>
              <TabTrigger name="home" href="/" accessibilityLabel="Home" />
              <TabTrigger name="profile" href="/(zeta)/profile" accessibilityLabel="Profile" />
            </TabList>
            <TabSlot />
          </Tabs>
        ),
        index: () => <div>Home screen</div>,
        '(alpha,zeta)/profile': function Profile() {
          const [group] = useSegments();
          return <div>Profile group {group}</div>;
        },
      })}
      location="/"
    />
  );

  const profile = screen.getByRole('link', { name: 'Profile' });
  expect(profile.tagName).toBe('A');
  expect(profile).toHaveAttribute('href', '/profile');

  const modifiedClick = new MouseEvent('click', {
    bubbles: true,
    cancelable: true,
    button: 0,
    metaKey: true,
  });
  await act(() => fireEvent(profile, modifiedClick));
  expect(modifiedClick.defaultPrevented).toBe(false);
  expect(screen.getByText('Home screen')).toBeVisible();

  const plainClick = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
  await act(() => fireEvent(profile, plainClick));
  expect(plainClick.defaultPrevented).toBe(true);
  expect(screen.getByText('Profile group (zeta)')).toBeVisible();

  await act(() => fireEvent.click(screen.getByRole('link', { name: 'Home' })));
  expect(screen.getByText('Home screen')).toBeVisible();
});

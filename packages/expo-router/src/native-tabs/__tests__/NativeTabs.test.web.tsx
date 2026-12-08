/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';

import { ExpoRoot } from '../../ExpoRoot';
import { getMockContext } from '../../testing-library/mock-config';
import { NativeTabs } from '../index';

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
  jest.useRealTimers();
  window.history.replaceState(null, '', '/');
});

it.skip('hides the web badge text while keeping the Messages tab selectable', async () => {
  const user = userEvent.setup();
  const context = getMockContext({
    _layout: function Layout() {
      const [hidden, setHidden] = useState(false);
      return (
        <>
          <button onClick={() => setHidden(!hidden)}>Toggle badge</button>
          <NativeTabs>
            <NativeTabs.Trigger name="index">
              <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
            </NativeTabs.Trigger>
            <NativeTabs.Trigger name="messages">
              <NativeTabs.Trigger.Label>Messages</NativeTabs.Trigger.Label>
              <NativeTabs.Trigger.Badge hidden={hidden}>9+</NativeTabs.Trigger.Badge>
            </NativeTabs.Trigger>
          </NativeTabs>
        </>
      );
    },
    index: () => <div>Home content</div>,
    messages: () => <div>Messages content</div>,
  });
  render(<ExpoRoot context={context} location="/" />);

  expect(screen.getByRole('tab', { name: 'Messages 9+' })).toBeVisible();

  await user.click(screen.getByRole('button', { name: 'Toggle badge' }));

  for (const badge of screen.queryAllByText('9+')) {
    expect(badge).not.toBeVisible();
  }
  const messagesTab = screen.getByRole('tab', { name: 'Messages' });
  await user.click(messagesTab);
  expect(messagesTab).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByText('Messages content')).toBeVisible();

  await user.click(screen.getByRole('button', { name: 'Toggle badge' }));
  expect(screen.getByRole('tab', { name: 'Messages 9+' })).toHaveAttribute('aria-selected', 'true');
});

it.skip('hides the web tab list while preserving the active scene and restores tab selection', async () => {
  const user = userEvent.setup();
  const context = getMockContext({
    _layout: function Layout() {
      const [hidden, setHidden] = useState(false);
      return (
        <>
          <button onClick={() => setHidden(!hidden)}>Toggle tab bar</button>
          <NativeTabs hidden={hidden}>
            <NativeTabs.Trigger name="index">
              <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
            </NativeTabs.Trigger>
            <NativeTabs.Trigger name="settings">
              <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
            </NativeTabs.Trigger>
          </NativeTabs>
        </>
      );
    },
    index: function Home() {
      const [marker, setMarker] = useState('Draft');
      return (
        <>
          <div>{marker}</div>
          <button onClick={() => setMarker('Edited Home')}>Edit Home</button>
        </>
      );
    },
    settings: () => <div>Settings content</div>,
  });
  render(<ExpoRoot context={context} location="/" />);

  expect(screen.getByRole('tablist')).toBeVisible();
  expect(screen.getByRole('tab', { name: 'Home' })).toHaveAttribute('aria-selected', 'true');
  await user.click(screen.getByRole('button', { name: 'Edit Home' }));

  await user.click(screen.getByRole('button', { name: 'Toggle tab bar' }));
  const editedHome = screen.getByText('Edited Home');
  expect(editedHome).toBeVisible();
  expect(editedHome.closest('[role="tabpanel"]')).toHaveAttribute('data-state', 'active');
  for (const tabList of screen.queryAllByRole('tablist', { hidden: true })) {
    expect(tabList).not.toBeVisible();
  }
  expect(screen.queryByRole('tablist')).toBeNull();

  await user.click(screen.getByRole('button', { name: 'Toggle tab bar' }));
  expect(screen.getByRole('tablist')).toBeVisible();
  expect(screen.getByRole('tab', { name: 'Home' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByText('Edited Home')).toBeVisible();

  const settingsTab = screen.getByRole('tab', { name: 'Settings' });
  await user.click(settingsTab);
  expect(settingsTab).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByText('Settings content')).toBeVisible();
});

/** @jest-environment jsdom */

import { act } from '@testing-library/react-native';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { Text } from 'react-native';

import { ExpoRoot } from '../ExpoRoot';
import { getMockContext } from '../testing-library';
import { Navigator, Slot } from '../views/Navigator';
import { Protected } from '../views/Protected';

it('renders the fallback content on the server at a blocked URL', () => {
  process.env.EXPO_ROUTER_IMPORT_MODE = 'sync';

  const html = renderToString(
    <ExpoRoot
      context={getMockContext({
        _layout: () => (
          <Navigator>
            <Navigator.Screen name="index" />
            <Protected guard={false}>
              <Navigator.Screen name="account" />
            </Protected>
            <Slot />
          </Navigator>
        ),
        index: () => <Text testID="home">home</Text>,
        account: () => <Text testID="account">account</Text>,
      })}
      location="/account"
    />
  );

  expect(html).toContain('data-testid="home"');
  expect(html).not.toContain('data-testid="account"');
});

it('hydrates the server HTML of a blocked URL without a mismatch', async () => {
  process.env.EXPO_ROUTER_IMPORT_MODE = 'sync';
  const routes = {
    _layout: () => (
      <Navigator>
        <Navigator.Screen name="index" />
        <Protected guard={false}>
          <Navigator.Screen name="account" />
        </Protected>
        <Slot />
      </Navigator>
    ),
    index: () => <Text testID="home">home</Text>,
    account: () => <Text testID="account">account</Text>,
  };
  const container = document.createElement('div');
  document.body.appendChild(container);
  container.innerHTML = renderToString(
    <ExpoRoot context={getMockContext(routes)} location="/account" />
  );
  const onRecoverableError = jest.fn();

  const root = await act(async () =>
    hydrateRoot(container, <ExpoRoot context={getMockContext(routes)} location="/account" />, {
      onRecoverableError,
    })
  );

  try {
    expect(container.querySelectorAll('[data-testid="home"]').length).toBe(1);
    expect(container.querySelectorAll('[data-testid="account"]').length).toBe(0);
    expect(onRecoverableError).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

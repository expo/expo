import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { coldOpenLink } from './utils';

test(
  'Toolbar header button delivers presses and follows its disabled state',
  { platforms: ['ios', 'android'] },
  async ({ app, device, platform, screen }) => {
    await coldOpenLink({ app, device, platform }, 'router-tester://toolbar/header-button');

    const send = screen.getByLabel('Send');
    await expect(screen.getByTestId('e2e-header-button-sent')).toHaveText('Sent: 0');
    await send.tap();

    await expect(screen.getByTestId('e2e-header-button-sent')).toHaveText('Sent: 1');
    await screen.getByTestId('e2e-toggle-header-button').tap();

    await expect(send).toBeDisabled();
    await screen.getByTestId('e2e-toggle-header-button').tap();

    await expect(send).toBeEnabled();
    await send.tap();

    await expect(screen.getByTestId('e2e-header-button-sent')).toHaveText('Sent: 2');
    await screen.getByTestId('e2e-back-to-toolbar').tap();

    await expect(screen.getByTestId('e2e-toolbar-pathname')).toHaveText('Pathname: /toolbar');
  }
);

test(
  'Toolbar header menu delivers a submenu action',
  { platforms: ['ios', 'android'] },
  async ({ app, device, platform, screen }) => {
    await coldOpenLink({ app, device, platform }, 'router-tester://toolbar/header-menu');

    await expect(screen.getByTestId('e2e-header-menu-sort-order')).toHaveText('Sort order: None');
    await screen.getByLabel('More actions').tap();

    await screen.getByText('Sort by').tap();

    await screen.getByText('Sort by date').tap();

    await expect(screen.getByTestId('e2e-header-menu-sort-order')).toHaveText('Sort order: Date');
  }
);

test(
  'Toolbar bottom button follows its hidden state and leaves with its screen',
  { platforms: ['ios', 'android'] },
  async ({ app, device, platform, screen }) => {
    await coldOpenLink({ app, device, platform }, 'router-tester://toolbar/bottom');

    const record = screen.getByLabel('Record');
    await expect(screen.getByTestId('e2e-bottom-toolbar-recorded')).toHaveText('Recorded: 0');
    await record.tap();

    await expect(screen.getByTestId('e2e-bottom-toolbar-recorded')).toHaveText('Recorded: 1');
    await screen.getByTestId('e2e-toggle-bottom-button').tap();

    await expect(record).toHaveCount(0);
    await screen.getByTestId('e2e-toggle-bottom-button').tap();

    await record.tap();

    await expect(screen.getByTestId('e2e-bottom-toolbar-recorded')).toHaveText('Recorded: 2');
    await screen.getByTestId('e2e-back-to-toolbar').tap();

    await expect(screen.getByTestId('e2e-go-home')).toBeVisible();
    await expect(record).toHaveCount(0);
  }
);

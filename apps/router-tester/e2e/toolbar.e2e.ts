import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { coldOpenLink } from './utils';

test(
  'Toolbar header button delivers presses and follows its disabled state',
  { platforms: ['ios', 'android'] },
  async ({ app, device, platform, screen }) => {
    await coldOpenLink({ app, device, platform }, 'router-tester://toolbar/header-button');

    // Android puts the label on the icon inside the Compose button, and the disabled state on the button.
    const send =
      platform === 'android'
        ? screen.getByRole('button').filter({ has: screen.getByLabel('Send') })
        : screen.getByLabel('Send');
    await expect(screen.getByTestId('e2e-header-button-sent')).toHaveText('Sent: 0');
    await send.tap();

    await expect(screen.getByTestId('e2e-header-button-sent')).toHaveText('Sent: 1');
    await screen.getByTestId('e2e-toggle-header-button').tap();

    await expect(send).toBeDisabled();
    await screen.getByTestId('e2e-toggle-header-button').tap();

    await expect(send).toBeEnabled();
    await send.tap();

    await expect(screen.getByTestId('e2e-header-button-sent')).toHaveText('Sent: 2');
    // `headerBackVisible` keeps the back button next to the left toolbar item.
    await screen
      .getByRole('button', platform === 'android' ? 'Navigate up' : /^(Toolbar|Back)$/)
      .tap();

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

    // iOS also exposes the submenu title as a non-button node.
    await (
      platform === 'android' ? screen.getByText('Sort by') : screen.getByRole('button', 'Sort by')
    ).tap();

    await screen.getByText('Sort by date').tap();

    await expect(screen.getByTestId('e2e-header-menu-sort-order')).toHaveText('Sort order: Date');
  }
);

test(
  'Toolbar bottom items follow their hidden and disabled states and leave with their screen',
  { platforms: ['ios', 'android'] },
  async ({ app, device, platform, screen }) => {
    if (platform === 'ios') {
      const { client, selection } = device.unstable_raw;
      const { device: info } = await client.devices.capabilities(selection);
      // An unknown version runs the test, so a missing toolbar cannot pass as a skip.
      test.skip(Number(info.osVersion?.split('.')[0]) < 18, 'The bottom toolbar needs iOS 18.');
    }
    await coldOpenLink({ app, device, platform }, 'router-tester://toolbar/bottom');

    // Android puts the label on the icon inside the Compose button, and the disabled state on the button.
    const options =
      platform === 'android'
        ? screen.getByRole('button').filter({ has: screen.getByLabel('Recording options') })
        : screen.getByLabel('Recording options');
    await expect(options).toBeDisabled();
    await expect(screen.getByLabel('Share recording')).toBeVisible();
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

test(
  'Toolbar bottom submenu exposes its accessibility label and delivers its action',
  { platforms: ['android'] },
  async ({ app, device, platform, screen }) => {
    await coldOpenLink({ app, device, platform }, 'router-tester://toolbar/bottom-menu');

    const action = screen.getByTestId('e2e-bottom-menu-action');
    await expect(action).toHaveText('Message action: None');
    await screen.getByLabel('Message options').tap();

    await expect(screen.getByText('Share actions')).toBeVisible();
    await screen.getByLabel('More message actions').tap();
    await screen.getByText('Copy message').tap();

    await expect(action).toHaveText('Message action: Copied');
  }
);

test(
  'Toolbar bottom submenus follow their disabled state',
  { platforms: ['ios'] },
  async ({ app, device, platform, screen }) => {
    const { client, selection } = device.unstable_raw;
    const { device: info } = await client.devices.capabilities(selection);
    // An unknown version runs the test, so a missing toolbar cannot pass as a skip.
    test.skip(Number(info.osVersion?.split('.')[0]) < 18, 'The bottom toolbar needs iOS 18.');
    await coldOpenLink({ app, device, platform }, 'router-tester://toolbar/bottom-menu');

    const action = screen.getByTestId('e2e-bottom-menu-action');
    const locked = screen.getByRole('button', 'Locked actions');
    const deleteMessage = screen.getByRole('button', 'Delete message');
    await expect(action).toHaveText('Message action: None');
    await screen.getByRole('button', 'Message options').tap();

    await expect(locked).toBeDisabled();
    await expect(deleteMessage).toBeDisabled();
    await screen.getByRole('button', 'Mark as unread').tap();

    await expect(action).toHaveText('Message action: Marked unread');
    await screen.getByTestId('e2e-toggle-bottom-menu-lock').tap();
    await screen.getByRole('button', 'Message options').tap();

    await expect(locked).toBeEnabled();
    await expect(deleteMessage).toBeEnabled();
    await locked.tap();
    await screen.getByRole('button', 'Move message').tap();

    await expect(action).toHaveText('Message action: Moved');
  }
);

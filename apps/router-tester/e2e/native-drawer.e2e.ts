import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { coldOpenLink } from './utils';

test(
  'Native Drawer deep link, item selection, and Back',
  { platforms: ['android'] },
  async ({ app, device, platform, screen }) => {
    await coldOpenLink({ app, device, platform }, 'router-tester://native-drawer/inbox');

    await expect(screen.getByTestId('e2e-native-drawer-title')).toHaveText('Inbox');
    // With the drawer closed, Back goes to the first route.
    await device.back();

    await expect(screen.getByTestId('e2e-native-drawer-pathname')).toHaveText(
      'Current Path: /native-drawer'
    );
    await screen.getByTestId('e2e-native-drawer-open').tap();
    // The scrim shows when the drawer is open.
    await expect(screen.getByLabel('Close navigation menu')).toBeVisible();
    await screen.getByText('Settings').tap();

    await expect(screen.getByTestId('e2e-native-drawer-pathname')).toHaveText(
      'Current Path: /native-drawer/settings'
    );
    await screen.getByTestId('e2e-native-drawer-open').tap();
    await expect(screen.getByLabel('Close navigation menu')).toBeVisible();
    // With the drawer open, Back closes it and keeps the route.
    await device.back();

    await expect(screen.getByTestId('e2e-native-drawer-pathname')).toHaveText(
      'Current Path: /native-drawer/settings'
    );
    await expect(screen.getByLabel('Close navigation menu')).not.toBeVisible();

    await screen.getByTestId('e2e-go-home').tap();

    await expect(screen.getByTestId('e2e-router-tester-home')).toHaveText('Current Path: /');
  }
);

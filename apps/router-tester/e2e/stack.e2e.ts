import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

test(
  'Stack deep link can go back to its anchor and return home',
  { platforms: ['ios', 'android'] },
  async ({ app, device, platform, screen }) => {
    await app.open();
    await device.closeApp();
    await device.openLink('router-tester://can-go-back/details');

    if (platform === 'ios') {
      // A fresh iOS simulator can ask to open the app before delivering the URL.
      const { client, selection } = device.unstable_raw;
      const alert = await client.command.alert({ ...selection, action: 'get' });
      if (
        alert.launchConfirmationPrompt === true &&
        typeof alert.message === 'string' &&
        alert.message.includes('Router Tester')
      ) {
        await device.alert('accept');
      }
    }

    const back = screen.getByTestId('e2e-details-go-back');
    await expect(back).toBeVisible();
    await expect(screen.getByTestId('e2e-use-can-go-back')).toHaveText('useCanGoBack: true');
    await back.tap();

    await expect(screen.getByTestId('e2e-push-details')).toBeVisible();
    await expect(screen.getByTestId('e2e-use-can-go-back')).toHaveText('useCanGoBack: false');
    await screen.getByTestId('e2e-go-home').tap();

    await expect(screen.getByTestId('e2e-router-tester-home')).toHaveText('Current Path: /');
  }
);

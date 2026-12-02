import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

test(
  'Stack deep link can go back to its anchor and return home',
  { platforms: ['ios', 'android'] },
  async ({ app, device, screen }) => {
    await app.open();
    await device.closeApp();
    await device.openLink('router-tester://can-go-back/details');

    const back = screen.getByTestId('e2e-go-back');
    await expect(back).toBeVisible();
    await expect(screen.getByTestId('e2e-use-can-go-back')).toHaveText('useCanGoBack: true');
    await back.tap();

    await expect(screen.getByTestId('e2e-push-details')).toBeVisible();
    await screen.getByTestId('e2e-go-home').tap();

    await expect(screen.getByTestId('e2e-router-tester-home')).toHaveText('Current Path: /');
  }
);

import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { coldOpenLink } from './utils';

test(
  'Stack deep link goes back to its anchor with native back',
  { platforms: ['ios', 'android'] },
  async ({ app, device, platform, screen }) => {
    await coldOpenLink({ app, device, platform }, 'router-tester://e2e/stack/details');

    await expect(screen.getByText('Details', { visible: true })).toBeVisible();
    await expect(screen.getByRole('button', 'Share details')).toBeDisabled();
    await expect(screen.getByTestId('e2e-use-can-go-back')).toHaveText('useCanGoBack: true');
    if (platform === 'ios') {
      // `device.back()` falls back to an edge swipe on iOS, so it passes without a header back button.
      await screen.getByRole('button', /^(Stack|Back)$/).tap();
    } else {
      await device.back();
    }

    await expect(screen.getByTestId('e2e-push-details')).toBeVisible();
    await expect(screen.getByTestId('e2e-use-can-go-back')).toHaveText('useCanGoBack: false');
    await screen.getByTestId('e2e-go-home').tap();

    await expect(screen.getByTestId('e2e-router-tester-home')).toHaveText('Current Path: /');
  }
);

test(
  'Stack modal deep link closes with a pull-down gesture',
  { platforms: ['ios'] },
  async ({ app, device, platform, screen }) => {
    await coldOpenLink({ app, device, platform }, 'router-tester://e2e/stack/modal');

    const modal = screen.getByTestId('e2e-stack-modal');
    await expect(modal).toBeVisible();
    await screen.swipe({ from: { x: '50%', y: '25%' }, to: { x: '50%', y: '95%' } });

    await expect(modal).toBeHidden();
    await expect(screen.getByTestId('e2e-push-details')).toBeVisible();
    await expect(screen.getByTestId('e2e-use-can-go-back')).toHaveText('useCanGoBack: false');
  }
);

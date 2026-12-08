import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { coldOpenLink } from './utils';

test(
  'List Detail deep link shows the detail, and Back returns to the list',
  { platforms: ['android'] },
  async ({ app, device, platform, screen }) => {
    await coldOpenLink({ app, device, platform }, 'router-tester://list-detail/2');

    await expect(screen.getByTestId('e2e-list-detail-detail')).toHaveText('Item 2');
    await device.back();

    await expect(screen.getByTestId('e2e-list-detail-pathname')).toHaveText(
      'Current Path: /list-detail'
    );
    await screen.getByTestId('e2e-list-detail-item-1').tap();

    await expect(screen.getByTestId('e2e-list-detail-detail')).toHaveText('Item 1');
    await device.back();

    await expect(screen.getByTestId('e2e-list-detail-pathname')).toHaveText(
      'Current Path: /list-detail'
    );

    await screen.getByTestId('e2e-go-home').tap();

    await expect(screen.getByTestId('e2e-router-tester-home')).toHaveText('Current Path: /');
  }
);

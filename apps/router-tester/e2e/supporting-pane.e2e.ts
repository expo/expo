import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { coldOpenLink } from './utils';

test(
  'Supporting Pane deep link shows the supporting route, and Back returns to the main route',
  { platforms: ['android'] },
  async ({ app, device, platform, screen }) => {
    await coldOpenLink({ app, device, platform }, 'router-tester://supporting-pane/info');

    await expect(screen.getByTestId('e2e-supporting-pane-supporting')).toHaveText(
      'Supporting: info'
    );
    await device.back();

    await expect(screen.getByTestId('e2e-supporting-pane-pathname')).toHaveText(
      'Current Path: /supporting-pane'
    );
    await screen.getByTestId('e2e-supporting-pane-open-comments').tap();

    await expect(screen.getByTestId('e2e-supporting-pane-supporting')).toHaveText(
      'Supporting: comments'
    );
    await device.back();

    await expect(screen.getByTestId('e2e-supporting-pane-pathname')).toHaveText(
      'Current Path: /supporting-pane'
    );

    await screen.getByTestId('e2e-go-home').tap();

    await expect(screen.getByTestId('e2e-router-tester-home')).toHaveText('Current Path: /');
  }
);

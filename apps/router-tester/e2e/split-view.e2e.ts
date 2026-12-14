import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { coldOpenLink } from './utils';

test(
  'Split View shows the react-native-screens 5 requirement',
  { platforms: ['ios'] },
  async ({ app, device, platform, screen }) => {
    await coldOpenLink({ app, device, platform }, 'router-tester://split-view');

    const message = screen.getByTestId('e2e-error-message');
    await expect(message).toBeVisible();
    await expect(message).toHaveText(
      'SplitView requires react-native-screens 5. The installed version is older and does not have the Split and Stack integration. Install react-native-screens 5.0.0-beta.2 or newer.'
    );
    await screen.getByTestId('e2e-go-home').tap();

    await expect(screen.getByTestId('e2e-router-tester-home')).toHaveText('Current Path: /');
  }
);

test(
  'Split View renders the content route in a Slot',
  { platforms: ['android'] },
  async ({ app, device, platform, screen }) => {
    await coldOpenLink({ app, device, platform }, 'router-tester://split-view');

    await expect(screen.getByTestId('e2e-split-view-content')).toBeVisible();
    await screen.getByTestId('e2e-go-home').tap();

    await expect(screen.getByTestId('e2e-router-tester-home')).toHaveText('Current Path: /');
  }
);

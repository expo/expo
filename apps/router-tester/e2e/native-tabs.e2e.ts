import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { coldOpenLink } from './utils';

test(
  'Native Tabs keep a pushed screen when you switch tabs',
  { platforms: ['ios', 'android'] },
  async ({ app, device, platform, screen }) => {
    await coldOpenLink({ app, device, platform }, 'router-tester://e2e/native-tabs/navigation');

    await expect(screen.getByTestId('e2e-home-tab-pathname')).toHaveText(
      'Pathname: /e2e/native-tabs/navigation'
    );
    await screen.getByTestId('e2e-tab-library').tap();

    await expect(screen.getByTestId('e2e-tab-library')).toBeSelected();
    await expect(screen.getByTestId('e2e-library-pathname')).toHaveText(
      'Pathname: /e2e/native-tabs/navigation/library'
    );
    await screen.getByTestId('e2e-push-library-details').tap();

    await expect(screen.getByTestId('e2e-library-details-pathname')).toHaveText(
      'Pathname: /e2e/native-tabs/navigation/library/details'
    );
    await screen.getByTestId('e2e-tab-home').tap();

    await expect(screen.getByTestId('e2e-tab-home')).toBeSelected();
    await expect(screen.getByTestId('e2e-home-tab-pathname')).toHaveText(
      'Pathname: /e2e/native-tabs/navigation'
    );
    await screen.getByTestId('e2e-tab-library').tap();

    await expect(screen.getByTestId('e2e-tab-library')).toBeSelected();
    await expect(screen.getByTestId('e2e-library-details-pathname')).toHaveText(
      'Pathname: /e2e/native-tabs/navigation/library/details'
    );
  }
);

test(
  'Native Tabs deep link selects the tab and goes back to the tab root',
  { platforms: ['ios', 'android'] },
  async ({ app, device, platform, screen }) => {
    await coldOpenLink(
      { app, device, platform },
      'router-tester://e2e/native-tabs/navigation/library/details'
    );

    await expect(screen.getByTestId('e2e-tab-library')).toBeSelected();
    await expect(screen.getByTestId('e2e-library-details-pathname')).toHaveText(
      'Pathname: /e2e/native-tabs/navigation/library/details'
    );
    if (platform === 'ios') {
      // `device.back()` falls back to an edge swipe on iOS, so it passes without a header back button.
      await screen.getByRole('button', /^(Library root|Back)$/).tap();
    } else {
      await device.back();
    }

    await expect(screen.getByTestId('e2e-library-pathname')).toHaveText(
      'Pathname: /e2e/native-tabs/navigation/library'
    );
    await screen.getByTestId('e2e-back-to-native-tabs').tap();

    await expect(screen.getByTestId('e2e-native-tabs-pathname')).toHaveText(
      'Pathname: /e2e/native-tabs'
    );
    await screen.getByTestId('e2e-go-home').tap();

    await expect(screen.getByTestId('e2e-router-tester-home')).toHaveText('Current Path: /');
  }
);

test(
  'Native Tabs pop to the tab root when you tap the selected tab',
  { platforms: ['ios', 'android'] },
  async ({ app, device, platform, screen }) => {
    await coldOpenLink(
      { app, device, platform },
      'router-tester://e2e/native-tabs/navigation/library/details'
    );

    await expect(screen.getByTestId('e2e-library-details-pathname')).toHaveText(
      'Pathname: /e2e/native-tabs/navigation/library/details'
    );
    await screen.getByTestId('e2e-tab-library').tap();

    await expect(screen.getByTestId('e2e-library-details-pathname')).toHaveCount(0);
    await expect(screen.getByTestId('e2e-library-pathname')).toHaveText(
      'Pathname: /e2e/native-tabs/navigation/library'
    );
  }
);

test(
  'Native Tabs bar leaves out a hidden tab and names a tab by its hidden label',
  { platforms: ['ios', 'android'] },
  async ({ app, device, platform, screen }) => {
    await coldOpenLink({ app, device, platform }, 'router-tester://e2e/native-tabs/bar-options');

    await expect(screen.getByTestId('e2e-tab-image-icon')).toHaveAccessibleName(
      // Android adds the localized badge text after the name.
      platform === 'android' ? /^Expo logo, / : 'Expo logo'
    );
    await expect(screen.getByTestId('e2e-tab-hidden')).toHaveCount(0);
  }
);

// TODO(ENG-29715): Run on iOS too. On iOS 26.5 with react-native-screens 4.30.1, the tab shows
// the new label, but its accessibility label keeps the old one.
test(
  'Native Tabs bar shows a tab label changed at runtime',
  { platforms: ['android'] },
  async ({ app, device, platform, screen }) => {
    await coldOpenLink({ app, device, platform }, 'router-tester://e2e/native-tabs/bar-options');

    await expect(screen.getByTestId('e2e-tab-options')).toHaveAccessibleName('Options');
    await screen.getByTestId('e2e-rename-tab').tap();

    await expect(screen.getByTestId('e2e-tab-options')).toHaveAccessibleName('Renamed');
  }
);

test(
  'Native Tabs bar shows the bottom accessory',
  { platforms: ['ios'] },
  async ({ app, device, platform, screen }) => {
    const { client, selection } = device.unstable_raw;
    const { device: info } = await client.devices.capabilities(selection);
    // An unknown version runs the test, so a missing accessory cannot pass as a skip.
    test.skip(Number(info.osVersion?.split('.')[0]) < 26, 'The bottom accessory needs iOS 26.');
    await coldOpenLink({ app, device, platform }, 'router-tester://e2e/native-tabs/bar-options');

    await expect(screen.getByText('Bad Habits')).toBeVisible();
    // The mini player shows this button only in the regular accessory placement.
    await expect(screen.getByTestId('forward-button')).toBeVisible();
  }
);

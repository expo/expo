import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

type Fixtures = Parameters<Parameters<typeof test>[2]>[0];

async function coldOpenLink(
  { app, device, platform }: Pick<Fixtures, 'app' | 'device' | 'platform'>,
  url: string
) {
  await app.open();
  await device.closeApp();
  await device.openLink(url);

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
}

test(
  'Stack deep link goes back to its anchor with native back',
  { platforms: ['ios', 'android'] },
  async ({ app, device, platform, screen }) => {
    await coldOpenLink({ app, device, platform }, 'router-tester://stack/details');

    await expect(screen.getByText('Details', { visible: true })).toBeVisible();
    await expect(screen.getByTestId('e2e-use-can-go-back')).toHaveText('useCanGoBack: true');
    // iOS taps the header back button. Android sends the system Back.
    await device.back();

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
    await coldOpenLink({ app, device, platform }, 'router-tester://stack/modal');

    const modal = screen.getByTestId('e2e-stack-modal');
    await expect(modal).toBeVisible();
    await screen.swipe({ from: { x: '50%', y: '25%' }, to: { x: '50%', y: '95%' } });

    await expect(modal).toBeHidden();
    await expect(screen.getByTestId('e2e-push-details')).toBeVisible();
    await expect(screen.getByTestId('e2e-use-can-go-back')).toHaveText('useCanGoBack: false');
  }
);

test(
  'Experimental Stack shows the react-native-screens 5 requirement and Stack still works',
  { platforms: ['ios', 'android'] },
  async ({ app, device, platform, screen }) => {
    await coldOpenLink({ app, device, platform }, 'router-tester://stack-experimental');

    await expect(screen.getByTestId('e2e-error-message')).toHaveText(
      'ExperimentalStack requires react-native-screens 5. The installed version is older and does not have the native stack that ExperimentalStack uses. Install react-native-screens 5.0.0-beta.2 or newer and rebuild the native app, or use Stack.'
    );
    await screen.getByTestId('e2e-go-home').tap();

    await expect(screen.getByTestId('e2e-router-tester-home')).toHaveText('Current Path: /');
    await screen.getByText('Stack').tap();
    await screen.getByTestId('e2e-push-details').tap();

    await expect(screen.getByText('Details', { visible: true })).toBeVisible();
    // iOS keeps the Stack index in the tree under the pushed screen.
    await expect(screen.getByTestId('e2e-use-can-go-back', { visible: true })).toHaveText(
      'useCanGoBack: true'
    );
  }
);

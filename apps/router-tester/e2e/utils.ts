import type { test } from '@e2e-dev/mobile';

type Fixtures = Parameters<Parameters<typeof test>[2]>[0];

export async function coldOpenLink(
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

// Returns `NaN` for an unknown version, so a `< n` skip check still runs the test.
export async function getIosMajorVersion(device: Fixtures['device']) {
  const { client, selection } = device.unstable_raw;
  const { device: info } = await client.devices.capabilities(selection);
  return Number(info.osVersion?.split('.')[0]);
}

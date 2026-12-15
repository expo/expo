import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { coldOpenLink } from './utils';

type Screen = Parameters<Parameters<typeof test>[2]>[0]['screen'];

// The UIKit card is labeled "Preview" and holds the preview copy of the destination.
function previewCard(screen: Screen) {
  return screen.getByLabel('Preview').filter({ has: screen.getByLabel('Details preview') });
}

async function openPreview(screen: Screen) {
  // The label lookup fails when the trigger is missing from the accessibility tree or loses its name.
  await screen.getByLabel('Open details with preview').longPress();
  const card = previewCard(screen);
  await expect(card).toBeVisible();
  const box = await card.boundingBox();
  if (!box) {
    throw new Error('The Link Preview card has no bounds.');
  }
  return { card, box };
}

test(
  'Link Preview opens the destination when the card is tapped',
  { platforms: ['ios'] },
  async ({ app, device, platform, screen }) => {
    await coldOpenLink({ app, device, platform }, 'router-tester://link-preview/preview');

    const { card, box } = await openPreview(screen);
    await screen.tapAt({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

    await expect(card).toHaveCount(0);
    await expect(screen.getByTestId('e2e-link-preview-details-preview')).toHaveCount(0);
    // Opening the card mounts the destination early, so only its focus proves the commit.
    await expect(screen.getByTestId('e2e-link-preview-details-status')).toHaveText(
      'Pathname: /link-preview/details, focused: true'
    );
    await screen.getByTestId('e2e-link-preview-details-go-back').tap();

    await expect(screen.getByTestId('e2e-link-preview-preview-status')).toHaveText(
      'Pathname: /link-preview/preview, focused: true'
    );
  }
);

test(
  'Link Preview closes without navigation when tapped outside the card',
  { platforms: ['ios'] },
  async ({ app, device, platform, screen }) => {
    await coldOpenLink({ app, device, platform }, 'router-tester://link-preview/preview');

    const { card, box } = await openPreview(screen);
    // Taps the middle of the larger backdrop area, above or below the card.
    const { height } = await device.viewport();
    const bottom = box.y + box.height;
    const y = height - bottom > box.y ? (bottom + height) / 2 : box.y / 2;
    await screen.tapAt({ x: box.x + box.width / 2, y });

    await expect(card).toHaveCount(0);
    await expect(screen.getByTestId('e2e-link-preview-details-preview')).toHaveCount(0);
    await expect(screen.getByTestId('e2e-link-preview-preview-status')).toHaveText(
      'Pathname: /link-preview/preview, focused: true'
    );
    // A tap that reaches the screen proves the overlay released input.
    await screen.getByTestId('e2e-link-preview-go-back').tap();

    await expect(screen.getByTestId('e2e-link-preview-pathname')).toHaveText(
      'Pathname: /link-preview'
    );
  }
);

test(
  'Link Preview menu action runs its callback without navigation',
  { platforms: ['ios'] },
  async ({ app, device, platform, screen }) => {
    await coldOpenLink({ app, device, platform }, 'router-tester://link-preview/menu');

    await expect(screen.getByTestId('e2e-link-preview-share-count')).toHaveText('Shared: 0');
    await screen.getByTestId('e2e-link-preview-menu-trigger').longPress();
    await screen.getByRole('button', 'Share').tap();

    await expect(screen.getByTestId('e2e-link-preview-share-count')).toHaveText('Shared: 1');
    await expect(screen.getByTestId('e2e-link-preview-menu-status')).toHaveText(
      'Pathname: /link-preview/menu, focused: true'
    );
    await expect(screen.getByTestId('e2e-link-preview-details-status')).toHaveCount(0);
  }
);

test(
  'Link Preview trigger opens the destination on a tap',
  { platforms: ['ios', 'android'] },
  async ({ app, device, platform, screen }) => {
    await coldOpenLink({ app, device, platform }, 'router-tester://link-preview/preview');

    await screen.getByTestId('e2e-link-preview-trigger').tap();

    await expect(screen.getByTestId('e2e-link-preview-details-status')).toHaveText(
      'Pathname: /link-preview/details, focused: true'
    );
    await screen.getByTestId('e2e-link-preview-details-go-back').tap();

    await expect(screen.getByTestId('e2e-link-preview-preview-status')).toHaveText(
      'Pathname: /link-preview/preview, focused: true'
    );
    await screen.getByTestId('e2e-link-preview-go-back').tap();
    await screen.getByTestId('e2e-go-home').tap();

    await expect(screen.getByTestId('e2e-router-tester-home')).toHaveText('Current Path: /');
  }
);

test(
  'Link wrappers after an element do not catch the hit test of that element',
  { platforms: ['ios'] },
  async ({ app, device, platform, screen }) => {
    await coldOpenLink({ app, device, platform }, 'router-tester://link-preview/inspector');

    await expect(screen.getByTestId('e2e-link-preview-inspector-hit')).toHaveText('Hit: None');
    await screen.getByTestId('e2e-link-preview-inspector-hit-test').tap();

    await expect(screen.getByTestId('e2e-link-preview-inspector-hit')).toHaveText(
      'Hit: Inspector target'
    );
  }
);

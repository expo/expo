import { render } from '@testing-library/react-native';

import {
  Host,
  NavigationDrawerItem,
  Switch,
  ToggleButton,
  useMaterialColors,
  type MaterialColors,
} from '../jetpack-compose';

// The package's `src/__mocks__/expo.ts` replaces `expo` in its tests. These tests check the mocks that
// jest-expo gives the apps, so they use the real `expo`.
jest.unmock('expo');

async function renderPalette(): Promise<MaterialColors | undefined> {
  let colors: MaterialColors | undefined;
  function Child() {
    colors = useMaterialColors();
    return null;
  }
  await render(
    <Host>
      <Child />
    </Host>
  );
  return colors;
}

describe(Host, () => {
  it('gives the palette to the children', async () => {
    expect(await renderPalette()).toBeInstanceOf(Object);
  });

  it('gives the palette to the children after jest.resetAllMocks()', async () => {
    jest.resetAllMocks();

    expect(await renderPalette()).toBeInstanceOf(Object);
  });
});

it('reads the constants of the Android module', () => {
  const { start, top, end, bottom } = NavigationDrawerItem.ItemPadding;

  expect([start, top, end, bottom]).toEqual(Array(4).fill(expect.any(Number)));
  expect(Switch.DefaultIconSize).toEqual(expect.any(Number));
  expect(ToggleButton.DefaultIconSize).toEqual(expect.any(Number));
  expect(ToggleButton.DefaultIconSpacing).toEqual(expect.any(Number));
});

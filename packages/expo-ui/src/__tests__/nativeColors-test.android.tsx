import { render } from '@testing-library/react-native';

import { Host, useMaterialColors, type MaterialColors } from '../jetpack-compose';

// The package's `src/__mocks__/expo.ts` replaces `expo` in its tests. These tests check the mocks that
// jest-expo gives the apps, so they use the real `expo`.
jest.unmock('expo');

describe(Host, () => {
  it('gives the palette to the children', async () => {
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

    expect(colors).toBeInstanceOf(Object);
  });
});

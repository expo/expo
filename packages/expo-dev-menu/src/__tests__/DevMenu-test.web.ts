import * as DevMenu from '../DevMenu';
import WebUnsupportedError from '../WebUnsupportedError';

describe('DevMenu (web)', () => {
  it('throws WebUnsupportedError for menu methods', async () => {
    expect(() => DevMenu.openMenu()).toThrow(WebUnsupportedError);
    expect(() => DevMenu.closeMenu()).toThrow(WebUnsupportedError);
    expect(() => DevMenu.hideMenu()).toThrow(WebUnsupportedError);
    expect(() => DevMenu.setToolsButtonVisible(true)).toThrow(WebUnsupportedError);
    await expect(
      DevMenu.registerDevMenuItems([{ name: 'Custom Action', callback: jest.fn() }])
    ).rejects.toThrow(WebUnsupportedError);
  });
});

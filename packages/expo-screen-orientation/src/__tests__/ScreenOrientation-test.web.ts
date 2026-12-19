import ExpoScreenOrientation from '../ExpoScreenOrientation';
import * as ScreenOrientation from '../ScreenOrientation';

(typeof window === 'undefined' ? describe.skip : describe)('in a browser', () => {
  beforeAll(() => {
    Object.defineProperty(window.screen, 'orientation', {
      configurable: true,
      value: { type: 'portrait-primary', lock: jest.fn(async () => {}), unlock: jest.fn() },
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns the default lock after unlockAsync', async () => {
    await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT);
    await expect(ScreenOrientation.getOrientationLockAsync()).resolves.toBe(
      ScreenOrientation.OrientationLock.PORTRAIT
    );

    await ScreenOrientation.unlockAsync();
    await expect(ScreenOrientation.getOrientationLockAsync()).resolves.toBe(
      ScreenOrientation.OrientationLock.DEFAULT
    );
  });

  it('forgets a subscription after its remove method is called', () => {
    const remove = jest.fn();
    jest.spyOn(ExpoScreenOrientation, 'addListener').mockReturnValue({ remove });

    const subscription = ScreenOrientation.addOrientationChangeListener(() => {});
    subscription.remove();
    ScreenOrientation.removeOrientationChangeListeners();

    expect(remove).toHaveBeenCalledTimes(1);
  });
});

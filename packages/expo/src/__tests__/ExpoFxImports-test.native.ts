jest.mock('../winter', () => ({}));
jest.mock('../async-require', () => ({}));
jest.mock('../async-require/messageSocket', () => ({}));
jest.mock('expo-asset', () => ({}));
jest.mock('expo/virtual/rsc', () => ({}));

const originalNodeEnv = process.env.NODE_ENV;
const originalDev = (globalThis as { __DEV__?: boolean }).__DEV__;

afterEach(() => {
  process.env.NODE_ENV = originalNodeEnv;
  (globalThis as { __DEV__?: boolean }).__DEV__ = originalDev;
  jest.resetModules();
});

it('does not load AppEntryNotFound in production', () => {
  process.env.NODE_ENV = 'production';
  (globalThis as { __DEV__?: boolean }).__DEV__ = false;

  const evaluated = jest.fn();
  const MockComponent = () => null;

  jest.isolateModules(() => {
    jest.doMock('../errors/AppEntryNotFound', () => {
      evaluated();
      return { AppEntryNotFound: MockComponent };
    });

    const { AppRegistry } = require('react-native') as typeof import('react-native');
    const registerComponentSpy = jest.spyOn(AppRegistry, 'registerComponent');

    require('../Expo.fx');

    expect(evaluated).not.toHaveBeenCalled();
    expect(registerComponentSpy).not.toHaveBeenCalled();
  });
});

it('loads and registers AppEntryNotFound outside production', () => {
  process.env.NODE_ENV = 'development';
  (globalThis as { __DEV__?: boolean }).__DEV__ = true;

  const evaluated = jest.fn();
  const MockComponent = () => null;

  jest.isolateModules(() => {
    jest.doMock('../errors/AppEntryNotFound', () => {
      evaluated();
      return { AppEntryNotFound: MockComponent };
    });

    const { AppRegistry } = require('react-native') as typeof import('react-native');
    const registerComponentSpy = jest.spyOn(AppRegistry, 'registerComponent');

    require('../Expo.fx');

    expect(evaluated).toHaveBeenCalledTimes(1);
    expect(registerComponentSpy).toHaveBeenCalledWith('main', expect.any(Function));

    const componentProvider = registerComponentSpy.mock.calls[0]?.[1];
    expect(componentProvider?.()).toBe(MockComponent);
  });
});

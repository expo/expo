const path = require('path');
const { createElement, createRef } = require('react');
const { act } = require('react');
const { createRoot } = require('test-renderer');

const FIXTURE_PACKAGE_NAME = 'jest-expo-fixture-native-package';
const FIXTURE_PACKAGE_DIRECTORY = path.join(__dirname, '../__fixtures__/native-package');

// The package's own tests run from the package folder. It's not a mock function, because the tests reset them.
process.cwd = () => FIXTURE_PACKAGE_DIRECTORY;

const { requireNative, requireOptionalNative } = require('expo-modules-core');

function render(element) {
  const root = createRoot();
  act(() => {
    root.render(element);
  });
  return root;
}

describe('package mocks of Expo Modules API 2.0', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns null for a package without a mock', () => {
    expect(requireOptionalNative('jest-expo')).toBeNull();
    expect(requireOptionalNative('not-installed-package')).toBeNull();
    expect('not-installed-package' in globalThis.expo.packages).toBe(false);
    expect(() => requireNative('not-installed-package')).toThrow(
      "Cannot find native modules of the 'not-installed-package' package"
    );
    expect(() => requireNative('not-installed-package')).toThrow(
      "Add a 'mocks/native' file to the package"
    );
  });

  it('has no packages with the names of the properties of Object.prototype', () => {
    expect(requireOptionalNative('constructor')).toBeNull();
    expect('toString' in globalThis.expo.packages).toBe(false);
    expect(Object.hasOwn(globalThis.expo.packages, 'constructor')).toBe(false);
  });

  it('returns the same package object from requireNative and requireOptionalNative', () => {
    const nativePackage = requireNative(FIXTURE_PACKAGE_NAME);

    expect(requireOptionalNative(FIXTURE_PACKAGE_NAME)).toBe(nativePackage);
    expect(FIXTURE_PACKAGE_NAME in globalThis.expo.packages).toBe(true);
    expect(Object.keys(nativePackage)).toEqual(
      expect.arrayContaining([
        'ExampleModule',
        'ExampleSession',
        'ExampleFileSession',
        'ExampleView',
        'ExamplePlayerView',
      ])
    );
  });

  it('returns the module of the package from requireNativeModule', () => {
    const { ExampleModule } = requireNative(FIXTURE_PACKAGE_NAME);

    expect(require('../__fixtures__/native-package/src/ExampleModule')).toBe(ExampleModule);
  });

  it('mocks the functions of a module with their default results', async () => {
    const { ExampleModule } = requireNative(FIXTURE_PACKAGE_NAME);

    expect(ExampleModule).toBeInstanceOf(globalThis.expo.NativeModule);
    expect(ExampleModule.version).toBe('1.0.0');
    expect(jest.isMockFunction(ExampleModule.readAsync)).toBe(true);
    await expect(ExampleModule.readAsync('key')).resolves.toBeNull();
    expect(ExampleModule.readAsync).toHaveBeenCalledWith('key');

    jest.mocked(ExampleModule.readAsync).mockResolvedValueOnce('value');
    await expect(ExampleModule.readAsync('key')).resolves.toBe('value');
  });

  it('uses the functions of the hand-written mock over the generated ones', () => {
    const { ExampleModule } = requireNative(FIXTURE_PACKAGE_NAME);

    expect(ExampleModule.isAvailable()).toBe(true);
    expect(ExampleModule.isAvailable).toHaveBeenCalledTimes(1);
  });

  it('mocks a generator function', () => {
    const { ExampleModule } = requireNative(FIXTURE_PACKAGE_NAME);

    expect(jest.isMockFunction(ExampleModule.keys)).toBe(true);
    expect([...ExampleModule.keys()]).toEqual(['key']);
  });

  it('sends the events of a module to its listeners', () => {
    const { ExampleModule } = requireNative(FIXTURE_PACKAGE_NAME);
    const listener = jest.fn();

    const subscription = ExampleModule.addListener('onChange', listener);
    ExampleModule.emit('onChange', { value: 1 });
    subscription.remove();
    ExampleModule.emit('onChange', { value: 2 });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith({ value: 1 });
  });

  it('keeps shared objects as classes with mocked functions', () => {
    const { ExampleSession, ExampleFileSession } = requireNative(FIXTURE_PACKAGE_NAME);

    const session = new ExampleSession();
    session.close();

    expect(session).toBeInstanceOf(globalThis.expo.SharedObject);
    expect(session.isOpen).toBe(false);
    expect(ExampleSession.prototype.close).toHaveBeenCalledTimes(1);
    expect(jest.mocked(ExampleSession.prototype.close).mock.contexts[0]).toBe(session);
    expect(() => session.release()).not.toThrow();

    const fileSession = new ExampleFileSession();
    expect(fileSession).toBeInstanceOf(ExampleSession);
    expect(fileSession.path()).toBe('');
    expect(ExampleFileSession.prototype.path).toHaveBeenCalledTimes(1);

    expect(ExampleSession.open()).toBeInstanceOf(ExampleSession);
    expect(ExampleSession.open).toHaveBeenCalledTimes(1);
  });

  it('renders the views of the package', () => {
    const { ExampleView } = requireNative(FIXTURE_PACKAGE_NAME);

    const root = render(createElement(ExampleView, { testID: 'example' }));

    expect(ExampleView.displayName).toBe('ExampleView');
    const [hostView] = root.container.children;
    expect(hostView.type).toBe('jest_expo_fixture_native_package_ExampleView');
    expect(hostView.props.testID).toBe('example');
  });

  it('mocks the functions of a view on its ref', () => {
    const { ExamplePlayerView } = requireNative(FIXTURE_PACKAGE_NAME);
    const ref = createRef();

    render(createElement(ExamplePlayerView, { ref }));
    ref.current.play();

    expect(jest.isMockFunction(ref.current.play)).toBe(true);
    expect(ref.current.play).toHaveBeenCalledTimes(1);
    expect(jest.mocked(ref.current.play).mock.contexts[0]).toBe(ref.current);
  });

  it('keeps the getters of a view on its ref', () => {
    const { ExamplePlayerView } = requireNative(FIXTURE_PACKAGE_NAME);
    const ref = createRef();

    render(createElement(ExamplePlayerView, { ref }));

    expect(ref.current.player).toBe(ref.current);
  });

  it('keeps the other exports of the mock as they are', () => {
    const { ExampleError, createExampleError } = requireNative(FIXTURE_PACKAGE_NAME);

    expect(jest.isMockFunction(createExampleError)).toBe(false);
    expect(createExampleError('message')).toBeInstanceOf(ExampleError);
    expect(jest.isMockFunction(Error.prototype.toString)).toBe(false);
  });

  it('uses a view that the test assigns to the package object', () => {
    const nativePackage = requireNative(FIXTURE_PACKAGE_NAME);
    const descriptor = Object.getOwnPropertyDescriptor(nativePackage, 'ExampleView');
    const CustomView = () => null;

    try {
      nativePackage.ExampleView = CustomView;
      expect(requireNative(FIXTURE_PACKAGE_NAME).ExampleView).toBe(CustomView);
    } finally {
      Object.defineProperty(nativePackage, 'ExampleView', descriptor);
    }
  });

  it('uses a view that the test replaces with jest.spyOn', () => {
    const nativePackage = requireNative(FIXTURE_PACKAGE_NAME);
    const CustomView = () => null;

    const spy = jest.spyOn(nativePackage, 'ExampleView', 'get').mockReturnValue(CustomView);
    expect(requireNative(FIXTURE_PACKAGE_NAME).ExampleView).toBe(CustomView);
    spy.mockRestore();
    expect(requireNative(FIXTURE_PACKAGE_NAME).ExampleView.displayName).toBe('ExampleView');
  });

  it('uses a package that the test replaces with jest.replaceProperty', () => {
    const nativePackage = requireNative(FIXTURE_PACKAGE_NAME);
    const customPackage = {};

    const replacedProperty = jest.replaceProperty(
      globalThis.expo.packages,
      FIXTURE_PACKAGE_NAME,
      customPackage
    );
    expect(requireNative(FIXTURE_PACKAGE_NAME)).toBe(customPackage);
    replacedProperty.restore();
    expect(requireNative(FIXTURE_PACKAGE_NAME)).toBe(nativePackage);
  });

  it('uses a package that the test assigns to expo.packages', () => {
    const customPackage = {};
    globalThis.expo.packages[FIXTURE_PACKAGE_NAME] = customPackage;
    try {
      expect(requireNative(FIXTURE_PACKAGE_NAME)).toBe(customPackage);
    } finally {
      delete globalThis.expo.packages[FIXTURE_PACKAGE_NAME];
    }
    expect(requireNative(FIXTURE_PACKAGE_NAME)).not.toBe(customPackage);
  });

  it('has no package that the test deletes from expo.packages', () => {
    const nativePackage = requireNative(FIXTURE_PACKAGE_NAME);

    delete globalThis.expo.packages[FIXTURE_PACKAGE_NAME];
    try {
      expect(requireOptionalNative(FIXTURE_PACKAGE_NAME)).toBeNull();
      expect(FIXTURE_PACKAGE_NAME in globalThis.expo.packages).toBe(false);
    } finally {
      globalThis.expo.packages[FIXTURE_PACKAGE_NAME] = nativePackage;
    }
    expect(requireNative(FIXTURE_PACKAGE_NAME)).toBe(nativePackage);
  });

  it('has no package that the test deletes after jest.replaceProperty restored it', () => {
    const nativePackage = requireNative(FIXTURE_PACKAGE_NAME);

    jest.replaceProperty(globalThis.expo.packages, FIXTURE_PACKAGE_NAME, {}).restore();
    delete globalThis.expo.packages[FIXTURE_PACKAGE_NAME];
    try {
      expect(requireOptionalNative(FIXTURE_PACKAGE_NAME)).toBeNull();
    } finally {
      globalThis.expo.packages[FIXTURE_PACKAGE_NAME] = nativePackage;
    }
    expect(requireNative(FIXTURE_PACKAGE_NAME)).toBe(nativePackage);
  });

  it('creates the views of a package without a mock', () => {
    const { LivePhotoView } = requireNative('expo-live-photo');

    expect(LivePhotoView.displayName).toBe('LivePhotoView');
  });

  // Jest's `resetMocks` option calls `jest.resetAllMocks()` before each test.
  // The tests in this block run in order: each one starts after the previous one reset the mocks.
  describe('after jest.resetAllMocks()', () => {
    it('resets the mocks', () => {
      jest.resetAllMocks();

      const { ExampleModule, ExampleSession } = requireNative(FIXTURE_PACKAGE_NAME);
      expect(ExampleModule.isAvailable()).toBeUndefined();
      expect(ExampleSession.open()).toBeUndefined();
    });

    it('gives the default implementations back in the next test', async () => {
      const { ExampleModule, ExampleSession } = requireNative(FIXTURE_PACKAGE_NAME);

      expect(ExampleModule.isAvailable()).toBe(true);
      await expect(ExampleModule.readAsync('key')).resolves.toBeNull();
      expect(ExampleSession.open()).toBeInstanceOf(ExampleSession);
      jest.resetAllMocks();
    });

    it('renders a view that the test reads for the first time after the reset', () => {
      jest.resetAllMocks();
      const { ExampleLabelView } = requireNative(FIXTURE_PACKAGE_NAME);

      const root = render(createElement(ExampleLabelView));

      expect(root.container.children[0].type).toBe(
        'jest_expo_fixture_native_package_ExampleLabelView'
      );
      jest.resetAllMocks();
    });

    describe('with an implementation from beforeEach', () => {
      beforeEach(() => {
        const { ExampleModule } = requireNative(FIXTURE_PACKAGE_NAME);
        jest.mocked(ExampleModule.isAvailable).mockReturnValue(false);
      });

      it('uses the implementation of the test', () => {
        const { ExampleModule } = requireNative(FIXTURE_PACKAGE_NAME);

        expect(ExampleModule.isAvailable()).toBe(false);
      });
    });
  });

  // Runs last, because it loads React and expo-modules-core again.
  describe('after jest.resetModules()', () => {
    it('renders a view with the React of the new module registry', () => {
      expect(requireNative(FIXTURE_PACKAGE_NAME).ExamplePlayerView).toBeDefined();

      jest.resetModules();
      const React = require('react');
      const { createRoot: createNewRoot } = require('test-renderer');
      const { requireNative: requireNewNative } = require('expo-modules-core');
      const { ExamplePlayerView } = requireNewNative(FIXTURE_PACKAGE_NAME);
      const ref = React.createRef();

      const root = createNewRoot();
      React.act(() => {
        root.render(React.createElement(ExamplePlayerView, { ref }));
      });
      ref.current.play();

      expect(ref.current.play).toHaveBeenCalledTimes(1);
    });

    it('renders a view that the test reads for the first time after jest.resetAllMocks()', () => {
      jest.resetAllMocks();
      const React = require('react');
      const { createRoot: createNewRoot } = require('test-renderer');
      const { requireNative: requireNewNative } = require('expo-modules-core');
      const { ExampleView } = requireNewNative(FIXTURE_PACKAGE_NAME);

      const root = createNewRoot();
      React.act(() => {
        root.render(React.createElement(ExampleView));
      });

      expect(root.container.children[0].type).toBe('jest_expo_fixture_native_package_ExampleView');
    });
  });
});

import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { useEffect, useState, type PropsWithChildren } from 'react';
import { Button, Text } from 'react-native';

import type { ErrorBoundaryProps } from '../../exports';

let splashVisible: boolean;
let heldByApp: boolean;

const mockSplashModule = {
  hide: jest.fn(() => {
    splashVisible = false;
  }),
  preventAutoHideAsync: jest.fn(async () => {
    heldByApp = true;
    return true;
  }),
  internalMaybeHideAsync: jest.fn(async () => {
    if (!heldByApp) {
      splashVisible = false;
    }
  }),
  internalPreventAutoHideAsync: jest.fn().mockResolvedValue(true),
  setOptions: jest.fn(),
};
const mockRegisterRootComponent = jest.fn();

jest.mock('expo', () => {
  const expo = jest.requireActual<typeof import('expo')>('expo');
  return {
    ...expo,
    registerRootComponent: mockRegisterRootComponent,
    requireOptionalNativeModule: (name: string) =>
      name === 'ExpoSplashScreen' ? mockSplashModule : expo.requireOptionalNativeModule(name),
  };
});

// Each launch needs fresh Router state, but rendering must use one React and renderer instance.
const react: typeof import('react') = require('react');
const reactNative: typeof import('react-native') = require('react-native');
const testingLibrary: typeof import('@testing-library/react-native') = require('@testing-library/react-native');

// Transform the test harness and the lazily loaded default navigator before the first test.
require('../../testing-library');
require('../Navigator');

beforeEach(() => {
  splashVisible = true;
  heldByApp = false;
  jest.doMock('react', () => react);
  jest.doMock('react-native', () => reactNative);
  jest.doMock('@testing-library/react-native', () => testingLibrary);
});

afterEach(async () => {
  try {
    await cleanup();
  } finally {
    jest.dontMock('react');
    jest.dontMock('react-native');
    jest.dontMock('@testing-library/react-native');
    jest.restoreAllMocks();
    jest.useRealTimers();
  }
});

it('waits for the root navigator to mount before dismissing the splash', async () => {
  jest.useFakeTimers();

  await jest.isolateModulesAsync(async () => {
    const { ExpoRoot }: typeof import('../../ExpoRoot') = require('../../ExpoRoot');
    const {
      getMockContext,
    }: typeof import('../../testing-library') = require('../../testing-library');
    let renderChildren = false;

    function Wrapper({ children }: PropsWithChildren) {
      return renderChildren && children;
    }

    const context = getMockContext({ index: () => <Text>Home</Text> });
    const result = await render(<ExpoRoot context={context} location="/" wrapper={Wrapper} />);

    await act(() => jest.advanceTimersToNextFrame());
    expect(result.queryByText('Home', { includeHiddenElements: true })).toBeNull();
    expect(mockSplashModule.internalMaybeHideAsync).not.toHaveBeenCalled();
    expect(splashVisible).toBe(true);

    renderChildren = true;
    await result.rerender(<ExpoRoot context={context} location="/" wrapper={Wrapper} />);

    expect(result.getByText('Home')).toBeVisible();
    expect(splashVisible).toBe(true);
    await act(() => jest.advanceTimersToNextFrame());
    expect(mockSplashModule.internalMaybeHideAsync).toHaveBeenCalledTimes(1);
    expect(splashVisible).toBe(false);
  });
});

it('keeps the splash visible while the initial deep link is being resolved', async () => {
  await jest.isolateModulesAsync(async () => {
    const {
      renderRouter,
    }: typeof import('../../testing-library') = require('../../testing-library');
    const { promise, resolve } = Promise.withResolvers<string>();
    const redirectSystemPath = jest.fn(() => promise);

    const result = await renderRouter(
      {
        index: () => <Text>Home</Text>,
        old: () => <Text>Old screen</Text>,
        destination: () => <Text>Destination</Text>,
        '+native-intent': { redirectSystemPath },
      },
      { initialUrl: '/old' }
    );

    expect(redirectSystemPath).toHaveBeenCalledWith({ path: '/old', initial: true });
    await act(() => jest.advanceTimersToNextFrame());
    expect(result.queryByText('Home', { includeHiddenElements: true })).toBeNull();
    expect(result.queryByText('Old screen', { includeHiddenElements: true })).toBeNull();
    expect(result.queryByText('Destination', { includeHiddenElements: true })).toBeNull();
    expect(mockSplashModule.internalMaybeHideAsync).not.toHaveBeenCalled();
    expect(splashVisible).toBe(true);

    await act(() => resolve('/destination'));
    expect(result.getByText('Destination')).toBeVisible();
    await act(() => jest.advanceTimersToNextFrame());
    expect(mockSplashModule.internalMaybeHideAsync).toHaveBeenCalledTimes(1);
    expect(splashVisible).toBe(false);
  });
});

it('honors a public splash hold through the first route and a replacement', async () => {
  await jest.isolateModulesAsync(async () => {
    const { SplashScreen, useRouter }: typeof import('../../exports') = require('../../exports');
    const {
      renderRouter,
    }: typeof import('../../testing-library') = require('../../testing-library');

    await expect(SplashScreen.preventAutoHideAsync()).resolves.toBe(true);

    const result = await renderRouter({
      index: function Home() {
        const router = useRouter();
        return (
          <>
            <Text>Home</Text>
            <Button
              title="Open settings"
              accessibilityLabel="Open settings"
              onPress={() => router.replace('/settings')}
            />
          </>
        );
      },
      settings: () => <Text>Settings</Text>,
    });

    expect(result.getByText('Home')).toBeVisible();
    await act(() => jest.advanceTimersToNextFrame());
    expect(mockSplashModule.internalMaybeHideAsync).toHaveBeenCalledTimes(1);
    expect(splashVisible).toBe(true);

    await fireEvent.press(result.getByRole('button', { name: 'Open settings' }));
    expect(result.getByText('Settings')).toBeVisible();
    await act(() => jest.advanceTimersToNextFrame());
    expect(mockSplashModule.internalMaybeHideAsync).toHaveBeenCalledTimes(1);
    expect(splashVisible).toBe(true);
  });
});

it('releases a splash hold with hide when authentication finishes loading', async () => {
  await jest.isolateModulesAsync(async () => {
    const { SplashScreen }: typeof import('../../exports') = require('../../exports');
    const {
      renderRouter,
    }: typeof import('../../testing-library') = require('../../testing-library');
    const { promise: session, resolve: finishLoading } = Promise.withResolvers<string>();
    const hold = SplashScreen.preventAutoHideAsync();

    function LoadedSession({ username }: { username: string }) {
      useEffect(() => {
        SplashScreen.hide();
      }, []);
      return <Text>Signed in as {username}</Text>;
    }

    const result = await renderRouter({
      index: function Home() {
        const [username, setUsername] = useState('');
        useEffect(() => {
          session.then(setUsername);
        }, []);
        return (
          <>
            <Text>Home</Text>
            {username.length > 0 && <LoadedSession username={username} />}
          </>
        );
      },
    });

    await expect(hold).resolves.toBe(true);
    expect(result.getByText('Home')).toBeVisible();
    await act(() => jest.advanceTimersToNextFrame());
    expect(mockSplashModule.internalMaybeHideAsync).toHaveBeenCalledTimes(1);
    expect(splashVisible).toBe(true);

    await act(() => finishLoading('Charlie'));
    expect(result.getByText('Signed in as Charlie')).toBeVisible();
    expect(splashVisible).toBe(false);
  });
});

it('hides a held splash immediately with hideAsync and resolves to undefined', async () => {
  await jest.isolateModulesAsync(async () => {
    const { SplashScreen }: typeof import('../../exports') = require('../../exports');

    await SplashScreen.preventAutoHideAsync();
    expect(splashVisible).toBe(true);

    const completion = SplashScreen.hideAsync();
    expect(splashVisible).toBe(false);
    await expect(completion).resolves.toBeUndefined();
  });
});

it('dismisses a held splash when the initial route renders its error boundary', async () => {
  await jest.isolateModulesAsync(async () => {
    const { SplashScreen }: typeof import('../../exports') = require('../../exports');
    const {
      renderRouter,
    }: typeof import('../../testing-library') = require('../../testing-library');

    await SplashScreen.preventAutoHideAsync();
    expect(splashVisible).toBe(true);

    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await renderRouter({
        index: {
          default: () => {
            throw new Error('Startup failed');
          },
          ErrorBoundary: ({ error }: ErrorBoundaryProps) => <Text>{error.message}</Text>,
        },
      });

      expect(result.getByText('Startup failed')).toBeVisible();
      expect(splashVisible).toBe(false);
    } finally {
      consoleError.mockRestore();
    }
  });
});

it('dismisses the splash after a registered app mounts without a public hold', async () => {
  jest.useFakeTimers();

  await jest.isolateModulesAsync(async () => {
    const { ExpoRoot }: typeof import('../../ExpoRoot') = require('../../ExpoRoot');
    const {
      renderRootComponent,
    }: typeof import('../../renderRootComponent') = require('../../renderRootComponent');
    const {
      getMockContext,
    }: typeof import('../../testing-library') = require('../../testing-library');
    const context = getMockContext({ index: () => <Text>Home</Text> });
    function App() {
      return <ExpoRoot context={context} location="/" />;
    }

    const originalHandler = ErrorUtils.getGlobalHandler();
    try {
      renderRootComponent(App);
      expect(mockRegisterRootComponent).toHaveBeenCalledWith(App);
      jest.runOnlyPendingTimers();
      expect(mockSplashModule.internalPreventAutoHideAsync).toHaveBeenCalledTimes(1);

      const result = await render(<App />);
      expect(result.getByText('Home')).toBeVisible();
      expect(splashVisible).toBe(true);

      await act(() => jest.advanceTimersToNextFrame());
      expect(splashVisible).toBe(false);
    } finally {
      ErrorUtils.setGlobalHandler(originalHandler);
    }
  });
});

it('dismisses a held splash before forwarding a fatal startup error', async () => {
  jest.useFakeTimers();

  await jest.isolateModulesAsync(async () => {
    const { SplashScreen }: typeof import('../../exports') = require('../../exports');
    const {
      renderRootComponent,
    }: typeof import('../../renderRootComponent') = require('../../renderRootComponent');
    const originalHandler = ErrorUtils.getGlobalHandler();
    const onError = jest.fn<void, [Error, boolean?]>(() => {
      expect(splashVisible).toBe(false);
    });

    ErrorUtils.setGlobalHandler(onError);
    try {
      await SplashScreen.preventAutoHideAsync();
      renderRootComponent(() => <Text>Home</Text>);

      jest.runOnlyPendingTimers();
      expect(mockSplashModule.internalPreventAutoHideAsync).toHaveBeenCalledTimes(1);
      expect(splashVisible).toBe(true);

      const error = new Error('Uncaught launch failure');
      ErrorUtils.getGlobalHandler()(error, true);

      expect(onError).toHaveBeenCalledTimes(1);
      expect(onError).toHaveBeenCalledWith(error, true);
      expect(onError.mock.calls[0]?.[0]).toBe(error);
    } finally {
      ErrorUtils.setGlobalHandler(originalHandler);
    }
  });
});

it('dismisses a held splash before forwarding a nonfatal startup error', async () => {
  jest.useFakeTimers();

  await jest.isolateModulesAsync(async () => {
    const { SplashScreen }: typeof import('../../exports') = require('../../exports');
    const {
      renderRootComponent,
    }: typeof import('../../renderRootComponent') = require('../../renderRootComponent');
    const originalHandler = ErrorUtils.getGlobalHandler();
    const onError = jest.fn<void, [Error, boolean?]>(() => {
      expect(splashVisible).toBe(false);
    });

    ErrorUtils.setGlobalHandler(onError);
    try {
      await SplashScreen.preventAutoHideAsync();
      renderRootComponent(() => <Text>Home</Text>);
      jest.runOnlyPendingTimers();
      expect(splashVisible).toBe(true);

      const error = new Error('Recoverable launch failure');
      ErrorUtils.getGlobalHandler()(error, false);

      expect(onError).toHaveBeenCalledTimes(1);
      expect(onError).toHaveBeenCalledWith(error, false);
      expect(onError.mock.calls[0]?.[0]).toBe(error);
    } finally {
      ErrorUtils.setGlobalHandler(originalHandler);
    }
  });
});

it('dismisses a held splash before rethrowing a synchronous startup error', async () => {
  jest.useFakeTimers();
  const error = new Error('LogBox setup failed');
  jest.doMock('@expo/log-box/lib', () => ({
    setupLogBox() {
      throw error;
    },
  }));

  try {
    await jest.isolateModulesAsync(async () => {
      const { SplashScreen }: typeof import('../../exports') = require('../../exports');
      const {
        renderRootComponent,
      }: typeof import('../../renderRootComponent') = require('../../renderRootComponent');

      await SplashScreen.preventAutoHideAsync();
      expect(splashVisible).toBe(true);

      renderRootComponent(() => <Text>Home</Text>);

      expect(splashVisible).toBe(false);
      expect(mockRegisterRootComponent).toHaveBeenCalledTimes(1);
      let thrownError: unknown;
      try {
        jest.runOnlyPendingTimers();
      } catch (error) {
        thrownError = error;
      }
      expect(thrownError).toBe(error);
    });
  } finally {
    jest.dontMock('@expo/log-box/lib');
  }
});

it('dismisses a held splash when the built-in unmatched route renders', async () => {
  await jest.isolateModulesAsync(async () => {
    const { SplashScreen }: typeof import('../../exports') = require('../../exports');
    const {
      renderRouter,
    }: typeof import('../../testing-library') = require('../../testing-library');

    await SplashScreen.preventAutoHideAsync();
    expect(splashVisible).toBe(true);

    const result = await renderRouter(
      { index: () => <Text>Home</Text> },
      { initialUrl: '/missing' }
    );

    expect(result.getByText('Unmatched Route')).toBeVisible();
    expect(splashVisible).toBe(false);
  });
});

it('preserves a splash hold when a custom not-found route renders', async () => {
  await jest.isolateModulesAsync(async () => {
    const { SplashScreen }: typeof import('../../exports') = require('../../exports');
    const {
      renderRouter,
    }: typeof import('../../testing-library') = require('../../testing-library');

    await SplashScreen.preventAutoHideAsync();

    const result = await renderRouter(
      {
        index: () => <Text>Home</Text>,
        '+not-found': () => <Text>Custom not found</Text>,
      },
      { initialUrl: '/missing' }
    );

    expect(result.getByText('Custom not found')).toBeVisible();
    await act(() => jest.advanceTimersToNextFrame());
    expect(mockSplashModule.internalMaybeHideAsync).toHaveBeenCalledTimes(1);
    expect(splashVisible).toBe(true);
  });
});

it('preserves a splash hold when the app renders the public Unmatched component', async () => {
  await jest.isolateModulesAsync(async () => {
    const { SplashScreen, Unmatched }: typeof import('../../exports') = require('../../exports');
    const {
      renderRouter,
    }: typeof import('../../testing-library') = require('../../testing-library');

    await SplashScreen.preventAutoHideAsync();

    const result = await renderRouter(
      {
        index: () => <Text>Home</Text>,
        '+not-found': () => <Unmatched />,
      },
      { initialUrl: '/missing' }
    );

    expect(result.getByText('Unmatched Route')).toBeVisible();
    await act(() => jest.advanceTimersToNextFrame());
    expect(mockSplashModule.internalMaybeHideAsync).toHaveBeenCalledTimes(1);
    expect(splashVisible).toBe(true);
  });
});

it.skip('forwards splash animation options after migrating to Expo Router', async () => {
  await jest.isolateModulesAsync(async () => {
    const { SplashScreen }: typeof import('../../exports') = require('../../exports');
    // Exercise the runtime call in a migrated app even when the Router declarations omit it.
    const migratedSplashScreen = SplashScreen as typeof SplashScreen & {
      setOptions(options: { duration: number; fade: boolean }): void;
    };

    migratedSplashScreen.setOptions({ duration: 500, fade: true });

    expect(mockSplashModule.setOptions).toHaveBeenCalledWith({ duration: 500, fade: true });
  });
});

/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createContext, use, useState } from 'react';
import { Platform } from 'react-native';

import { ExpoRoot } from '../../../ExpoRoot';
import { router, useNavigation, usePreventRemove } from '../../../exports';
import { Stack } from '../../../layouts/Stack';
import { getMockContext } from '../../../testing-library/mock-config';
import { CommonActions } from '../../routers';

const resizeObserverDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');

beforeAll(() => {
  // The web Stack observes its frame, which jsdom does not implement.
  Object.defineProperty(globalThis, 'ResizeObserver', {
    configurable: true,
    value: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
});

afterAll(() => {
  if (resizeObserverDescriptor) {
    Object.defineProperty(globalThis, 'ResizeObserver', resizeObserverDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, 'ResizeObserver');
  }
});

beforeEach(() => {
  jest.useRealTimers();
  jest.replaceProperty(process, 'env', { ...process.env, EXPO_ROUTER_IMPORT_MODE: 'sync' });
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  jest.restoreAllMocks();
});

const testUnload = Platform.OS === 'web' && !process.env.EXPO_SERVER ? it : it.skip;

it('releases a nested guard before a synchronous parent Back in the same click', async () => {
  const onBlocked = jest.fn();
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => <p>Home</p>,
        'section/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
        'section/index': function Edit() {
          const navigation = useNavigation();
          const [dirty, setDirty] = useState(true);
          const disablePrevention = usePreventRemove(dirty, onBlocked);
          return (
            <>
              <p>Edit</p>
              <button
                onClick={() => {
                  setDirty(false);
                  disablePrevention();
                  navigation.dispatchSync(CommonActions.goBack());
                }}>
                Discard
              </button>
            </>
          );
        },
      })}
    />
  );

  await act(() => router.push('/section'));
  await act(() => router.back());
  expect(screen.getByText('Edit')).toBeVisible();
  expect(window.location.pathname).toBe('/section');
  expect(onBlocked).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
  await waitFor(() => {
    expect(screen.getByText('Home')).toBeVisible();
    expect(window.location.pathname).toBe('/');
  });
  expect(screen.queryByText('Edit')).toBeNull();
  expect(onBlocked).toHaveBeenCalledTimes(1);
});

it('cancels browser Back and preserves the draft and history in both directions', async () => {
  const onBlocked = jest.fn();
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => <p>Home</p>,
        list: () => <p>List</p>,
        edit: function Edit() {
          const [draft, setDraft] = useState('');
          const [dirty, setDirty] = useState(false);
          const [showPrompt, setShowPrompt] = useState(false);
          usePreventRemove(dirty, () => {
            onBlocked();
            setShowPrompt(true);
          });

          return (
            <>
              <p>Edit</p>
              <input
                aria-label="Draft"
                value={draft}
                onChange={(event) => {
                  setDraft(event.currentTarget.value);
                  setDirty(true);
                }}
              />
              <button onClick={() => setDirty(false)}>Save</button>
              {showPrompt && (
                <>
                  <p>Discard your draft?</p>
                  <button onClick={() => setShowPrompt(false)}>Keep editing</button>
                </>
              )}
            </>
          );
        },
      })}
    />
  );

  await act(() => router.push('/list'));
  await act(() => router.push('/edit'));
  fireEvent.change(screen.getByRole('textbox', { name: 'Draft' }), { target: { value: 'Notes' } });

  await act(() => window.history.back());
  await waitFor(() => {
    expect(screen.getByText('Discard your draft?')).toBeVisible();
    expect(window.location.pathname).toBe('/edit');
  });
  expect(onBlocked).toHaveBeenCalledTimes(1);
  expect(screen.getByDisplayValue('Notes')).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  expect(screen.queryByText('Discard your draft?')).toBeNull();
  await act(() => window.history.back());
  await waitFor(() => {
    expect(screen.getByText('Discard your draft?')).toBeVisible();
    expect(window.location.pathname).toBe('/edit');
  });
  expect(onBlocked).toHaveBeenCalledTimes(2);
  expect(screen.getByDisplayValue('Notes')).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await act(() => window.history.back());
  await waitFor(() => {
    expect(screen.getByText('List')).toBeVisible();
    expect(window.location.pathname).toBe('/list');
  });

  await act(() => window.history.forward());
  await waitFor(() => {
    expect(screen.getByText('Edit')).toBeVisible();
    expect(window.location.pathname).toBe('/edit');
  });

  await act(() => window.history.back());
  await waitFor(() => {
    expect(screen.getByText('List')).toBeVisible();
    expect(window.location.pathname).toBe('/list');
  });
  await act(() => window.history.back());
  await waitFor(() => {
    expect(screen.getByText('Home')).toBeVisible();
    expect(window.location.pathname).toBe('/');
  });
  expect(onBlocked).toHaveBeenCalledTimes(2);
});

it('repeats browser Back at the original history position', async () => {
  const onBlocked = jest.fn();
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => <p>Home</p>,
        list: () => <p>List</p>,
        edit: function Edit() {
          const [dirty, setDirty] = useState(true);
          const [retry, setRetry] = useState<() => void>();
          usePreventRemove(dirty, ({ repeat }) => {
            onBlocked();
            setRetry(() => repeat);
          });

          return (
            <>
              <p>Edit</p>
              {retry && (
                <button
                  onClick={() => {
                    setDirty(false);
                    retry();
                  }}>
                  Discard
                </button>
              )}
            </>
          );
        },
      })}
    />
  );

  await act(() => router.push('/list'));
  await act(() => router.push('/edit'));
  await act(() => window.history.back());
  await waitFor(() => {
    expect(screen.getByRole('button', { name: 'Discard' })).toBeVisible();
    expect(window.location.pathname).toBe('/edit');
  });
  expect(screen.getByText('Edit')).toBeVisible();
  expect(onBlocked).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
  await waitFor(() => {
    expect(screen.getByText('List')).toBeVisible();
    expect(window.location.pathname).toBe('/list');
  });
  expect(onBlocked).toHaveBeenCalledTimes(1);

  await act(() => window.history.back());
  await waitFor(() => {
    expect(window.location.pathname).toBe('/');
    expect(screen.getByText('Home')).toBeVisible();
  });
});

testUnload('cancels unload while guarded and allows it immediately on disable', () => {
  const onBlocked = jest.fn();
  const onUnloadDuringSave = jest.fn();
  const { unmount } = render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: function Home() {
          const [dirty, setDirty] = useState(true);
          const disablePrevention = usePreventRemove(dirty, onBlocked);

          return (
            <>
              <button
                onClick={() => {
                  setDirty(false);
                  disablePrevention();
                  onUnloadDuringSave(
                    window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
                  );
                }}>
                Save
              </button>
              <button onClick={() => setDirty(true)}>Make dirty</button>
            </>
          );
        },
      })}
    />
  );

  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
  expect(onBlocked).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(onUnloadDuringSave).toHaveBeenCalledWith(true);

  fireEvent.click(screen.getByRole('button', { name: 'Make dirty' }));
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
  expect(onBlocked).not.toHaveBeenCalled();

  unmount();
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
});

testUnload(
  'leaves unload allowed during default preloading and blocks it when the screen opens',
  async () => {
    render(
      <ExpoRoot
        context={getMockContext({
          _layout: () => <Stack screenOptions={{ headerShown: false }} />,
          index: () => <p>Home</p>,
          edit: function Edit() {
            const [dirty, setDirty] = useState(true);
            usePreventRemove(dirty);
            return (
              <>
                <p>Edit</p>
                <button onClick={() => setDirty(false)}>Save</button>
              </>
            );
          },
        })}
      />
    );

    await act(() => router.prefetch('/edit'));
    expect(screen.getByText('Home')).toBeVisible();
    expect(screen.getByText('Edit')).not.toBeVisible();
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);

    await act(() => router.push('/edit'));
    expect(screen.getByText('Edit')).toBeVisible();
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
  }
);

testUnload('updates unload prevention when the option changes on a preloaded screen', async () => {
  const ProtectPreload = createContext(true);
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: function Layout() {
          const [protectPreload, setProtectPreload] = useState(true);
          return (
            <ProtectPreload value={protectPreload}>
              <button onClick={() => setProtectPreload(false)}>Ignore preload</button>
              <button onClick={() => setProtectPreload(true)}>Protect preload</button>
              <Stack screenOptions={{ headerShown: false }} />
            </ProtectPreload>
          );
        },
        index: () => <p>Home</p>,
        edit: function Edit() {
          const [dirty, setDirty] = useState(true);
          usePreventRemove(dirty, undefined, { preventInPreloadedRoutes: use(ProtectPreload) });
          return (
            <>
              <p>Edit</p>
              <button onClick={() => setDirty(false)}>Save</button>
            </>
          );
        },
      })}
    />
  );

  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
  await act(() => router.prefetch('/edit'));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Edit')).not.toBeVisible();
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);

  fireEvent.click(screen.getByRole('button', { name: 'Ignore preload' }));
  expect(screen.getByText('Edit')).not.toBeVisible();
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);

  fireEvent.click(screen.getByRole('button', { name: 'Protect preload' }));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Edit')).not.toBeVisible();
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);

  await act(() => router.push('/edit'));
  expect(screen.getByText('Edit')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
});

testUnload('allows unload after disabling with a true flag until the flag changes', () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: function Home() {
          const [dirty, setDirty] = useState(true);
          const [draft, setDraft] = useState('Initial draft');
          const disablePrevention = usePreventRemove(dirty);
          return (
            <>
              <p>{draft}</p>
              <button onClick={disablePrevention}>Disable</button>
              <button onClick={() => setDraft('Renamed draft')}>Rename draft</button>
              <button onClick={() => setDirty(false)}>Save</button>
              <button onClick={() => setDirty(true)}>Make dirty</button>
            </>
          );
        },
      })}
    />
  );

  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);

  fireEvent.click(screen.getByRole('button', { name: 'Disable' }));
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledWith(
    '`repeat` or `disablePrevention` from `usePreventRemove` was called, but `preventRemove` is ' +
      'still `true`. The screen is no longer protected, but the hook will not re-enable ' +
      'prevention until `preventRemove` changes. Set `preventRemove` to `false` in the same ' +
      'handler to keep the prop and the prevention state in sync.'
  );

  fireEvent.click(screen.getByRole('button', { name: 'Rename draft' }));
  expect(screen.getByText('Renamed draft')).toBeVisible();
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);

  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Make dirty' }));
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
});

testUnload('keeps unload blocked when only one of two guards releases', () => {
  const onUnloadDuringSave = jest.fn();
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: function Home() {
          const [firstDirty, setFirstDirty] = useState(true);
          const [secondDirty, setSecondDirty] = useState(true);
          const disableFirst = usePreventRemove(firstDirty);
          usePreventRemove(secondDirty);
          return (
            <>
              <button
                onClick={() => {
                  setFirstDirty(false);
                  disableFirst();
                  onUnloadDuringSave(
                    window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
                  );
                }}>
                Save first draft
              </button>
              <button onClick={() => setSecondDirty(false)}>Save second draft</button>
            </>
          );
        },
      })}
    />
  );

  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);

  fireEvent.click(screen.getByRole('button', { name: 'Save first draft' }));
  expect(onUnloadDuringSave).toHaveBeenCalledWith(false);
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);

  fireEvent.click(screen.getByRole('button', { name: 'Save second draft' }));
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
});

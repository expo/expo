import { StrictMode, Suspense, use, useLayoutEffect, useState, type ComponentProps } from 'react';
import { Button, Pressable, Text, View } from 'react-native';

import { internalNavigationEvents } from '../../../global-state/internalNavigationEvents';
import { Link, Stack, router, useLocalSearchParams, usePathname, useRouter } from '../../../index';
import Tabs from '../../../layouts/Tabs';
import { NativeTabs } from '../../../native-tabs';
import { INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME } from '../../../navigationParams';
import { act, fireEvent, renderRouter, screen, waitFor, within } from '../../../testing-library';
import {
  NativeLinkPreview,
  type LinkZoomTransitionAlignmentRectDetector,
  type LinkZoomTransitionEnabler,
  type LinkZoomTransitionSource,
  type NativeLinkPreviewContentProps,
  type NativeLinkPreviewProps,
} from '../../preview/native';

jest.mock('expo', () => {
  const expo = jest.requireActual<typeof import('expo')>('expo');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');

  return {
    ...expo,
    requireNativeView(moduleName: string, viewName?: string) {
      if (moduleName === 'ExpoRouterNativeLinkPreview' && viewName === 'LinkZoomTransitionSource') {
        return ({
          children,
          identifier,
          alignment,
        }: ComponentProps<typeof LinkZoomTransitionSource>) => (
          <View testID="zoom-source" nativeID={identifier} {...{ alignment }}>
            {children}
          </View>
        );
      }
      if (
        moduleName === 'ExpoRouterNativeLinkPreview' &&
        viewName === 'LinkZoomTransitionAlignmentRectDetector'
      ) {
        return ({
          children,
          identifier,
          disableForceFlatten,
          ...props
        }: ComponentProps<typeof LinkZoomTransitionAlignmentRectDetector> &
          ComponentProps<typeof View> & { disableForceFlatten?: boolean }) => (
          <View
            {...props}
            testID={disableForceFlatten ? 'zoom-target' : 'inactive-zoom-target'}
            nativeID={identifier}>
            {children}
          </View>
        );
      }
      return expo.requireNativeView(moduleName, viewName);
    },
  };
});

jest.mock('../../preview/native', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  // The adapter resolves its native views at module evaluation only in bridgeless mode.
  const bridgeless = Object.getOwnPropertyDescriptor(globalThis, 'RN$Bridgeless');
  Object.defineProperty(globalThis, 'RN$Bridgeless', { configurable: true, value: true });
  let native: typeof import('../../preview/native');
  try {
    native = jest.requireActual<typeof import('../../preview/native')>('../../preview/native');
  } finally {
    if (bridgeless) {
      Object.defineProperty(globalThis, 'RN$Bridgeless', bridgeless);
    } else {
      Reflect.deleteProperty(globalThis, 'RN$Bridgeless');
    }
  }
  return {
    ...native,
    LinkZoomTransitionEnabler: ({
      zoomTransitionSourceIdentifier,
    }: ComponentProps<typeof LinkZoomTransitionEnabler>) => (
      <View testID="zoom-enabler" nativeID={zoomTransitionSourceIdentifier} />
    ),
    NativeLinkPreview: jest.fn(({ children }: NativeLinkPreviewProps) => <View>{children}</View>),
    NativeLinkPreviewContent: ({ children }: NativeLinkPreviewContentProps) => (
      <View testID="preview-content">{children}</View>
    ),
  };
});

jest.mock('react-native-screens', () => {
  const actual = jest.requireActual<typeof import('react-native-screens')>('react-native-screens');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    ...actual,
    Tabs: {
      ...actual.Tabs,
      Host: ({ children, onTabSelected }: ComponentProps<typeof actual.Tabs.Host>) => (
        <View testID="native-tabs" {...{ onTabSelected }}>
          {children}
        </View>
      ),
      Screen: ({
        children,
        pointerEvents,
      }: ComponentProps<typeof actual.Tabs.Screen> & ComponentProps<typeof View>) => (
        <View accessibilityElementsHidden={pointerEvents === 'none'}>{children}</View>
      ),
    },
  };
});

const nativePreview = jest.mocked(NativeLinkPreview);

afterEach(() => {
  router.setTransitionMode('preload-only');
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('zooms from an accessible link and can reopen after returning to the same screen', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: function Home() {
      const [status, setStatus] = useState('Home');
      return (
        <>
          <Text>{status}</Text>
          <Button title="Mark home" onPress={() => setStatus('Marked home')} />
          <Link href="/detail" asChild>
            <Link.AppleZoom>
              <Pressable>
                <Text>Open detail</Text>
              </Pressable>
            </Link.AppleZoom>
          </Link>
        </>
      );
    },
    detail: function Detail() {
      const router = useRouter();
      return (
        <>
          <Text>Detail</Text>
          <Button title="Back" onPress={() => router.back()} />
        </>
      );
    },
  });

  await fireEvent.press(screen.getByRole('button', { name: 'Mark home' }));
  const sourceId: unknown = screen.getByTestId('zoom-source').props.nativeID;
  expect(sourceId).toEqual(expect.stringMatching(/.+/));
  await fireEvent.press(screen.getByRole('link', { name: 'Open detail' }));

  expect(screen.getByText('Detail')).toBeVisible();
  expect(screen.getByTestId('zoom-enabler')).toHaveProp('nativeID', sourceId);
  expect(screen.queryByTestId('zoom-target')).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('Marked home')).toBeVisible();
  await fireEvent.press(screen.getByRole('link', { name: 'Open detail' }));
  expect(screen.getByText('Detail')).toBeVisible();
  expect(screen.getByTestId('zoom-enabler')).toHaveProp('nativeID', sourceId);
  expect(warn).not.toHaveBeenCalled();
});

it('keeps the zoom source id out of the link href', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => (
      <Link href="/detail?size=large" asChild>
        <Link.AppleZoom>
          <Text>Open detail</Text>
        </Link.AppleZoom>
      </Link>
    ),
    detail: () => <Text>Detail</Text>,
  });

  const sourceId: unknown = screen.getByTestId('zoom-source').props.nativeID;
  expect(sourceId).toEqual(expect.stringMatching(/.+/));
  // The zoom source id travels as a private navigation option, so it never enters the href.
  const linkHref: unknown = screen.getByRole('link', { name: 'Open detail' }).props.href;
  expect(linkHref).toBe('/detail?size=large');
  expect(linkHref).not.toContain(INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME);
});

it('gives the pushed layout sole ownership of the zoom for a nested destination', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => (
      <Link href="/detail" asChild>
        <Link.AppleZoom>
          <Text>Open detail</Text>
        </Link.AppleZoom>
      </Link>
    ),
    'detail/_layout': () => (
      <View testID="detail-layout" style={{ flex: 1 }}>
        <Stack screenOptions={{ headerShown: false }} />
      </View>
    ),
    'detail/index': () => (
      <Link.AppleZoomTarget>
        <Text>Detail</Text>
      </Link.AppleZoomTarget>
    ),
  });

  const sourceId: unknown = screen.getByTestId('zoom-source').props.nativeID;
  expect(sourceId).toEqual(expect.stringMatching(/.+/));
  await fireEvent.press(screen.getByText('Open detail'));
  expect(screen.getByText('Detail')).toBeVisible();

  // Only the presented layout claims the zoom, so there is a single enabler. A nested navigator
  // never claims it a second time, and the one owner pairs the destination with the source.
  expect(screen.getAllByTestId('zoom-enabler')).toHaveLength(1);
  expect(screen.getByTestId('zoom-enabler')).toHaveProp('nativeID', sourceId);
  expect(screen.getByTestId('zoom-target')).toHaveProp('nativeID', sourceId);
});

it('zooms only the marked children when the caption opens the link', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => (
      <Link href="/detail" asChild>
        <Pressable>
          <Link.AppleZoom>
            <Text>Thumbnail</Text>
          </Link.AppleZoom>
          <Text>Caption</Text>
        </Pressable>
      </Link>
    ),
    detail: () => (
      <View>
        <Link.AppleZoomTarget>
          <Text>Photo</Text>
        </Link.AppleZoomTarget>
        <Text>Description</Text>
      </View>
    ),
  });

  const source = screen.getByTestId('zoom-source');
  const sourceId: unknown = source.props.nativeID;
  expect(sourceId).toEqual(expect.stringMatching(/.+/));
  expect(within(source).getByText('Thumbnail')).toBeVisible();
  expect(within(source).queryByText('Caption')).toBeNull();

  await fireEvent.press(screen.getByText('Caption'));

  const target = screen.getByTestId('zoom-target');
  expect(within(target).getByText('Photo')).toBeVisible();
  expect(within(target).queryByText('Description')).toBeNull();
  expect(screen.getByText('Description')).toBeVisible();
  expect(target).toHaveProp('nativeID', sourceId);
  expect(screen.getByTestId('zoom-enabler')).toHaveProp('nativeID', sourceId);

  await act(() => router.back());
  expect(screen.getByText('Thumbnail')).toBeVisible();
  expect(screen.getByText('Caption')).toBeVisible();
});

it('preserves AppleZoomTarget child state when dismissing to an existing screen', async () => {
  function Photo() {
    const [label, setLabel] = useState('Show photo');
    return <Button title={label} onPress={() => setLabel('Photo shown')} />;
  }

  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Link href="/detail">Open detail</Link>,
    detail: () => (
      <>
        <Link.AppleZoomTarget>
          <Photo />
        </Link.AppleZoomTarget>
        <Link href="/other" push>
          Open other
        </Link>
      </>
    ),
    other: () => (
      <Link href="/detail" dismissTo asChild>
        <Link.Trigger withAppleZoom>
          <Pressable>
            <Text>Dismiss to detail</Text>
          </Pressable>
        </Link.Trigger>
      </Link>
    ),
  });

  await fireEvent.press(screen.getByText('Open detail'));
  await fireEvent.press(screen.getByRole('button', { name: 'Show photo' }));
  expect(screen.getByRole('button', { name: 'Photo shown' })).toBeVisible();
  await fireEvent.press(screen.getByText('Open other'));
  await fireEvent.press(screen.getByText('Dismiss to detail'));

  expect(screen.getByRole('button', { name: 'Photo shown' })).toBeVisible();
  expect(screen.getByTestId('inactive-zoom-target')).toBeVisible();
  expect(screen.queryByTestId('zoom-target')).toBeNull();
  expect(screen.queryByTestId('zoom-enabler')).toBeNull();
});

it('preserves the original zoom source when dismissing to an existing zoomed screen', async () => {
  function Photo() {
    const [label, setLabel] = useState('Show photo');
    return <Button title={label} onPress={() => setLabel('Photo shown')} />;
  }

  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => (
      <Link href="/detail" asChild>
        <Link.Trigger withAppleZoom>
          <Pressable>
            <Text>Open detail</Text>
          </Pressable>
        </Link.Trigger>
      </Link>
    ),
    detail: () => (
      <>
        <Link.AppleZoomTarget>
          <Photo />
        </Link.AppleZoomTarget>
        <Link href="/other" push>
          Open other
        </Link>
      </>
    ),
    other: () => (
      <Link href="/detail" dismissTo asChild>
        <Link.Trigger withAppleZoom>
          <Pressable>
            <Text>Dismiss to detail</Text>
          </Pressable>
        </Link.Trigger>
      </Link>
    ),
  });

  const sourceId: unknown = screen.getByTestId('zoom-source').props.nativeID;
  expect(sourceId).toEqual(expect.stringMatching(/.+/));
  await fireEvent.press(screen.getByText('Open detail'));
  await fireEvent.press(screen.getByRole('button', { name: 'Show photo' }));
  await fireEvent.press(screen.getByText('Open other'));
  await fireEvent.press(screen.getByText('Dismiss to detail'));

  expect(screen.getByRole('button', { name: 'Photo shown' })).toBeVisible();
  expect(screen.getByTestId('zoom-target')).toHaveProp('nativeID', sourceId);
  expect(screen.getByTestId('zoom-enabler')).toHaveProp('nativeID', sourceId);
});

it('keeps the target interactive on a plain visit and measures it on a zoom visit', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => (
      <>
        <Link href="/detail">Open plain</Link>
        <Link href="/detail" asChild>
          <Link.AppleZoom>
            <Text>Open with zoom</Text>
          </Link.AppleZoom>
        </Link>
      </>
    ),
    detail: function Detail() {
      const [label, setLabel] = useState('Show photo');
      return (
        <Link.AppleZoomTarget>
          <Button title={label} onPress={() => setLabel('Photo shown')} />
        </Link.AppleZoomTarget>
      );
    },
  });

  const sourceId: unknown = screen.getByTestId('zoom-source').props.nativeID;
  expect(sourceId).toEqual(expect.stringMatching(/.+/));
  await fireEvent.press(screen.getByText('Open plain'));
  await fireEvent.press(screen.getByRole('button', { name: 'Show photo' }));
  expect(screen.getByRole('button', { name: 'Photo shown' })).toBeVisible();
  expect(screen.getByTestId('inactive-zoom-target')).toBeVisible();
  expect(screen.queryByTestId('zoom-target')).toBeNull();
  expect(screen.queryByTestId('zoom-enabler')).toBeNull();

  await act(() => router.back());
  await fireEvent.press(screen.getByText('Open with zoom'));
  const target = screen.getByTestId('zoom-target');
  expect(within(target).getByRole('button', { name: 'Show photo' })).toBeVisible();
  expect(target).toHaveProp('nativeID', sourceId);
  expect(screen.getByTestId('zoom-enabler')).toHaveProp('nativeID', sourceId);
  expect(warn).not.toHaveBeenCalled();
});

it('passes the updated alignment rectangle from the same source', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: function Home() {
      const [alignment, setAlignment] = useState({ x: 21, y: 37, width: 140, height: 90 });
      return (
        <>
          <Button
            title="Change alignment"
            onPress={() => setAlignment({ x: 12, y: 48, width: 160, height: 100 })}
          />
          <Link href="/detail" asChild>
            <Link.AppleZoom alignmentRect={alignment}>
              <Text>Open detail</Text>
            </Link.AppleZoom>
          </Link>
        </>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  const source = screen.getByTestId('zoom-source');
  const sourceId: unknown = source.props.nativeID;
  expect(sourceId).toEqual(expect.stringMatching(/.+/));
  expect(source).toHaveProp('alignment', { x: 21, y: 37, width: 140, height: 90 });

  await fireEvent.press(screen.getByText('Open detail'));
  expect(screen.getByText('Detail')).toBeVisible();
  expect(screen.getByTestId('zoom-enabler')).toHaveProp('nativeID', sourceId);
  expect(screen.queryByTestId('zoom-target')).toBeNull();

  await act(() => router.back());
  await fireEvent.press(screen.getByRole('button', { name: 'Change alignment' }));
  expect(screen.getByTestId('zoom-source')).toHaveProp('nativeID', sourceId);
  expect(screen.getByTestId('zoom-source')).toHaveProp('alignment', {
    x: 12,
    y: 48,
    width: 160,
    height: 100,
  });

  await fireEvent.press(screen.getByText('Open detail'));
  expect(screen.getByText('Detail')).toBeVisible();
  expect(screen.getByTestId('zoom-enabler')).toHaveProp('nativeID', sourceId);
});

it('pairs the same destination with the link that opened it', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => (
      <>
        <View testID="first-link">
          <Link href="/detail" asChild>
            <Link.AppleZoom>
              <Text>First source</Text>
            </Link.AppleZoom>
          </Link>
        </View>
        <View testID="second-link">
          <Link href="/detail" asChild>
            <Link.AppleZoom>
              <Text>Second source</Text>
            </Link.AppleZoom>
          </Link>
        </View>
      </>
    ),
    detail: () => (
      <Link.AppleZoomTarget>
        <Text>Detail</Text>
      </Link.AppleZoomTarget>
    ),
  });

  const firstSource = within(screen.getByTestId('first-link')).getByTestId('zoom-source');
  const secondSource = within(screen.getByTestId('second-link')).getByTestId('zoom-source');
  const firstId: unknown = firstSource.props.nativeID;
  const secondId: unknown = secondSource.props.nativeID;
  expect(firstId).toEqual(expect.stringMatching(/.+/));
  expect(secondId).toEqual(expect.stringMatching(/.+/));
  expect(secondId).not.toBe(firstId);

  await fireEvent.press(screen.getByText('First source'));
  expect(screen.getByText('Detail')).toBeVisible();
  expect(screen.getByTestId('zoom-target')).toHaveProp('nativeID', firstId);
  expect(screen.getByTestId('zoom-enabler')).toHaveProp('nativeID', firstId);

  await act(() => router.back());
  await fireEvent.press(screen.getByText('Second source'));
  expect(screen.getByText('Detail')).toBeVisible();
  expect(screen.getByTestId('zoom-target')).toHaveProp('nativeID', secondId);
  expect(screen.getByTestId('zoom-enabler')).toHaveProp('nativeID', secondId);

  await act(() => router.back());
  expect(screen.getByText('First source')).toBeVisible();
  expect(screen.getByText('Second source')).toBeVisible();
});

it('removes zoom when its source unmounts and restores it when the source returns', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: function Home() {
      const [showSource, setShowSource] = useState(true);
      return (
        <>
          <Button title="Toggle source" onPress={() => setShowSource((shown) => !shown)} />
          <Link href="/detail" asChild>
            <Pressable>
              <Text>Open detail</Text>
              {showSource && (
                <Link.AppleZoom>
                  <Text>Thumbnail</Text>
                </Link.AppleZoom>
              )}
            </Pressable>
          </Link>
        </>
      );
    },
    detail: () => (
      <Link.AppleZoomTarget>
        <Text>Detail</Text>
      </Link.AppleZoomTarget>
    ),
  });

  const firstId: unknown = screen.getByTestId('zoom-source').props.nativeID;
  expect(firstId).toEqual(expect.stringMatching(/.+/));
  await fireEvent.press(screen.getByText('Open detail'));
  expect(screen.getByText('Detail')).toBeVisible();
  expect(screen.getByTestId('zoom-target')).toHaveProp('nativeID', firstId);
  expect(screen.getByTestId('zoom-enabler')).toHaveProp('nativeID', firstId);

  await act(() => router.back());
  await fireEvent.press(screen.getByRole('button', { name: 'Toggle source' }));
  expect(screen.queryByText('Thumbnail')).toBeNull();
  await fireEvent.press(screen.getByText('Open detail'));
  expect(screen.getByText('Detail')).toBeVisible();
  expect(screen.queryByTestId('zoom-target')).toBeNull();
  expect(screen.queryByTestId('zoom-enabler')).toBeNull();

  await act(() => router.back());
  await fireEvent.press(screen.getByRole('button', { name: 'Toggle source' }));
  expect(screen.getByText('Thumbnail')).toBeVisible();
  const restoredId: unknown = screen.getByTestId('zoom-source').props.nativeID;
  expect(restoredId).toEqual(expect.stringMatching(/.+/));
  await fireEvent.press(screen.getByText('Open detail'));
  expect(screen.getByText('Detail')).toBeVisible();
  expect(screen.getByTestId('zoom-target')).toHaveProp('nativeID', restoredId);
  expect(screen.getByTestId('zoom-enabler')).toHaveProp('nativeID', restoredId);
});

it('requires a Link around a zoom source', async () => {
  await expect(
    renderRouter({
      index: () => (
        <Link.AppleZoom>
          <Text>Thumbnail</Text>
        </Link.AppleZoom>
      ),
    })
  ).rejects.toThrow(
    new Error('[expo-router] Link.ZoomTransitionSource must be used within a Link')
  );
});

it('requires asChild on a Link with a zoom source', async () => {
  await expect(
    renderRouter({
      index: () => (
        <Link href="/detail">
          <Link.AppleZoom>
            <Text>Open detail</Text>
          </Link.AppleZoom>
        </Link>
      ),
      detail: () => <Text>Detail</Text>,
    })
  ).rejects.toThrow(
    new Error('[expo-router] Link must be used with `asChild` prop to enable zoom transitions.')
  );
});

it('rejects a zoom source for an external link', async () => {
  await expect(
    renderRouter({
      index: () => (
        <Link href="https://example.com/photo" asChild>
          <Link.AppleZoom>
            <Text>Open photo</Text>
          </Link.AppleZoom>
        </Link>
      ),
    })
  ).rejects.toThrow(
    new Error('[expo-router] Zoom transitions can only be used with internal links.')
  );
});

it('rejects two sibling zoom sources in one link', async () => {
  await expect(
    renderRouter({
      index: () => (
        <Link href="/detail" asChild>
          <Pressable>
            <Link.AppleZoom>
              <Text>First source</Text>
            </Link.AppleZoom>
            <Link.AppleZoom>
              <Text>Second source</Text>
            </Link.AppleZoom>
          </Pressable>
        </Link>
      ),
      detail: () => <Text>Detail</Text>,
    })
  ).rejects.toThrow(
    new Error(
      '[expo-router] Only one Link.ZoomTransitionSource can be used within a single Link component.'
    )
  );
});

it('warns and hides multiple source children until they share a container', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: function Home() {
      const [grouped, setGrouped] = useState(false);
      return (
        <>
          <Button title="Group source children" onPress={() => setGrouped(true)} />
          <Link href="/detail" asChild>
            {grouped && (
              <Link.AppleZoom>
                <Pressable>
                  <Text>Thumbnail</Text>
                  <Text>Caption</Text>
                </Pressable>
              </Link.AppleZoom>
            )}
            {!grouped && (
              <Link.AppleZoom>
                <Text>Thumbnail</Text>
                <Text>Caption</Text>
              </Link.AppleZoom>
            )}
          </Link>
        </>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledWith(
    '[expo-router] Link.ZoomTransitionSource only accepts a single child component. Please wrap multiple children in a View or another container component.'
  );
  expect(screen.queryByText('Thumbnail')).toBeNull();
  expect(screen.queryByText('Caption')).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: 'Group source children' }));
  expect(screen.getByText('Thumbnail')).toBeVisible();
  expect(screen.getByText('Caption')).toBeVisible();
  expect(warn).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByText('Caption'));
  expect(screen.getByText('Detail')).toBeVisible();
});

it('warns and hides multiple target children until they share a container', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => (
      <Link href="/detail" asChild>
        <Link.AppleZoom>
          <Text>Open detail</Text>
        </Link.AppleZoom>
      </Link>
    ),
    detail: function Detail() {
      const [grouped, setGrouped] = useState(false);
      return (
        <>
          <Button title="Group target children" onPress={() => setGrouped(true)} />
          {grouped && (
            <Link.AppleZoomTarget>
              <View>
                <Text>Photo</Text>
                <Text>Caption</Text>
              </View>
            </Link.AppleZoomTarget>
          )}
          {!grouped && (
            <Link.AppleZoomTarget>
              <Text>Photo</Text>
              <Text>Caption</Text>
            </Link.AppleZoomTarget>
          )}
        </>
      );
    },
  });

  const sourceId: unknown = screen.getByTestId('zoom-source').props.nativeID;
  expect(sourceId).toEqual(expect.stringMatching(/.+/));
  await fireEvent.press(screen.getByText('Open detail'));
  expect(warn).toHaveBeenCalledWith(
    '[expo-router] Link.AppleZoomTarget only accepts a single child component. Please wrap multiple children in a View or another container component.'
  );
  expect(screen.queryByText('Photo')).toBeNull();
  expect(screen.queryByText('Caption')).toBeNull();
  expect(screen.queryByTestId('zoom-target')).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: 'Group target children' }));
  const target = screen.getByTestId('zoom-target');
  expect(within(target).getByText('Photo')).toBeVisible();
  expect(within(target).getByText('Caption')).toBeVisible();
  expect(target).toHaveProp('nativeID', sourceId);
});

it('opens a JavaScript tab without measuring a zoom target', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="index" options={{ tabBarLabel: 'Home tab' }} />
        <Tabs.Screen name="detail" options={{ tabBarLabel: 'Detail tab' }} />
      </Tabs>
    ),
    index: () => (
      <Link href="/detail" asChild>
        <Link.AppleZoom>
          <Text>Open detail</Text>
        </Link.AppleZoom>
      </Link>
    ),
    detail: () => (
      <Link.AppleZoomTarget>
        <Text>Detail photo</Text>
      </Link.AppleZoomTarget>
    ),
  });

  await fireEvent.press(screen.getByText('Open detail'));
  expect(screen.getByText('Detail photo')).toBeVisible();
  expect(screen.queryByTestId('zoom-target')).toBeNull();
  expect(screen.queryByTestId('zoom-enabler')).toBeNull();

  await fireEvent.press(screen.getByText('Home tab'));
  expect(screen.getByText('Open detail')).toBeVisible();
  await fireEvent.press(screen.getByText('Open detail'));
  expect(screen.getByText('Detail photo')).toBeVisible();
  expect(screen.queryByTestId('zoom-target')).toBeNull();
  expect(screen.queryByTestId('zoom-enabler')).toBeNull();
});

it('passes updated path and query parameters from an object href to a dynamic zoom destination', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: function Home() {
      const [id, setId] = useState('42');
      return (
        <>
          <Button title="Select photo 43" onPress={() => setId('43')} />
          <Link href={{ pathname: '/photo/[id]', params: { id, width: '140' } }} asChild>
            <Link.AppleZoom>
              <Text>Open photo</Text>
            </Link.AppleZoom>
          </Link>
        </>
      );
    },
    'photo/[id]': function Photo() {
      const { id, width } = useLocalSearchParams();
      return (
        <Text>
          Photo {id}, width {width}
        </Text>
      );
    },
  });

  const sourceId: unknown = screen.getByTestId('zoom-source').props.nativeID;
  expect(sourceId).toEqual(expect.stringMatching(/.+/));
  await fireEvent.press(screen.getByText('Open photo'));
  expect(screen.getByText('Photo 42, width 140')).toBeVisible();
  expect(screen.getByTestId('zoom-enabler')).toHaveProp('nativeID', sourceId);

  await act(() => router.back());
  await fireEvent.press(screen.getByRole('button', { name: 'Select photo 43' }));
  expect(screen.getByTestId('zoom-source')).toHaveProp('nativeID', sourceId);
  await fireEvent.press(screen.getByText('Open photo'));
  expect(screen.getByText('Photo 43, width 140')).toBeVisible();
  expect(screen.getByTestId('zoom-enabler')).toHaveProp('nativeID', sourceId);
});

it('warns and uses the standard transition when a preview opens a non-modal screen', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => (
      <Link href="/detail" asChild>
        <Link.Trigger>
          <Link.AppleZoom>
            <Text>Open detail</Text>
          </Link.AppleZoom>
        </Link.Trigger>
        <Link.Preview />
      </Link>
    ),
    detail: () => <Text>Detail</Text>,
  });

  // The first argument is the latest render's props. The last path entry is the previewed screen.
  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());
  expect(within(screen.getByTestId('preview-content')).getByText('Detail')).toBeVisible();
  await waitFor(() => {
    expect(nativePreview.mock.lastCall?.[0].previewActivationPath?.path.at(-1)?.key).toEqual(
      expect.stringMatching(/.+/)
    );
  });
  const screenId = nativePreview.mock.lastCall?.[0].previewActivationPath?.path.at(-1)?.key;
  await act(() =>
    nativePreview.mock.lastCall?.[0].onPreviewTapped?.({ nativeEvent: { screenId } })
  );
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());

  expect(screen.getByText('Detail')).toBeVisible();
  expect(screen.queryByTestId('zoom-enabler')).toBeNull();
  expect(warn).toHaveBeenCalledWith(
    '[expo-router] Zoom transition with link preview is only supported for screens presented modally. Please set the screen presentation to "fullScreenModal" or another modal presentation style.'
  );

  await act(() => router.back());
  expect(screen.getByText('Open detail')).toBeVisible();
});

it('pairs a modal opened from a preview with its zoom source', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => (
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="detail" options={{ presentation: 'fullScreenModal' }} />
      </Stack>
    ),
    index: () => (
      <Link href="/detail" asChild>
        <Link.Trigger>
          <Link.AppleZoom>
            <Text>Open detail</Text>
          </Link.AppleZoom>
        </Link.Trigger>
        <Link.Preview />
      </Link>
    ),
    detail: () => <Text>Modal detail</Text>,
  });

  const sourceId: unknown = screen.getByTestId('zoom-source').props.nativeID;
  expect(sourceId).toEqual(expect.stringMatching(/.+/));
  // The first argument is the latest render's props. The last path entry is the previewed screen.
  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());
  expect(within(screen.getByTestId('preview-content')).getByText('Modal detail')).toBeVisible();
  await waitFor(() => {
    expect(nativePreview.mock.lastCall?.[0].previewActivationPath?.path.at(-1)?.key).toEqual(
      expect.stringMatching(/.+/)
    );
  });
  const screenId = nativePreview.mock.lastCall?.[0].previewActivationPath?.path.at(-1)?.key;
  await act(() =>
    nativePreview.mock.lastCall?.[0].onPreviewTapped?.({ nativeEvent: { screenId } })
  );
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());

  expect(screen.getByText('Modal detail')).toBeVisible();
  expect(screen.getByTestId('zoom-enabler')).toHaveProp('nativeID', sourceId);
  expect(warn).not.toHaveBeenCalled();

  await act(() => router.back());
  expect(screen.getByText('Open detail')).toBeVisible();
});

const crossTabZoomWarning =
  'Apple Zoom requires the source and destination to be in the same native tab. Use a standard Link to switch tabs.';

it('does not warn when a zoom link navigates within the focused native tab', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => (
      <NativeTabs>
        <NativeTabs.Trigger name="index" />
        <NativeTabs.Trigger name="detail" />
      </NativeTabs>
    ),
    index: function Home() {
      const { panel } = useLocalSearchParams();
      return (
        <>
          <Text>{panel ?? 'Home'}</Text>
          <Link href="/?panel=notes" asChild>
            <Link.AppleZoom>
              <Text>Open notes</Text>
            </Link.AppleZoom>
          </Link>
          <Link href="/?panel=replace" replace asChild>
            <Link.AppleZoom>
              <Text>Replace notes</Text>
            </Link.AppleZoom>
          </Link>
          <Link href="/?panel=dismiss" dismissTo asChild>
            <Link.AppleZoom>
              <Text>Dismiss to notes</Text>
            </Link.AppleZoom>
          </Link>
        </>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  await fireEvent.press(screen.getByText('Open notes'));

  expect(screen.getByText('notes')).toBeVisible();
  await fireEvent.press(screen.getByText('Replace notes'));
  expect(screen.getByText('replace')).toBeVisible();
  await fireEvent.press(screen.getByText('Dismiss to notes'));
  expect(screen.getByText('dismiss')).toBeVisible();
  expect(warn).not.toHaveBeenCalledWith(crossTabZoomWarning);
});

it('warns and drops zoom parameters when a zoom link selects a native tab', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => (
      <NativeTabs>
        <NativeTabs.Trigger name="index" />
        <NativeTabs.Trigger name="detail" />
      </NativeTabs>
    ),
    index: () => (
      <>
        <Link href="/detail?panel=notes">Open plain</Link>
        <Link href="/detail?panel=notes" asChild>
          <Link.AppleZoom>
            <Text>Open with zoom</Text>
          </Link.AppleZoom>
        </Link>
      </>
    ),
    detail: function Detail() {
      const params = useLocalSearchParams();
      return (
        <Link.AppleZoomTarget>
          <Text>{JSON.stringify(params)}</Text>
        </Link.AppleZoomTarget>
      );
    },
  });

  await fireEvent.press(screen.getByText('Open plain'));
  expect(screen.getByText('{"panel":"notes"}')).toBeVisible();
  expect(screen.queryByText('Open with zoom')).toBeNull();
  expect(warn).not.toHaveBeenCalled();

  await fireEvent(screen.getByTestId('native-tabs'), 'tabSelected', {
    nativeEvent: { selectedScreenKey: 'index', provenance: 0, actionOrigin: 'user' },
  });
  expect(screen.getByText('Open with zoom')).toBeVisible();
  await fireEvent.press(screen.getByText('Open with zoom'));
  expect(screen.getByText('{"panel":"notes"}')).toBeVisible();
  expect(screen.queryByText('Open with zoom')).toBeNull();
  expect(screen.queryByTestId('zoom-target')).toBeNull();
  expect(screen.queryByTestId('zoom-enabler')).toBeNull();
  expect(warn).toHaveBeenCalledWith(crossTabZoomWarning);

  await fireEvent(screen.getByTestId('native-tabs'), 'tabSelected', {
    nativeEvent: { selectedScreenKey: 'index', provenance: 0, actionOrigin: 'user' },
  });
  expect(screen.getByText('Open with zoom')).toBeVisible();
});

it('warns once when a zoom link switches to a nested native tab', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter(
    {
      _layout: () => (
        <NativeTabs>
          <NativeTabs.Trigger name="index" />
          <NativeTabs.Trigger name="other" />
        </NativeTabs>
      ),
      index: () => (
        <Link href="/other/detail" asChild>
          <Link.AppleZoom>
            <Text>Open detail</Text>
          </Link.AppleZoom>
        </Link>
      ),
      'other/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
      'other/detail': () => <Text>Nested detail</Text>,
    },
    { wrapper: StrictMode }
  );

  await fireEvent.press(screen.getByText('Open detail'));

  expect(screen.getByText('Nested detail')).toBeVisible();
  expect(screen.queryByTestId('zoom-enabler')).toBeNull();
  expect(warn.mock.calls.filter(([value]) => value === crossTabZoomWarning)).toEqual([
    [crossTabZoomWarning],
  ]);
});

it('warns once when a zoom link switches native tabs with replace', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => (
      <NativeTabs>
        <NativeTabs.Trigger name="index" />
        <NativeTabs.Trigger name="other" />
      </NativeTabs>
    ),
    index: () => (
      <Link href="/other/detail" replace asChild>
        <Link.AppleZoom>
          <Text>Open detail</Text>
        </Link.AppleZoom>
      </Link>
    ),
    'other/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
    'other/detail': () => <Text>Nested detail</Text>,
  });

  await fireEvent.press(screen.getByText('Open detail'));

  expect(screen.getByText('Nested detail')).toBeVisible();
  expect(screen.queryByTestId('zoom-enabler')).toBeNull();
  expect(warn.mock.calls.filter(([value]) => value === crossTabZoomWarning)).toEqual([
    [crossTabZoomWarning],
  ]);
});

it('warns once when a zoom link switches native tabs with dismissTo', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => (
      <NativeTabs>
        <NativeTabs.Trigger name="index" />
        <NativeTabs.Trigger name="other" />
      </NativeTabs>
    ),
    index: () => (
      <Link href="/other/detail" dismissTo asChild>
        <Link.AppleZoom>
          <Text>Open detail</Text>
        </Link.AppleZoom>
      </Link>
    ),
    'other/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
    'other/detail': () => <Text>Nested detail</Text>,
  });

  await fireEvent.press(screen.getByText('Open detail'));

  expect(screen.getByText('Nested detail')).toBeVisible();
  expect(screen.queryByTestId('zoom-enabler')).toBeNull();
  expect(warn.mock.calls.filter(([value]) => value === crossTabZoomWarning)).toEqual([
    [crossTabZoomWarning],
  ]);
});

it('does not warn when React replays a same-tab zoom link after a suspended transition', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const committedPathnames: string[] = [];
  const { promise: slow, resolve: resolveSlow } = Promise.withResolvers<string>();
  function SlowContent() {
    return <Text>{use(slow)}</Text>;
  }
  function Pending() {
    const pathname = usePathname();
    useLayoutEffect(() => {
      committedPathnames.push(pathname);
    }, [pathname]);
    return pathname === '/slow' && <SlowContent />;
  }

  await renderRouter({
    _layout: () => (
      <Suspense fallback={<Text>Fallback</Text>}>
        <NativeTabs>
          <NativeTabs.Trigger name="index" />
          <NativeTabs.Trigger name="slow" />
        </NativeTabs>
        <Pending />
      </Suspense>
    ),
    index: () => (
      <Link href="/?panel=notes" asChild>
        <Link.AppleZoom>
          <Text>Open notes</Text>
        </Link.AppleZoom>
      </Link>
    ),
    slow: () => <Text>Slow screen</Text>,
  });

  await act(() => router.push('/slow', { inTransition: true }));
  expect(screen).toHavePathname('/');
  await fireEvent.press(screen.getByText('Open notes'));
  expect(screen).toHavePathnameWithParams('/?panel=notes');
  expect(warn.mock.calls.filter(([value]) => value === crossTabZoomWarning)).toEqual([]);
  await act(async () => resolveSlow('Slow content'));
  expect(screen).toHavePathnameWithParams('/?panel=notes');
  expect(committedPathnames).toEqual(['/']);
  expect(warn.mock.calls.filter(([value]) => value === crossTabZoomWarning)).toEqual([]);
});

it('warns once per zoom link press when React replays navigation after a suspended transition', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const { promise: slow, resolve: resolveSlow } = Promise.withResolvers<string>();
  function SlowContent() {
    return <Text>{use(slow)}</Text>;
  }
  function Pending() {
    return usePathname() === '/slow' && <SlowContent />;
  }

  await renderRouter(
    {
      _layout: () => (
        <Suspense fallback={<Text>Fallback</Text>}>
          <NativeTabs>
            <NativeTabs.Trigger name="index" />
            <NativeTabs.Trigger name="slow" />
            <NativeTabs.Trigger name="other" />
          </NativeTabs>
          <Pending />
        </Suspense>
      ),
      index: () => (
        <Link href="/other" asChild>
          <Link.AppleZoom>
            <Text>Open other</Text>
          </Link.AppleZoom>
        </Link>
      ),
      slow: () => <Text>Slow screen</Text>,
      other: () => (
        <Link.AppleZoomTarget>
          <Text>Other screen</Text>
        </Link.AppleZoomTarget>
      ),
    },
    { wrapper: StrictMode }
  );

  await act(() => router.push('/slow', { inTransition: true }));
  expect(screen).toHavePathname('/');
  await fireEvent.press(screen.getByText('Open other'));
  expect(screen).toHavePathname('/other');
  expect(screen.queryByTestId('zoom-enabler')).toBeNull();
  expect(warn.mock.calls.filter(([value]) => value === crossTabZoomWarning)).toEqual([
    [crossTabZoomWarning],
  ]);

  await act(async () => resolveSlow('Slow content'));
  expect(screen).toHavePathname('/other');
  expect(warn.mock.calls.filter(([value]) => value === crossTabZoomWarning)).toEqual([
    [crossTabZoomWarning],
  ]);

  await fireEvent(screen.getByTestId('native-tabs'), 'tabSelected', {
    nativeEvent: { selectedScreenKey: 'index', provenance: 0, actionOrigin: 'user' },
  });
  await fireEvent.press(screen.getByText('Open other'));
  expect(screen).toHavePathname('/other');
  expect(warn.mock.calls.filter(([value]) => value === crossTabZoomWarning)).toEqual([
    [crossTabZoomWarning],
    [crossTabZoomWarning],
  ]);
});

it('does not warn for a zoom link to the committed tab in always mode', async () => {
  router.setTransitionMode('always');
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const committedPathnames: string[] = [];
  const { promise: slow, resolve: resolveSlow } = Promise.withResolvers<string>();
  function SlowContent() {
    return <Text>{use(slow)}</Text>;
  }
  function Pending() {
    const pathname = usePathname();
    useLayoutEffect(() => {
      committedPathnames.push(pathname);
    }, [pathname]);
    return pathname === '/slow' && <SlowContent />;
  }

  await renderRouter({
    _layout: () => (
      <Suspense fallback={<Text>Fallback</Text>}>
        <NativeTabs>
          <NativeTabs.Trigger name="index" />
          <NativeTabs.Trigger name="slow" />
        </NativeTabs>
        <Pending />
      </Suspense>
    ),
    index: () => (
      <Link href="/?panel=notes" asChild>
        <Link.AppleZoom>
          <Text>Open Home notes</Text>
        </Link.AppleZoom>
      </Link>
    ),
    slow: () => <Text>Slow screen</Text>,
  });

  await act(() => router.push('/slow'));
  expect(committedPathnames).toEqual(['/']);
  await fireEvent.press(screen.getByText('Open Home notes'));
  await act(async () => resolveSlow('Slow content'));

  expect(screen).toHavePathnameWithParams('/?panel=notes');
  expect(committedPathnames).toEqual(['/']);
  expect(warn.mock.calls.filter(([value]) => value === crossTabZoomWarning)).toEqual([]);
});

it('warns for a zoom link to the suspended tab when it commits in always mode', async () => {
  router.setTransitionMode('always');
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const committedPathnames: string[] = [];
  const { promise: slow, resolve: resolveSlow } = Promise.withResolvers<string>();
  function SlowContent() {
    return <Text>{use(slow)}</Text>;
  }
  function Pending() {
    const pathname = usePathname();
    useLayoutEffect(() => {
      committedPathnames.push(pathname);
    }, [pathname]);
    return pathname === '/slow' && <SlowContent />;
  }

  await renderRouter({
    _layout: () => (
      <Suspense fallback={<Text>Fallback</Text>}>
        <NativeTabs>
          <NativeTabs.Trigger name="index" />
          <NativeTabs.Trigger name="slow" />
        </NativeTabs>
        <Pending />
      </Suspense>
    ),
    index: () => (
      <Link href="/slow?panel=notes" asChild>
        <Link.AppleZoom>
          <Text>Open Slow notes</Text>
        </Link.AppleZoom>
      </Link>
    ),
    slow: () => <Text>Slow screen</Text>,
  });

  await act(() => router.push('/slow'));
  await fireEvent.press(screen.getByText('Open Slow notes'));
  expect(committedPathnames).toEqual(['/']);
  expect(warn.mock.calls.filter(([value]) => value === crossTabZoomWarning)).toEqual([]);
  await act(async () => resolveSlow('Slow content'));

  expect(screen).toHavePathnameWithParams('/slow?panel=notes');
  expect(committedPathnames).toEqual(['/', '/slow']);
  expect(warn.mock.calls.filter(([value]) => value === crossTabZoomWarning)).toEqual([
    [crossTabZoomWarning],
  ]);
});

it('warns when a zoom link commits a suspended tab through its mounted stack', async () => {
  router.setTransitionMode('always');
  const emit = jest.spyOn(internalNavigationEvents, 'emit');
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const committedPathnames: string[] = [];
  const { promise: slow, resolve: resolveSlow } = Promise.withResolvers<string>();
  let suspendSlow = false;

  function Pending() {
    const pathname = usePathname();
    useLayoutEffect(() => {
      committedPathnames.push(pathname);
    }, [pathname]);
    if (suspendSlow && pathname.startsWith('/slow')) {
      use(slow);
    }
    return null;
  }

  await renderRouter(
    {
      _layout: () => (
        <Suspense fallback={<Text>Fallback</Text>}>
          <NativeTabs>
            <NativeTabs.Trigger name="index" />
            <NativeTabs.Trigger name="slow" />
          </NativeTabs>
          <Pending />
        </Suspense>
      ),
      index: () => (
        <Link href="/slow/detail" asChild>
          <Link.AppleZoom>
            <Text>Open Slow detail</Text>
          </Link.AppleZoom>
        </Link>
      ),
      'slow/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
      'slow/index': () => <Text>Slow screen</Text>,
      'slow/detail': () => <Text>Slow detail</Text>,
    },
    { initialUrl: '/slow' }
  );

  expect(screen.getByText('Slow screen')).toBeVisible();
  await act(() => router.navigate('/'));
  const sourceId: unknown = screen.getByTestId('zoom-source').props.nativeID;
  expect(sourceId).toEqual(expect.stringMatching(/.+/));

  suspendSlow = true;
  await act(() => router.push('/slow'));
  await fireEvent.press(screen.getByText('Open Slow detail'));
  expect(committedPathnames).toEqual(['/slow', '/']);
  expect(warn).not.toHaveBeenCalledWith(crossTabZoomWarning);

  await act(async () => resolveSlow('Ready'));

  expect(screen.getByText('Slow detail')).toBeVisible();
  expect(screen.getByTestId('zoom-enabler')).toHaveProp('nativeID', sourceId);
  expect(committedPathnames).toEqual(['/slow', '/', '/slow/detail']);
  expect(emit).toHaveBeenCalledWith(
    'actionDispatched',
    expect.objectContaining({
      payload: expect.objectContaining({
        name: 'detail',
        __internal__zoomTransitionSourceId: sourceId,
      }),
    })
  );
  expect(warn.mock.calls.filter(([value]) => value === crossTabZoomWarning)).toEqual([
    [crossTabZoomWarning],
  ]);
});

it('does not warn when a batched zoom action never commits its destination tab', async () => {
  router.setTransitionMode('always');
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const committedPathnames: string[] = [];

  function TrackPathname() {
    const pathname = usePathname();
    useLayoutEffect(() => {
      committedPathnames.push(pathname);
    }, [pathname]);
    return null;
  }

  await renderRouter({
    _layout: () => (
      <>
        <NativeTabs>
          <NativeTabs.Trigger name="index" />
          <NativeTabs.Trigger name="other" />
        </NativeTabs>
        <TrackPathname />
      </>
    ),
    index: () => (
      <Link href="/other" asChild>
        <Link.AppleZoom>
          <Text>Open other</Text>
        </Link.AppleZoom>
      </Link>
    ),
    other: () => <Text>Other screen</Text>,
  });

  await act(async () => {
    await fireEvent.press(screen.getByText('Open other'));
    router.navigate('/?panel=notes');
  });

  expect(screen).toHavePathnameWithParams('/?panel=notes');
  expect(committedPathnames).toEqual(['/']);
  expect(warn).not.toHaveBeenCalledWith(crossTabZoomWarning);
});

it('warns when an urgent zoom link commits while native tabs are suspended', async () => {
  router.setTransitionMode('never');
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const committedPathnames: string[] = [];
  const { promise: slow, resolve: resolveSlow } = Promise.withResolvers<string>();

  function TrackPathname() {
    const pathname = usePathname();
    useLayoutEffect(() => {
      committedPathnames.push(pathname);
    }, [pathname]);
    return null;
  }

  function Pending() {
    if (usePathname() === '/slow') {
      use(slow);
    }
    return null;
  }

  await renderRouter({
    _layout: () => (
      <>
        <TrackPathname />
        <Suspense fallback={<Text>Fallback</Text>}>
          <NativeTabs>
            <NativeTabs.Trigger name="index" />
            <NativeTabs.Trigger name="slow" />
          </NativeTabs>
          <Pending />
        </Suspense>
      </>
    ),
    index: () => (
      <Link href="/slow" asChild>
        <Link.AppleZoom>
          <Text>Open Slow</Text>
        </Link.AppleZoom>
      </Link>
    ),
    slow: () => <Text>Slow screen</Text>,
  });

  await fireEvent.press(screen.getByText('Open Slow'));
  expect(screen.getByText('Fallback')).toBeVisible();
  expect(committedPathnames).toEqual(['/', '/slow']);
  expect(warn.mock.calls.filter(([value]) => value === crossTabZoomWarning)).toEqual([
    [crossTabZoomWarning],
  ]);

  await act(async () => resolveSlow('Slow screen'));
  expect(screen.getByText('Slow screen')).toBeVisible();
  expect(warn.mock.calls.filter(([value]) => value === crossTabZoomWarning)).toEqual([
    [crossTabZoomWarning],
  ]);
});

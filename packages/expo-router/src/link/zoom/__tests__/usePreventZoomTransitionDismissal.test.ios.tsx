import { type ComponentProps, useState } from 'react';
import { Button, Pressable, Text } from 'react-native';
import { ScreenStackItem } from 'react-native-screens';

import {
  Link,
  Stack,
  useIsPreview,
  useNavigation,
  usePreventZoomTransitionDismissal,
  useRouter,
} from '../../../index';
import { IsFocusedContext } from '../../../react-navigation/core/useIsFocused';
import {
  NavigationContext,
  NavigationRouteContext,
  type NavigationProp,
  type ParamListBase,
} from '../../../react-navigation/native';
import { type Route } from '../../../react-navigation/routers';
import { act, fireEvent, renderRouter, screen, within } from '../../../testing-library';
import {
  LinkZoomTransitionEnabler,
  NativeLinkPreview,
  type NativeLinkPreviewContentProps,
  type NativeLinkPreviewProps,
} from '../../preview/native';
import { type DismissalBoundsRect, ZoomTransitionTargetContext } from '../zoom-transition-context';

jest.mock('../../preview/native', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const native = jest.requireActual<typeof import('../../preview/native')>('../../preview/native');
  return {
    ...native,
    LinkZoomTransitionSource: jest.fn(
      ({ children }: ComponentProps<typeof native.LinkZoomTransitionSource>) => (
        <View>{children}</View>
      )
    ),
    LinkZoomTransitionEnabler: jest.fn(
      (_props: ComponentProps<typeof native.LinkZoomTransitionEnabler>) => null
    ),
    NativeLinkPreview: jest.fn(({ children }: NativeLinkPreviewProps) => <View>{children}</View>),
    NativeLinkPreviewContent: jest.fn(({ children }: NativeLinkPreviewContentProps) => (
      <View testID="preview-content">{children}</View>
    )),
  };
});

jest.mock('react-native-screens', () => {
  const screens = jest.requireActual<typeof import('react-native-screens')>('react-native-screens');
  return {
    ...screens,
    ScreenStackItem: jest.fn((props: ComponentProps<typeof screens.ScreenStackItem>) => (
      <screens.ScreenStackItem {...props} />
    )),
  };
});

const nativeEnabler = jest.mocked(LinkZoomTransitionEnabler);
const nativePreview = jest.mocked(NativeLinkPreview);
const nativeStackItem = jest.mocked(ScreenStackItem);

afterEach(() => {
  nativeEnabler.mockClear();
  nativePreview.mockClear();
  nativeStackItem.mockClear();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it.skip('applies dismissal bounds on the first zoom visit', async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen
          name="detail"
          options={{ gestureEnabled: true, unstable_nativeProps: { testID: 'detail-stack-item' } }}
        />
      </Stack>
    ),
    index: () => (
      <Link href="/detail" asChild>
        <Link.AppleZoom>
          <Pressable>
            <Text>Zoom to detail</Text>
          </Pressable>
        </Link.AppleZoom>
      </Link>
    ),
    detail: function Detail() {
      const [maxY, setMaxY] = useState(400);
      usePreventZoomTransitionDismissal({
        unstable_dismissalBoundsRect: { minX: 10, maxX: 200, minY: 20, maxY },
      });
      return (
        <>
          <Text>Detail</Text>
          <Button title="Extend the dismissal area" onPress={() => setMaxY(401)} />
        </>
      );
    },
  });

  await fireEvent.press(screen.getByRole('link', { name: 'Zoom to detail' }));
  expect(screen.getByText('Detail')).toBeVisible();
  expect(nativeEnabler).toHaveBeenCalled();
  const firstBounds = nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect;
  const firstItem = nativeStackItem.mock.calls.findLast(
    ([props]) => props.testID === 'detail-stack-item'
  );

  await fireEvent.press(screen.getByRole('button', { name: 'Extend the dismissal area' }));
  expect(screen.getByText('Detail')).toBeVisible();
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toStrictEqual({
    minX: 10,
    maxX: 200,
    minY: 20,
    maxY: 401,
  });
  const updatedItem = nativeStackItem.mock.calls.findLast(
    ([props]) => props.testID === 'detail-stack-item'
  );
  expect(updatedItem?.[0].gestureEnabled).toBe(false);

  expect({ bounds: firstBounds, gestureEnabled: firstItem?.[0].gestureEnabled }).toStrictEqual({
    bounds: { minX: 10, maxX: 200, minY: 20, maxY: 400 },
    gestureEnabled: false,
  });
});

it.skip('blocks swipe dismissal without options and still allows programmatic Back', async () => {
  function PreventDismissal() {
    usePreventZoomTransitionDismissal();
    return <Text>Dismissal restricted</Text>;
  }

  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen
          name="detail"
          options={{ gestureEnabled: true, unstable_nativeProps: { testID: 'detail-stack-item' } }}
        />
      </Stack>
    ),
    index: () => (
      <>
        <Text>Home</Text>
        <Link href="/detail" asChild>
          <Link.AppleZoom>
            <Pressable>
              <Text>Zoom to detail</Text>
            </Pressable>
          </Link.AppleZoom>
        </Link>
      </>
    ),
    detail: function Detail() {
      const [preventDismissal, setPreventDismissal] = useState(false);
      const router = useRouter();
      return (
        <>
          <Text>Detail</Text>
          {preventDismissal && <PreventDismissal />}
          <Button title="Restrict dismissal" onPress={() => setPreventDismissal(true)} />
          <Button title="Close detail" onPress={() => router.back()} />
        </>
      );
    },
  });

  await fireEvent.press(screen.getByRole('link', { name: 'Zoom to detail' }));
  expect(screen.getByText('Detail')).toBeVisible();
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toBeNull();
  const initialDetail = nativeStackItem.mock.calls.findLast(
    ([props]) => props.testID === 'detail-stack-item'
  );
  expect(initialDetail?.[0].gestureEnabled).toBe(true);

  await fireEvent.press(screen.getByRole('button', { name: 'Restrict dismissal' }));
  expect(screen.getByText('Dismissal restricted')).toBeVisible();
  const bounds = nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect;
  const detail = nativeStackItem.mock.calls.findLast(
    ([props]) => props.testID === 'detail-stack-item'
  );

  await fireEvent.press(screen.getByRole('button', { name: 'Close detail' }));
  expect(screen.getByText('Home')).toBeVisible();
  expect({ bounds, gestureEnabled: detail?.[0].gestureEnabled }).toStrictEqual({
    bounds: { maxX: 0, maxY: 0 },
    gestureEnabled: false,
  });
});

it('updates bounds on the same destination and preserves omitted coordinates', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  function DismissalArea() {
    const [bounds, setBounds] = useState<DismissalBoundsRect>({
      minX: 10,
      maxX: 200,
      minY: 20,
      maxY: 400,
    });
    usePreventZoomTransitionDismissal({ unstable_dismissalBoundsRect: bounds });
    return <Button title="Keep only the top bound" onPress={() => setBounds({ minY: 120 })} />;
  }

  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen
          name="detail"
          options={{ gestureEnabled: true, unstable_nativeProps: { testID: 'detail-stack-item' } }}
        />
      </Stack>
    ),
    index: () => (
      <Link href="/detail" asChild>
        <Link.AppleZoom>
          <Pressable>
            <Text>Zoom to detail</Text>
          </Pressable>
        </Link.AppleZoom>
      </Link>
    ),
    detail: function Detail() {
      const [label, setLabel] = useState('Mark detail');
      const [showArea, setShowArea] = useState(false);
      return (
        <>
          <Button title={label} onPress={() => setLabel('Marked detail')} />
          <Button title="Set dismissal area" onPress={() => setShowArea(true)} />
          {showArea && <DismissalArea />}
        </>
      );
    },
  });

  await fireEvent.press(screen.getByRole('link', { name: 'Zoom to detail' }));
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Mark detail' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Set dismissal area' }));
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toStrictEqual({
    minX: 10,
    maxX: 200,
    minY: 20,
    maxY: 400,
  });
  const detail = nativeStackItem.mock.calls.findLast(
    ([props]) => props.testID === 'detail-stack-item'
  );
  expect(detail?.[0].gestureEnabled).toBe(false);

  await fireEvent.press(screen.getByRole('button', { name: 'Keep only the top bound' }));
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toStrictEqual({ minY: 120 });
  expect(screen.getByRole('button', { name: 'Marked detail' })).toBeVisible();
  expect(warn).not.toHaveBeenCalled();
});

it('clears bounds when the hook consumer unmounts while the destination stays open', async () => {
  function DismissalArea() {
    usePreventZoomTransitionDismissal({ unstable_dismissalBoundsRect: { minY: 120 } });
    return <Text>Dismissal area enabled</Text>;
  }

  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link href="/detail" asChild>
        <Link.AppleZoom>
          <Pressable>
            <Text>Zoom to detail</Text>
          </Pressable>
        </Link.AppleZoom>
      </Link>
    ),
    detail: function Detail() {
      const [showArea, setShowArea] = useState(false);
      const [label, setLabel] = useState('Mark detail');
      return (
        <>
          <Button title={label} onPress={() => setLabel('Marked detail')} />
          <Button title="Show dismissal area" onPress={() => setShowArea(true)} />
          <Button title="Hide dismissal area" onPress={() => setShowArea(false)} />
          {showArea && <DismissalArea />}
        </>
      );
    },
  });

  await fireEvent.press(screen.getByRole('link', { name: 'Zoom to detail' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Mark detail' }));
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toBeNull();
  const source = nativeEnabler.mock.lastCall?.[0].zoomTransitionSourceIdentifier;

  await fireEvent.press(screen.getByRole('button', { name: 'Show dismissal area' }));
  expect(screen.getByText('Dismissal area enabled')).toBeVisible();
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toStrictEqual({ minY: 120 });

  await fireEvent.press(screen.getByRole('button', { name: 'Hide dismissal area' }));
  expect(screen.queryByText('Dismissal area enabled', { includeHiddenElements: true })).toBeNull();
  expect(screen.getByRole('button', { name: 'Marked detail' })).toBeVisible();
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toBeNull();
  expect(nativeEnabler.mock.lastCall?.[0].zoomTransitionSourceIdentifier).toBe(source);

  await fireEvent.press(screen.getByRole('button', { name: 'Show dismissal area' }));
  expect(screen.getByText('Dismissal area enabled')).toBeVisible();
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toStrictEqual({ minY: 120 });
});

it('keeps modal dismissal settings and warns when the hook is used', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  function DismissalArea() {
    usePreventZoomTransitionDismissal({ unstable_dismissalBoundsRect: { minY: 120 } });
    return <Text>Modal content</Text>;
  }

  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen
          name="detail"
          options={{
            presentation: 'fullScreenModal',
            gestureEnabled: true,
            unstable_nativeProps: { testID: 'detail-stack-item' },
          }}
        />
      </Stack>
    ),
    index: () => (
      <>
        <Text>Home</Text>
        <Link href="/detail" asChild>
          <Link.AppleZoom>
            <Pressable>
              <Text>Zoom to modal</Text>
            </Pressable>
          </Link.AppleZoom>
        </Link>
      </>
    ),
    detail: function Detail() {
      const [showArea, setShowArea] = useState(false);
      const router = useRouter();
      return (
        <>
          <Button title="Set dismissal area" onPress={() => setShowArea(true)} />
          <Button title="Close modal" onPress={() => router.back()} />
          {showArea && <DismissalArea />}
        </>
      );
    },
  });

  await fireEvent.press(screen.getByRole('link', { name: 'Zoom to modal' }));
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Set dismissal area' }));

  expect(screen.getByText('Modal content')).toBeVisible();
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toBeNull();
  const detail = nativeStackItem.mock.calls.findLast(
    ([props]) => props.testID === 'detail-stack-item'
  );
  expect(detail?.[0].gestureEnabled).toBe(true);
  expect(warn).toHaveBeenCalledWith(
    '[expo-router] usePreventZoomTransitionDismissal has no effect on screens presented modally. Please remove this hook from the screen component or change the screen presentation to a non-modal style.'
  );

  await fireEvent.press(screen.getByRole('button', { name: 'Close modal' }));
  expect(screen.getByText('Home')).toBeVisible();
});

it('leaves an ordinary visit to the zoom destination unaffected', async () => {
  function DismissalArea() {
    usePreventZoomTransitionDismissal({ unstable_dismissalBoundsRect: { minY: 120 } });
    return <Text>Dismissal area enabled</Text>;
  }

  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen
          name="detail"
          options={{ gestureEnabled: true, unstable_nativeProps: { testID: 'detail-stack-item' } }}
        />
      </Stack>
    ),
    index: () => (
      <>
        <Link href="/detail">Open detail</Link>
        <Link href="/detail" asChild>
          <Link.AppleZoom>
            <Pressable>
              <Text>Zoom to detail</Text>
            </Pressable>
          </Link.AppleZoom>
        </Link>
      </>
    ),
    detail: function Detail() {
      const [showArea, setShowArea] = useState(false);
      const router = useRouter();
      return (
        <>
          <Button title="Set dismissal area" onPress={() => setShowArea(true)} />
          <Button title="Close detail" onPress={() => router.back()} />
          {showArea && <DismissalArea />}
        </>
      );
    },
  });

  await fireEvent.press(screen.getByText('Open detail'));
  await fireEvent.press(screen.getByRole('button', { name: 'Set dismissal area' }));
  expect(screen.getByText('Dismissal area enabled')).toBeVisible();
  expect(nativeEnabler).not.toHaveBeenCalled();
  const ordinaryDetail = nativeStackItem.mock.calls.findLast(
    ([props]) => props.testID === 'detail-stack-item'
  );
  expect(ordinaryDetail?.[0].gestureEnabled).toBe(true);

  await fireEvent.press(screen.getByRole('button', { name: 'Close detail' }));
  await fireEvent.press(screen.getByRole('link', { name: 'Zoom to detail' }));
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: 'Set dismissal area' }));
  expect(screen.getByText('Dismissal area enabled')).toBeVisible();
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toStrictEqual({ minY: 120 });
  const zoomDetail = nativeStackItem.mock.calls.findLast(
    ([props]) => props.testID === 'detail-stack-item'
  );
  expect(zoomDetail?.[0].gestureEnabled).toBe(false);
});

it('allows the hook in a default preview opened by a modal', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen
          name="host"
          options={{
            presentation: 'modal',
            gestureEnabled: true,
            unstable_nativeProps: { testID: 'host-stack-item' },
          }}
        />
      </Stack>
    ),
    index: () => (
      <>
        <Text>Home</Text>
        <Link href="/host">Open host</Link>
      </>
    ),
    host: function Host() {
      const router = useRouter();
      return (
        <>
          <Text>Preview host</Text>
          <Link href="/detail">
            <Link.Trigger>Preview detail</Link.Trigger>
            <Link.Preview />
          </Link>
          <Button title="Close host" onPress={() => router.back()} />
        </>
      );
    },
    detail: function Detail() {
      usePreventZoomTransitionDismissal({
        unstable_dismissalBoundsRect: { minX: 0, maxX: 100, minY: 0, maxY: 200 },
      });
      return <Text>Detail preview: {String(useIsPreview())}</Text>;
    },
  });

  await fireEvent.press(screen.getByText('Open host'));
  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  expect(
    within(screen.getByTestId('preview-content')).getByText('Detail preview: true')
  ).toBeVisible();
  expect(screen.getByText('Preview host')).toBeVisible();
  expect(nativeEnabler).not.toHaveBeenCalled();
  const host = nativeStackItem.mock.calls.findLast(([props]) => props.testID === 'host-stack-item');
  expect(host?.[0].stackPresentation).toBe('modal');
  expect(host?.[0].gestureEnabled).toBe(true);
  expect(warn).not.toHaveBeenCalled();

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());
  expect(screen.queryByText('Detail preview: true', { includeHiddenElements: true })).toBeNull();
  expect(screen.getByText('Preview host')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Close host' }));
  expect(screen.getByText('Home')).toBeVisible();
});

it('warns about a zero-width dismissal rectangle and accepts valid X bounds', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  function DismissalArea() {
    const [maxX, setMaxX] = useState(0);
    usePreventZoomTransitionDismissal({ unstable_dismissalBoundsRect: { minX: 0, maxX } });
    return <Button title="Widen dismissal area" onPress={() => setMaxX(100)} />;
  }

  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link href="/detail" asChild>
        <Link.AppleZoom>
          <Pressable>
            <Text>Zoom to detail</Text>
          </Pressable>
        </Link.AppleZoom>
      </Link>
    ),
    detail: function Detail() {
      const [showArea, setShowArea] = useState(false);
      return (
        <>
          <Text>Detail</Text>
          <Button title="Set dismissal area" onPress={() => setShowArea(true)} />
          {showArea && <DismissalArea />}
        </>
      );
    },
  });

  await fireEvent.press(screen.getByRole('link', { name: 'Zoom to detail' }));
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Set dismissal area' }));

  expect(screen.getByText('Detail')).toBeVisible();
  expect(warn).toHaveBeenCalledWith(
    '[expo-router] unstable_dismissalBoundsRect: minX must be less than maxX'
  );
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: 'Widen dismissal area' }));
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toStrictEqual({
    minX: 0,
    maxX: 100,
  });
});

it('warns about a zero-height dismissal rectangle and accepts valid Y bounds', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  function DismissalArea() {
    const [maxY, setMaxY] = useState(0);
    usePreventZoomTransitionDismissal({ unstable_dismissalBoundsRect: { minY: 0, maxY } });
    return <Button title="Extend dismissal area" onPress={() => setMaxY(200)} />;
  }

  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link href="/detail" asChild>
        <Link.AppleZoom>
          <Pressable>
            <Text>Zoom to detail</Text>
          </Pressable>
        </Link.AppleZoom>
      </Link>
    ),
    detail: function Detail() {
      const [showArea, setShowArea] = useState(false);
      return (
        <>
          <Text>Detail</Text>
          <Button title="Set dismissal area" onPress={() => setShowArea(true)} />
          {showArea && <DismissalArea />}
        </>
      );
    },
  });

  await fireEvent.press(screen.getByRole('link', { name: 'Zoom to detail' }));
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Set dismissal area' }));

  expect(screen.getByText('Detail')).toBeVisible();
  expect(warn).toHaveBeenCalledWith(
    '[expo-router] unstable_dismissalBoundsRect: minY must be less than maxY'
  );
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: 'Extend dismissal area' }));
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toStrictEqual({
    minY: 0,
    maxY: 200,
  });
});

it('warns about reversed X coordinates and accepts a corrected minimum', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  function DismissalArea() {
    const [minX, setMinX] = useState(100);
    usePreventZoomTransitionDismissal({ unstable_dismissalBoundsRect: { minX, maxX: 50 } });
    return <Button title="Correct minimum X" onPress={() => setMinX(0)} />;
  }

  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link href="/detail" asChild>
        <Link.AppleZoom>
          <Pressable>
            <Text>Zoom to detail</Text>
          </Pressable>
        </Link.AppleZoom>
      </Link>
    ),
    detail: function Detail() {
      const [showArea, setShowArea] = useState(false);
      return (
        <>
          <Button title="Set dismissal area" onPress={() => setShowArea(true)} />
          {showArea && <DismissalArea />}
        </>
      );
    },
  });

  await fireEvent.press(screen.getByRole('link', { name: 'Zoom to detail' }));
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Set dismissal area' }));

  expect(warn).toHaveBeenCalledWith(
    '[expo-router] unstable_dismissalBoundsRect: minX must be less than maxX'
  );
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: 'Correct minimum X' }));
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toStrictEqual({ minX: 0, maxX: 50 });
});

it('warns about reversed Y coordinates and accepts a corrected minimum', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  function DismissalArea() {
    const [minY, setMinY] = useState(200);
    usePreventZoomTransitionDismissal({ unstable_dismissalBoundsRect: { minY, maxY: 100 } });
    return <Button title="Correct minimum Y" onPress={() => setMinY(0)} />;
  }

  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link href="/detail" asChild>
        <Link.AppleZoom>
          <Pressable>
            <Text>Zoom to detail</Text>
          </Pressable>
        </Link.AppleZoom>
      </Link>
    ),
    detail: function Detail() {
      const [showArea, setShowArea] = useState(false);
      return (
        <>
          <Button title="Set dismissal area" onPress={() => setShowArea(true)} />
          {showArea && <DismissalArea />}
        </>
      );
    },
  });

  await fireEvent.press(screen.getByRole('link', { name: 'Zoom to detail' }));
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Set dismissal area' }));

  expect(warn).toHaveBeenCalledWith(
    '[expo-router] unstable_dismissalBoundsRect: minY must be less than maxY'
  );
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: 'Correct minimum Y' }));
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toStrictEqual({
    minY: 0,
    maxY: 100,
  });
});

it.skip('uses the bounds from the last consumer to render while both are mounted', async () => {
  function FirstArea() {
    const [label, setLabel] = useState('Refresh first area');
    usePreventZoomTransitionDismissal({ unstable_dismissalBoundsRect: { minY: 100 } });
    return <Button title={label} onPress={() => setLabel('First area refreshed')} />;
  }

  function SecondArea() {
    usePreventZoomTransitionDismissal({ unstable_dismissalBoundsRect: { minY: 200 } });
    return <Text>Second area</Text>;
  }

  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link href="/detail" asChild>
        <Link.AppleZoom>
          <Pressable>
            <Text>Zoom to detail</Text>
          </Pressable>
        </Link.AppleZoom>
      </Link>
    ),
    detail: function Detail() {
      const [showFirst, setShowFirst] = useState(false);
      const [showSecond, setShowSecond] = useState(false);
      return (
        <>
          <Button title="Show first area" onPress={() => setShowFirst(true)} />
          <Button title="Show second area" onPress={() => setShowSecond(true)} />
          {showFirst && <FirstArea />}
          {showSecond && <SecondArea />}
        </>
      );
    },
  });

  await fireEvent.press(screen.getByRole('link', { name: 'Zoom to detail' }));
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: 'Show first area' }));
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toStrictEqual({ minY: 100 });

  await fireEvent.press(screen.getByRole('button', { name: 'Show second area' }));
  expect(screen.getByRole('button', { name: 'Refresh first area' })).toBeVisible();
  expect(screen.getByText('Second area')).toBeVisible();
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toStrictEqual({ minY: 200 });

  await fireEvent.press(screen.getByRole('button', { name: 'Refresh first area' }));
  expect(screen.getByRole('button', { name: 'First area refreshed' })).toBeVisible();
  expect(screen.getByText('Second area')).toBeVisible();
  expect(nativeEnabler.mock.lastCall?.[0].dismissalBoundsRect).toStrictEqual({ minY: 100 });
});

it('does not set navigation options for an unfocused preloaded route', async () => {
  const setOptions: jest.MockedFunction<NavigationProp<ParamListBase>['setOptions']> = jest.fn();
  const setDismissalBoundsRect = jest.fn();
  const preloadedRoute: Route<string> = {
    key: 'preloaded-detail',
    name: 'detail',
    isPreloaded: true,
  };

  function DismissalArea() {
    usePreventZoomTransitionDismissal({ unstable_dismissalBoundsRect: { minY: 120 } });
    return <Text>Preloaded detail</Text>;
  }

  await renderRouter({
    index: function Home() {
      const navigation = useNavigation<NavigationProp<ParamListBase>>();
      return (
        <NavigationRouteContext value={preloadedRoute}>
          <NavigationContext value={{ ...navigation, setOptions }}>
            <IsFocusedContext value={false}>
              <ZoomTransitionTargetContext
                value={{
                  identifier: 'source',
                  hasEnabler: true,
                  dismissalBoundsRect: null,
                  setDismissalBoundsRect,
                  addEnabler: jest.fn(),
                  removeEnabler: jest.fn(),
                }}>
                <DismissalArea />
              </ZoomTransitionTargetContext>
            </IsFocusedContext>
          </NavigationContext>
        </NavigationRouteContext>
      );
    },
  });

  expect(setDismissalBoundsRect).toHaveBeenCalledWith({ minY: 120 });
  expect(setOptions).not.toHaveBeenCalled();
});

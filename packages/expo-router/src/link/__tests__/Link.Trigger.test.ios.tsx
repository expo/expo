import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { use, useState, type ComponentProps } from 'react';
import { Button, Pressable, Text, View } from 'react-native';

import { router } from '../../imperative-api';
import Stack from '../../layouts/Stack';
import { renderRouter } from '../../testing-library';
import { Link } from '../Link';
import type {
  LinkZoomTransitionAlignmentRectDetector,
  LinkZoomTransitionEnabler,
  LinkZoomTransitionSource,
  NativeLinkPreviewProps,
} from '../preview/native';
import { ZoomTransitionTargetContext } from '../zoom/zoom-transition-context';

jest.mock('../preview/native', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    ...jest.requireActual<typeof import('../preview/native')>('../preview/native'),
    NativeLinkPreview: ({ children }: NativeLinkPreviewProps) => <View>{children}</View>,
    LinkZoomTransitionSource: ({
      children,
      identifier,
    }: ComponentProps<typeof LinkZoomTransitionSource>) => (
      <View testID="link-zoom-transition-source" nativeID={identifier}>
        {children}
      </View>
    ),
    LinkZoomTransitionEnabler: ({
      zoomTransitionSourceIdentifier,
    }: ComponentProps<typeof LinkZoomTransitionEnabler>) => (
      <View testID="link-zoom-transition-enabler" nativeID={zoomTransitionSourceIdentifier} />
    ),
    LinkZoomTransitionAlignmentRectDetector: ({
      children,
      identifier,
    }: ComponentProps<typeof LinkZoomTransitionAlignmentRectDetector>) => (
      <View testID="detail-zoom-target" nativeID={identifier}>
        {children}
      </View>
    ),
  };
});

jest.mock('../zoom/ZoomTransitionEnabler', () => ({
  ...jest.requireActual<typeof import('../zoom/ZoomTransitionEnabler')>(
    '../zoom/ZoomTransitionEnabler'
  ),
  isZoomTransitionEnabled: () => true,
}));

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('uses the first trigger with a preview and menu and updates when it is removed', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [showFirst, setShowFirst] = useState(true);
      return (
        <>
          <Text>Home</Text>
          <Button title="Remove first trigger" onPress={() => setShowFirst(false)} />
          <Link href="/detail" asChild>
            <Link.Preview />
            {showFirst && (
              <Link.Trigger>
                <Pressable>
                  <Text>First trigger</Text>
                </Pressable>
              </Link.Trigger>
            )}
            <Link.Menu>
              <Link.MenuAction title="Share" onPress={() => {}} />
            </Link.Menu>
            <Link.Trigger>
              <Pressable>
                <Text>Second trigger</Text>
              </Pressable>
            </Link.Trigger>
          </Link>
        </>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  expect(screen.getByText('First trigger')).toBeVisible();
  expect(screen.queryByText('Second trigger', { includeHiddenElements: true })).toBeNull();
  await fireEvent.press(screen.getByText('First trigger'));
  expect(screen.getByText('Detail')).toBeVisible();
  expect(screen.queryByText('Home')).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Remove first trigger' }));
  expect(screen.queryByText('First trigger', { includeHiddenElements: true })).toBeNull();
  expect(screen.getByText('Second trigger')).toBeVisible();
  await fireEvent.press(screen.getByText('Second trigger'));
  expect(screen.getByText('Detail')).toBeVisible();
});

it('throws when a menu link has no trigger in development', async () => {
  await expect(
    renderRouter({
      index: () => (
        <Link href="/detail">
          <Text>Open detail</Text>
          <Link.Menu>
            <Link.MenuAction title="Share" onPress={() => {}} />
          </Link.Menu>
        </Link>
      ),
      detail: () => <Text>Detail</Text>,
    })
  ).rejects.toThrow(
    'When you use Link.Preview, you must use Link.Trigger to specify the trigger element.'
  );
});

it('warns and opens the destination when a menu link has no trigger in production', async () => {
  jest.replaceProperty(process, 'env', { ...process.env, NODE_ENV: 'production' });
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <>
        <Text>Home</Text>
        <Link href="/detail">
          <Text>Open detail</Text>
          <Link.Menu>
            <Link.MenuAction title="Share" onPress={() => {}} />
          </Link.Menu>
        </Link>
      </>
    ),
    detail: () => <Text>Detail</Text>,
  });

  expect(warn).toHaveBeenCalledWith(
    'When you use Link.Preview, you must use Link.Trigger to specify the trigger element.'
  );
  expect(screen.getByText('Open detail')).toBeVisible();
  await fireEvent.press(screen.getByText('Open detail'));
  expect(screen.getByText('Detail')).toBeVisible();
  expect(screen.queryByText('Home')).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('uses the whole trigger as the zoom source when a preview link is pressed', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <>
        <Text>Home</Text>
        <Link href="/detail" asChild>
          <Link.Trigger withAppleZoom>
            <Pressable testID="detail-trigger">
              <Text>Open detail</Text>
              <Text>Subtitle</Text>
            </Pressable>
          </Link.Trigger>
          <Link.Preview />
        </Link>
      </>
    ),
    detail: () => <Text>Detail</Text>,
  });

  const source = within(screen.getByTestId('link-zoom-transition-source'));
  expect(source.getByText('Open detail')).toBeVisible();
  expect(source.getByText('Subtitle')).toBeVisible();
  await fireEvent.press(source.getByTestId('detail-trigger'));
  expect(screen.getByText('Detail')).toBeVisible();
  expect(screen.getByTestId('link-zoom-transition-enabler')).toBeVisible();
  expect(screen.queryByText('Home')).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByTestId('detail-trigger')).toBeVisible();
});

it('uses the whole trigger as the zoom source when a plain link is pressed', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <>
        <Text>Home</Text>
        <Link href="/detail" asChild>
          <Link.Trigger withAppleZoom>
            <Pressable testID="detail-trigger">
              <Text>Open detail</Text>
              <Text>Subtitle</Text>
            </Pressable>
          </Link.Trigger>
        </Link>
      </>
    ),
    detail: () => <Text>Detail</Text>,
  });

  const source = within(screen.getByTestId('link-zoom-transition-source'));
  expect(source.getByText('Open detail')).toBeVisible();
  expect(source.getByText('Subtitle')).toBeVisible();
  await fireEvent.press(source.getByTestId('detail-trigger'));
  expect(screen.getByText('Detail')).toBeVisible();
  expect(screen.getByTestId('link-zoom-transition-enabler')).toBeVisible();
  expect(screen.queryByText('Home')).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByTestId('detail-trigger')).toBeVisible();
});

it('enables zoom on the pushed layout when a plain link opens a nested stack', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <>
        <Text>Home</Text>
        <Link href="/detail" asChild>
          <Link.Trigger withAppleZoom>
            <Pressable testID="detail-trigger">
              <Text>Open detail</Text>
            </Pressable>
          </Link.Trigger>
        </Link>
      </>
    ),
    'detail/_layout': () => (
      <View testID="detail-layout" style={{ flex: 1 }}>
        <Stack />
      </View>
    ),
    'detail/index': () => <Text>Detail</Text>,
  });

  await fireEvent.press(screen.getByTestId('detail-trigger'));
  expect(screen.getByText('Detail')).toBeVisible();
  // The outer stack pushes the layout screen, so the enabler belongs to it, not to the nested index.
  expect(screen.getAllByTestId('link-zoom-transition-enabler')).toHaveLength(1);
  expect(
    within(screen.getByTestId('detail-layout')).queryByTestId('link-zoom-transition-enabler')
  ).toBeNull();
  expect(screen.queryByText('Home')).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByTestId('detail-trigger')).toBeVisible();
});

it('preserves the prefetched nested layout and inherited zoom target state', async () => {
  let draftSeed = 'Prepared detail draft';
  function Photo() {
    const [draft] = useState(draftSeed);
    return <Text>Photo: {draft}</Text>;
  }

  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <>
        <Text>Home</Text>
        <Link href="/detail" prefetch asChild>
          <Link.Trigger withAppleZoom>
            <Pressable testID="detail-trigger">
              <Text>Open detail</Text>
            </Pressable>
          </Link.Trigger>
        </Link>
      </>
    ),
    'detail/_layout': function DetailLayout() {
      const [draft] = useState(draftSeed);
      return (
        <View testID="detail-layout" style={{ flex: 1 }}>
          <Text>{draft}</Text>
          <Stack />
        </View>
      );
    },
    'detail/index': function Detail() {
      const { hasEnabler } = use(ZoomTransitionTargetContext);
      const [showPhotoLink, setShowPhotoLink] = useState(false);
      return (
        <>
          <Text>Detail zoom enabled: {String(hasEnabler)}</Text>
          <Link.AppleZoomTarget>
            <Photo />
          </Link.AppleZoomTarget>
          <Button title="Prepare photo" onPress={() => setShowPhotoLink(true)} />
          {showPhotoLink && (
            <Link href="/detail/photo" prefetch asChild>
              <Link.Trigger withAppleZoom>
                <Pressable testID="photo-trigger">
                  <Text>Open photo</Text>
                </Pressable>
              </Link.Trigger>
            </Link>
          )}
        </>
      );
    },
    'detail/photo': () => (
      <Link.AppleZoomTarget>
        <Text>Nested photo target</Text>
      </Link.AppleZoomTarget>
    ),
  });

  const hidden = { includeHiddenElements: true };
  const sourceId: unknown = screen.getByTestId('link-zoom-transition-source').props.nativeID;
  expect(screen.getByText('Prepared detail draft', hidden)).not.toBeVisible();
  expect(screen.getByTestId('link-zoom-transition-enabler', hidden)).toHaveProp(
    'nativeID',
    sourceId
  );
  expect(screen.getByTestId('detail-zoom-target', hidden)).toHaveProp('nativeID', sourceId);
  expect(
    within(screen.getByTestId('detail-layout', hidden)).queryByTestId(
      'link-zoom-transition-enabler',
      hidden
    )
  ).toBeNull();

  draftSeed = 'Fresh detail draft';
  await fireEvent.press(screen.getByTestId('detail-trigger'));
  expect(screen.getAllByTestId('link-zoom-transition-enabler')).toHaveLength(1);
  expect(
    within(screen.getByTestId('detail-layout')).queryByTestId('link-zoom-transition-enabler')
  ).toBeNull();
  expect(screen.getByText('Detail zoom enabled: true')).toBeVisible();
  expect(screen.getByText('Prepared detail draft')).toBeVisible();
  expect(
    within(screen.getByTestId('detail-zoom-target')).getByText('Photo: Prepared detail draft')
  ).toBeVisible();

  await fireEvent.press(screen.getByText('Prepare photo'));
  const photoSourceId: unknown = screen.getByTestId('link-zoom-transition-source').props.nativeID;
  expect(photoSourceId).not.toBe(sourceId);
  const [, photoTarget] = screen.getAllByTestId('detail-zoom-target', hidden);
  expect(photoTarget).not.toBeVisible();
  expect(photoTarget).toHaveProp('nativeID', photoSourceId);

  await fireEvent.press(screen.getByTestId('photo-trigger'));
  expect(screen.getByText('Nested photo target')).toBeVisible();
  expect(screen.getByTestId('detail-zoom-target')).toHaveProp('nativeID', photoSourceId);
});

it('preserves the prefetched flat route state when a plain link opens it with zoom', async () => {
  let draftSeed = 'Prepared detail draft';
  function Photo() {
    const [draft] = useState(draftSeed);
    return <Text>{draft}</Text>;
  }

  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <>
        <Text>Home</Text>
        <Link href="/detail" asChild>
          <Link.Trigger withAppleZoom>
            <Pressable testID="detail-trigger">
              <Text>Open detail</Text>
            </Pressable>
          </Link.Trigger>
        </Link>
      </>
    ),
    detail: function Detail() {
      const { hasEnabler } = use(ZoomTransitionTargetContext);
      return (
        <>
          <Link.AppleZoomTarget>
            <Photo />
          </Link.AppleZoomTarget>
          <Text>Detail zoom enabled: {String(hasEnabler)}</Text>
        </>
      );
    },
  });

  await act(() => router.prefetch('/detail'));
  expect(
    screen.getByText('Prepared detail draft', { includeHiddenElements: true })
  ).not.toBeVisible();

  draftSeed = 'Fresh detail draft';
  await fireEvent.press(screen.getByTestId('detail-trigger'));
  // The href stays plain, so the plain press reuses the prefetched route instead of replacing it.
  expect(screen.getByTestId('link-zoom-transition-enabler')).toBeVisible();
  expect(screen.getByText('Detail zoom enabled: true')).toBeVisible();
  expect(
    within(screen.getByTestId('detail-zoom-target')).getByText('Prepared detail draft')
  ).toBeVisible();
});

it('preserves AppleZoomTarget child state when opening a Link prefetch destination', async () => {
  let draftSeed = 'Prepared photo';
  function Photo() {
    const [draft] = useState(draftSeed);
    return <Text>{draft}</Text>;
  }

  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link href="/detail" prefetch asChild>
        <Link.Trigger withAppleZoom>
          <Pressable>
            <Text>Open detail</Text>
          </Pressable>
        </Link.Trigger>
      </Link>
    ),
    detail: () => (
      <Link.AppleZoomTarget>
        <Photo />
      </Link.AppleZoomTarget>
    ),
  });

  expect(screen.getByText('Prepared photo', { includeHiddenElements: true })).not.toBeVisible();
  const sourceId: unknown = screen.getByTestId('link-zoom-transition-source').props.nativeID;
  expect(sourceId).toEqual(expect.stringMatching(/.+/));
  const hidden = { includeHiddenElements: true };
  expect(screen.getByTestId('link-zoom-transition-enabler', hidden)).toHaveProp(
    'nativeID',
    sourceId
  );
  expect(screen.getByTestId('detail-zoom-target', hidden)).toHaveProp('nativeID', sourceId);
  draftSeed = 'Fresh photo';
  await fireEvent.press(screen.getByText('Open detail'));

  const target = screen.getByTestId('detail-zoom-target');
  expect(within(target).getByText('Prepared photo')).toBeVisible();
  expect(target).toHaveProp('nativeID', sourceId);
  expect(screen.getByTestId('link-zoom-transition-enabler')).toHaveProp('nativeID', sourceId);
});

it('keeps an imperatively prefetched child from registering the parent zoom alignment', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link href="/detail" asChild>
        <Link.Trigger withAppleZoom>
          <Pressable>
            <Text>Open detail</Text>
          </Pressable>
        </Link.Trigger>
      </Link>
    ),
    'detail/_layout': () => <Stack />,
    'detail/index': () => (
      <Link href="/detail/photo" asChild>
        <Link.Trigger withAppleZoom>
          <Pressable>
            <Text>Open photo</Text>
          </Pressable>
        </Link.Trigger>
      </Link>
    ),
    'detail/photo': () => (
      <Link.AppleZoomTarget>
        <Text>Photo target</Text>
      </Link.AppleZoomTarget>
    ),
  });

  await fireEvent.press(screen.getByText('Open detail'));
  await act(() => router.prefetch('/detail/photo'));

  const photo = screen.getByTestId('detail-zoom-target', { includeHiddenElements: true });
  expect(photo).toHaveProp('nativeID', '');
  const sourceId: unknown = screen.getByTestId('link-zoom-transition-source').props.nativeID;
  expect(sourceId).toEqual(expect.stringMatching(/.+/));

  await fireEvent.press(screen.getByText('Open photo'));
  expect(screen.getByTestId('detail-zoom-target')).toHaveProp('nativeID', sourceId);
});

it('does not open a route prepared for a zoom source when navigating without zoom', async () => {
  let draftSeed = 'Prepared for zoom';
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link href="/detail" prefetch asChild>
        <Link.Trigger withAppleZoom>
          <Pressable>
            <Text>Zoom to detail</Text>
          </Pressable>
        </Link.Trigger>
      </Link>
    ),
    detail: function Detail() {
      const [draft] = useState(draftSeed);
      return <Text>{draft}</Text>;
    },
  });

  expect(
    screen.getByTestId('link-zoom-transition-enabler', { includeHiddenElements: true })
  ).not.toBeVisible();
  draftSeed = 'Opened without zoom';
  await act(() => router.push('/detail'));
  expect(screen.getByText('Opened without zoom')).toBeVisible();
  expect(screen.queryByTestId('link-zoom-transition-enabler')).toBeNull();
});

it('opens the destination without zoom when withAppleZoom is false', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <>
        <Text>Home</Text>
        <Link href="/detail" asChild>
          <Link.Trigger withAppleZoom={false}>
            <Pressable>
              <Text>Open detail</Text>
            </Pressable>
          </Link.Trigger>
          <Link.Preview />
        </Link>
      </>
    ),
    detail: () => <Text>Detail</Text>,
  });

  expect(screen.getByText('Open detail')).toBeVisible();
  expect(
    screen.queryByTestId('link-zoom-transition-source', { includeHiddenElements: true })
  ).toBeNull();
  await fireEvent.press(screen.getByText('Open detail'));
  expect(screen.getByText('Detail')).toBeVisible();
  expect(
    screen.queryByTestId('link-zoom-transition-enabler', { includeHiddenElements: true })
  ).toBeNull();
  expect(screen.queryByText('Home')).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Open detail')).toBeVisible();
});

it('throws when a trigger with withAppleZoom contains another zoom source', async () => {
  await expect(
    renderRouter({
      index: () => (
        <Link href="/detail" asChild>
          <Link.Trigger withAppleZoom>
            <Pressable>
              <Link.AppleZoom>
                <Text>Open detail</Text>
              </Link.AppleZoom>
            </Pressable>
          </Link.Trigger>
          <Link.Preview />
        </Link>
      ),
      detail: () => <Text>Detail</Text>,
    })
  ).rejects.toThrow(
    '[expo-router] Only one Link.ZoomTransitionSource can be used within a single Link component.'
  );
});

it('throws when an element trigger uses withAppleZoom on a link without asChild', async () => {
  await expect(
    renderRouter({
      index: () => (
        <Link href="/detail">
          <Link.Trigger withAppleZoom>
            <View>
              <Text>Open detail</Text>
            </View>
          </Link.Trigger>
        </Link>
      ),
      detail: () => <Text>Detail</Text>,
    })
  ).rejects.toThrow(
    '[expo-router] Link must be used with `asChild` prop to enable zoom transitions.'
  );
});

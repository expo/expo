import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Button, Text, View } from 'react-native';

import { useLocalSearchParams, useRouter } from '../../hooks';
import { router } from '../../imperative-api';
import { useIsPreview } from '../../index';
import Stack from '../../layouts/Stack';
import { NativeTabs } from '../../native-tabs';
import { renderRouter } from '../../testing-library';
import { Slot } from '../../views/Navigator';
import { Link } from '../Link';
import {
  NativeLinkPreview,
  NativeLinkPreviewContent,
  type NativeLinkPreviewContentProps,
  type NativeLinkPreviewProps,
} from '../preview/native';

jest.mock('../preview/native', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    ...jest.requireActual<typeof import('../preview/native')>('../preview/native'),
    NativeLinkPreview: jest.fn(
      ({
        children,
        onWillPreviewOpen,
        onPreviewTapped,
        onPreviewWillClose,
        onPreviewDidClose,
      }: NativeLinkPreviewProps) => (
        <View
          testID="preview-host"
          {...{ onWillPreviewOpen, onPreviewTapped, onPreviewWillClose, onPreviewDidClose }}>
          {children}
        </View>
      )
    ),
    NativeLinkPreviewContent: jest.fn(({ children, style }: NativeLinkPreviewContentProps) => (
      <View testID="preview-content" style={style}>
        {children}
      </View>
    )),
  };
});

const nativePreview = jest.mocked(NativeLinkPreview);
const nativeContent = jest.mocked(NativeLinkPreviewContent);

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('shows the linked leaf only when the preview opens', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <>
        <Text>Home</Text>
        <Link href={{ pathname: '/users/[id]', params: { id: '42', tab: 'activity' } }}>
          <Link.Trigger>Open user</Link.Trigger>
          <Link.Preview />
        </Link>
      </>
    ),
    'users/_layout': () => <Stack />,
    'users/index': () => <Text>Users index</Text>,
    'users/settings': () => <Text>User settings</Text>,
    'users/[id]': function User() {
      const { id, tab } = useLocalSearchParams();
      return (
        <Text>
          User {id} — {tab}
        </Text>
      );
    },
  });

  const popup = within(screen.getByTestId('preview-content'));
  expect(popup.queryByText('User 42 — activity', { includeHiddenElements: true })).toBeNull();

  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  expect(popup.getByText('User 42 — activity')).toBeVisible();
  expect(popup.queryByText('Users index')).toBeNull();
  expect(popup.queryByText('User settings')).toBeNull();
  expect(screen.getByText('Home')).toBeVisible();

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());
  await fireEvent.press(screen.getByText('Open user'));

  expect(screen.getByText('User 42 — activity')).toBeVisible();
});

it('shows the nested index for a link to the parent path', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link href="/users">
        <Link.Trigger>Open users</Link.Trigger>
        <Link.Preview />
      </Link>
    ),
    'users/_layout': () => <Stack />,
    'users/index': () => <Text>Users index</Text>,
    'users/settings': () => <Text>User settings</Text>,
  });

  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  const popup = within(screen.getByTestId('preview-content'));
  expect(popup.getByText('Users index')).toBeVisible();
  expect(popup.queryByText('User settings')).toBeNull();
  expect(screen.getByText('Open users')).toBeVisible();
});

it('opens an ordinary internal link without creating a preview', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Link href="/detail">Open detail</Link>,
    detail: () => <Text>Detail</Text>,
  });

  expect(nativePreview).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Open detail'));

  expect(screen.getByText('Detail')).toBeVisible();
});

it('dismisses and reopens a preview without adding history', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    host: function Host() {
      const [status, setStatus] = useState('Host');
      return (
        <>
          <Text>{status}</Text>
          <Button title="Mark host" onPress={() => setStatus('Marked host')} />
          <Link href="/detail">
            <Link.Trigger>Open detail</Link.Trigger>
            <Link.Preview />
          </Link>
        </>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  await act(() => router.push('/host'));
  await fireEvent.press(screen.getByText('Mark host'));
  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  const popup = within(screen.getByTestId('preview-content'));
  expect(popup.getByText('Detail')).toBeVisible();

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());

  expect(popup.queryByText('Detail')).toBeNull();
  expect(screen.getByText('Marked host')).toBeVisible();

  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  expect(popup.getByText('Detail')).toBeVisible();

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());
  await act(() => router.back());

  expect(screen.getByText('Home')).toBeVisible();
});

it('renders custom children in place of default content', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link href="/about">
        <Link.Trigger>Open about</Link.Trigger>
        <Link.Preview>
          <Text>Custom card</Text>
        </Link.Preview>
      </Link>
    ),
    about: () => <Text>About</Text>,
  });

  expect(screen.queryByText('Custom card', { includeHiddenElements: true })).toBeNull();

  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  const popup = within(screen.getByTestId('preview-content'));
  expect(popup.getByText('Custom card')).toBeVisible();
  expect(popup.queryByText('About', { includeHiddenElements: true })).toBeNull();

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());

  expect(screen.queryByText('Custom card', { includeHiddenElements: true })).toBeNull();

  await fireEvent.press(screen.getByText('Open about'));

  expect(screen.getByText('About')).toBeVisible();
});

it('uses the first Preview child after the order changes', async () => {
  await renderRouter({
    index: function Home() {
      const first = (
        <Link.Preview key="first">
          <Text>First card</Text>
        </Link.Preview>
      );
      const second = (
        <Link.Preview key="second">
          <Text>Second card</Text>
        </Link.Preview>
      );
      const [previews, setPreviews] = useState([first, second]);

      return (
        <>
          <Button title="Reverse cards" onPress={() => setPreviews([second, first])} />
          <Link href="/detail">
            <Link.Trigger>Open detail</Link.Trigger>
            {previews}
          </Link>
        </>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  expect(screen.getByText('First card')).toBeVisible();
  expect(screen.queryByText('Second card', { includeHiddenElements: true })).toBeNull();

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());
  await fireEvent.press(screen.getByText('Reverse cards'));
  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  expect(screen.getByText('Second card')).toBeVisible();
  expect(screen.queryByText('First card', { includeHiddenElements: true })).toBeNull();
});

it('sends zero to the native bridge for each omitted dimension', async () => {
  await renderRouter({
    index: function Home() {
      const [size, setSize] = useState<{ width?: number; height?: number }>();
      return (
        <>
          <Button title="Set width only" onPress={() => setSize({ width: 300 })} />
          <Button title="Set height only" onPress={() => setSize({ height: 200 })} />
          <Button
            title="Set both dimensions"
            onPress={() => setSize({ width: 300, height: 200 })}
          />
          <Link href="/detail">
            <Link.Trigger>Open detail</Link.Trigger>
            <Link.Preview style={size}>
              <Text>Custom card</Text>
            </Link.Preview>
          </Link>
        </>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());
  expect(screen.getByText('Custom card')).toBeVisible();
  expect(nativeContent.mock.lastCall?.[0].preferredContentSize).toEqual({ width: 0, height: 0 });

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());
  await fireEvent.press(screen.getByText('Set width only'));
  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());
  expect(nativeContent.mock.lastCall?.[0].preferredContentSize).toEqual({ width: 300, height: 0 });

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());
  await fireEvent.press(screen.getByText('Set height only'));
  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());
  expect(nativeContent.mock.lastCall?.[0].preferredContentSize).toEqual({ width: 0, height: 200 });

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());
  await fireEvent.press(screen.getByText('Set both dimensions'));
  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());
  expect(nativeContent.mock.lastCall?.[0].preferredContentSize).toEqual({
    width: 300,
    height: 200,
  });
});

it('applies container styles and sends a live size change to the native bridge', async () => {
  await renderRouter({
    index: function Home() {
      const [backgroundColor, setBackgroundColor] = useState('yellow');
      const [height, setHeight] = useState(200);
      return (
        <>
          <Button title="Change card color" onPress={() => setBackgroundColor('green')} />
          <Link href="/detail" style={{ backgroundColor: 'blue' }}>
            <Link.Trigger>Open detail</Link.Trigger>
            <Link.Preview style={{ backgroundColor, width: 300, height }}>
              <Button title="Expand card" onPress={() => setHeight(240)} />
            </Link.Preview>
          </Link>
        </>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  const popup = screen.getByTestId('preview-content');
  expect(popup.props.style).toEqual({ backgroundColor: 'yellow' });
  expect(nativeContent.mock.lastCall?.[0].preferredContentSize).toEqual({
    width: 300,
    height: 200,
  });

  await fireEvent.press(within(popup).getByText('Expand card'));

  expect(nativeContent.mock.lastCall?.[0].preferredContentSize).toEqual({
    width: 300,
    height: 240,
  });
  expect(within(popup).getByText('Expand card')).toBeVisible();

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());
  await fireEvent.press(screen.getByText('Change card color'));
  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  expect(popup.props.style).toEqual({ backgroundColor: 'green' });
  expect(screen.getByText('Open detail')).toHaveStyle({ backgroundColor: 'blue' });
});

it('identifies the destination as a preview until it becomes a screen', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <>
        <Text>Home</Text>
        <Link href="/detail">
          <Link.Trigger>Open detail</Link.Trigger>
          <Link.Preview />
        </Link>
      </>
    ),
    detail: function Detail() {
      return <Text>Detail preview: {String(useIsPreview())}</Text>;
    },
  });

  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  const popup = within(screen.getByTestId('preview-content'));
  expect(popup.getByText('Detail preview: true')).toBeVisible();
  expect(popup.queryByText('Detail preview: false')).toBeNull();

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewTapped?.({ nativeEvent: {} }));
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());

  expect(screen.getByText('Detail preview: false')).toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('Home')).toBeVisible();
});

it.skip('identifies custom children as inside the preview', async () => {
  function Card() {
    return <Text testID="card-status">{`Card preview: ${useIsPreview()}`}</Text>;
  }

  await renderRouter({
    index: function Home() {
      return (
        <>
          <Text>Host preview: {String(useIsPreview())}</Text>
          <Link href="/detail">
            <Link.Trigger>Open detail</Link.Trigger>
            <Link.Preview>
              <Card />
            </Link.Preview>
          </Link>
        </>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  expect(screen.getByText('Host preview: false')).toBeVisible();
  const card = within(screen.getByTestId('preview-content')).getByTestId('card-status');
  expect(card).toBeVisible();
  const cardStatus = card.props.children;

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());

  expect(screen.getByText('Host preview: false')).toBeVisible();
  expect(screen.queryByTestId('card-status', { includeHiddenElements: true })).toBeNull();
  expect(cardStatus).toBe('Card preview: true');
});

it.skip('commits the prepared destination with updated query params on iPhone', async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="detail" dangerouslySingular={(_, params) => params.mode?.toString()} />
      </Stack>
    ),
    index: () => <Text>Home</Text>,
    host: function Host() {
      const [mode, setMode] = useState('read');
      const [status, setStatus] = useState('Host');
      return (
        <>
          <Text>{status}</Text>
          <Button title="Mark host" onPress={() => setStatus('Marked host')} />
          <Button title="Change to edit" onPress={() => setMode('edit')} />
          <Link href={{ pathname: '/detail', params: { mode } }}>
            <Link.Trigger>Open detail</Link.Trigger>
            <Link.Preview />
          </Link>
        </>
      );
    },
    detail: function Detail() {
      const params = useLocalSearchParams();
      const [initialMode] = useState(params.mode);
      return (
        <View testID={`detail-preview-${useIsPreview()}`}>
          <Text>Mounted as {initialMode}</Text>
          <Text testID="params-json">{JSON.stringify(params)}</Text>
        </View>
      );
    },
  });

  await act(() => router.push('/host'));
  await fireEvent.press(screen.getByText('Mark host'));
  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  const prepared = screen.getByTestId('detail-preview-false', { includeHiddenElements: true });
  const popup = within(screen.getByTestId('detail-preview-true'));
  expect(prepared).not.toBeVisible();
  expect(
    within(prepared).getByText('Mounted as read', { includeHiddenElements: true })
  ).toBeOnTheScreen();
  const preparedParams = within(prepared).getByTestId('params-json', {
    includeHiddenElements: true,
  }).props.children;
  expect(popup.getByText('{"mode":"read"}')).toBeVisible();

  await waitFor(() => {
    expect(nativePreview.mock.lastCall?.[0].previewActivationPath?.path.at(-1)?.key).toEqual(
      expect.any(String)
    );
  });
  const screenId = nativePreview.mock.lastCall?.[0].previewActivationPath?.path.at(-1)?.key;
  await fireEvent.press(screen.getByText('Change to edit'));

  await act(() =>
    nativePreview.mock.lastCall?.[0].onPreviewTapped?.({ nativeEvent: { screenId } })
  );

  const committed = within(screen.getByTestId('detail-preview-false'));
  expect(committed.getByText('Mounted as read')).toBeVisible();
  const committedParams = committed.getByTestId('params-json').props.children;

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());
  await act(() => router.back());

  expect(screen.getByText('Marked host')).toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('Home')).toBeVisible();
  expect({ preparedParams, committedParams }).toEqual({
    preparedParams: '{"mode":"read"}',
    committedParams: '{"mode":"edit"}',
  });
});

it('prepares a separate preview for the active screen with the same configured ID', async () => {
  const result = await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="item" dangerouslySingular />
      </Stack>
    ),
    index: () => <Text>Home</Text>,
    item: function Item() {
      const { mode } = useLocalSearchParams();
      return (
        <>
          <Text>Item {mode}</Text>
          <Link href="/item?mode=edit">
            <Link.Trigger>Preview edit</Link.Trigger>
            <Link.Preview />
          </Link>
        </>
      );
    },
  });
  await act(() => router.push('/item?mode=read'));
  const readKey = result.getRouterState()?.routes[0]?.state?.routes[1]?.key;
  expect(readKey).toMatch(/^item:/);

  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());
  expect(screen.getByText('Item read')).toBeVisible();
  await waitFor(() =>
    expect(nativePreview.mock.lastCall?.[0].previewActivationPath?.path.at(-1)?.key).toMatch(
      /^item:/
    )
  );
  expect(nativePreview.mock.lastCall?.[0].previewActivationPath?.path.at(-1)?.key).not.toBe(
    readKey
  );

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  expect(screen.getByText('Item read')).toBeVisible();
  expect(result.getRouterState()?.routes[0]?.state?.routes[1]?.key).toBe(readKey);

  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());
  await waitFor(() =>
    expect(nativePreview.mock.lastCall?.[0].previewActivationPath?.path.at(-1)?.key).toMatch(
      /^item:/
    )
  );
  // Only the active link receives an activation path for this preview attempt.
  const screenId = nativePreview.mock.lastCall?.[0].previewActivationPath?.path.at(-1)?.key;
  await act(() =>
    nativePreview.mock.lastCall?.[0].onPreviewTapped?.({
      nativeEvent: { screenId },
    })
  );
  expect(screen.getByText('Item edit')).toBeVisible();
  expect(result.getRouterState()?.routes[0]?.state?.index).toBe(1);
  expect(result.getRouterState()?.routes[0]?.state?.routes[1]?.key).toBe(screenId);
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('opens the destination on iPhone when native supplies no prepared screen ID', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    host: () => (
      <>
        <Text>Host</Text>
        <Link href="/detail">
          <Link.Trigger>Open detail</Link.Trigger>
          <Link.Preview>
            <Text>Custom card</Text>
          </Link.Preview>
        </Link>
      </>
    ),
    detail: () => <Text>Detail</Text>,
  });

  await act(() => router.push('/host'));
  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());
  expect(screen.getByText('Custom card')).toBeVisible();

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewTapped?.({ nativeEvent: {} }));

  expect(screen.getByText('Detail')).toBeVisible();

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());
  await act(() => router.back());

  expect(screen.getByText('Host')).toBeVisible();
  expect(screen.queryByText('Custom card', { includeHiddenElements: true })).toBeNull();
});

it('uses the path and query updated while the preview was closed', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [href, setHref] = useState('/users/1?tab=overview');
      return (
        <>
          <Button title="Switch user" onPress={() => setHref('/users/2?tab=activity')} />
          <Link href={href}>
            <Link.Trigger>Open user</Link.Trigger>
            <Link.Preview />
          </Link>
        </>
      );
    },
    'users/[id]': function User() {
      const { id, tab } = useLocalSearchParams();
      return (
        <Text>
          User {id} — {tab}
        </Text>
      );
    },
  });

  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  const popup = within(screen.getByTestId('preview-content'));
  expect(popup.getByText('User 1 — overview')).toBeVisible();

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());
  await fireEvent.press(screen.getByText('Switch user'));
  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  expect(popup.getByText('User 2 — activity')).toBeVisible();
  expect(popup.queryByText('User 1 — overview')).toBeNull();

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewTapped?.({ nativeEvent: {} }));
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());

  expect(screen.getByText('User 2 — activity')).toBeVisible();
});

it('rejects a path change while the preview is open', async () => {
  await renderRouter({
    index: function Home() {
      const [href, setHref] = useState('/users/1');
      return (
        <>
          <Button title="Switch user" onPress={() => setHref('/users/2')} />
          <Link href={href}>
            <Link.Trigger>Open user</Link.Trigger>
            <Link.Preview />
          </Link>
        </>
      );
    },
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      return <Text>User {id}</Text>;
    },
  });

  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  expect(within(screen.getByTestId('preview-content')).getByText('User 1')).toBeVisible();
  const switchUser = screen.getByText('Switch user');
  await expect(async () => await act(() => fireEvent.press(switchUser))).rejects.toThrow(
    new Error(
      'Link does not support changing the href prop after the preview has been opened. Please ensure that the href prop is stable and does not change between renders.'
    )
  );
});

it('updates the open preview when only the query changes', async () => {
  await renderRouter({
    index: function Home() {
      const [tab, setTab] = useState('overview');
      return (
        <>
          <Text>Home</Text>
          <Button title="Select activity" onPress={() => setTab('activity')} />
          <Link href={`/users/42?tab=${tab}`}>
            <Link.Trigger>Open user</Link.Trigger>
            <Link.Preview />
          </Link>
        </>
      );
    },
    'users/[id]': function User() {
      const { id, tab } = useLocalSearchParams();
      return (
        <Text>
          User {id} — {tab}
        </Text>
      );
    },
  });

  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  const popup = within(screen.getByTestId('preview-content'));
  expect(popup.getByText('User 42 — overview')).toBeVisible();

  await fireEvent.press(screen.getByText('Select activity'));

  expect(popup.getByText('User 42 — activity')).toBeVisible();
  expect(screen.getByText('Home')).toBeVisible();

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  expect(popup.getByText('User 42 — activity')).toBeVisible();
  expect(popup.queryByText('User 42 — overview')).toBeNull();
});

it('updates the open preview when only the object href fragment changes', async () => {
  await renderRouter({
    index: function Home() {
      const [fragment, setFragment] = useState('install');
      return (
        <>
          <Button title="Change fragment" onPress={() => setFragment('usage')} />
          <Link href={{ pathname: '/guide', params: { '#': fragment } }}>
            <Link.Trigger>Open guide</Link.Trigger>
            <Link.Preview />
          </Link>
        </>
      );
    },
    guide: function Guide() {
      const { '#': fragment } = useLocalSearchParams();
      return <Text>Guide {fragment}</Text>;
    },
  });

  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  const popup = within(screen.getByTestId('preview-content'));
  expect(popup.getByText('Guide install')).toBeVisible();

  await fireEvent.press(screen.getByText('Change fragment'));

  expect(popup.getByText('Guide usage')).toBeVisible();
});

it('requires a trigger for an internal preview', async () => {
  await expect(
    renderRouter({
      index: () => (
        <Link href="/detail">
          <Link.Preview />
        </Link>
      ),
      detail: () => <Text>Detail</Text>,
    })
  ).rejects.toThrow(
    new Error(
      'When you use Link.Preview, you must use Link.Trigger to specify the trigger element.'
    )
  );

  await renderRouter({
    index: () => (
      <Link href="/detail">
        <Link.Trigger>Open detail</Link.Trigger>
        <Link.Preview />
      </Link>
    ),
    detail: () => <Text>Detail</Text>,
  });

  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  expect(within(screen.getByTestId('preview-content')).getByText('Detail')).toBeVisible();
});

it('rejects preview with replace', async () => {
  await expect(
    renderRouter({
      index: () => (
        <Link href="/detail" replace>
          <Link.Trigger>Open detail</Link.Trigger>
          <Link.Preview />
        </Link>
      ),
      detail: () => <Text>Detail</Text>,
    })
  ).rejects.toThrow(new Error('Using replace links with preview is not supported'));
});

it('opens an external string href as an ordinary link', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await renderRouter({
    index: () => (
      <>
        <Text>Home</Text>
        <Link href="https://example.com/help">
          <Link.Trigger>Open help</Link.Trigger>
          <Link.Preview>
            <Text>Help card</Text>
          </Link.Preview>
        </Link>
      </>
    ),
  });

  const link = screen.getByText('Open help');
  expect(link).toBeVisible();
  expect(screen.queryByText('Help card', { includeHiddenElements: true })).toBeNull();

  await fireEvent.press(link);

  expect(openURL).toHaveBeenCalledTimes(1);
  expect(openURL).toHaveBeenCalledWith('https://example.com/help');
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByTestId('preview-host', { includeHiddenElements: true })).toBeNull();
});

it.skip('opens an external object href without creating a preview host', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await renderRouter({
    index: () => (
      <>
        <Text>Home</Text>
        <Link href={{ pathname: 'https://example.com/help', params: { page: '1' } }}>
          <Link.Trigger>Open help</Link.Trigger>
          <Link.Preview>
            <Text>Help card</Text>
          </Link.Preview>
        </Link>
      </>
    ),
  });

  const link = screen.getByText('Open help');
  expect(link).toBeVisible();
  expect(screen.queryByText('Help card', { includeHiddenElements: true })).toBeNull();

  await fireEvent.press(link);

  expect(openURL).toHaveBeenCalledTimes(1);
  expect(openURL).toHaveBeenCalledWith('https://example.com/help?page=1');
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByTestId('preview-host', { includeHiddenElements: true })).toBeNull();
});

it('previews the document-relative destination', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'nested/current': () => (
        <>
          <Text>Current</Text>
          <Link href="./detail">
            <Link.Trigger>Open detail</Link.Trigger>
            <Link.Preview />
          </Link>
        </>
      ),
      'nested/detail': () => <Text>Nested detail</Text>,
      detail: () => <Text>Root detail</Text>,
    },
    { initialUrl: '/nested/current' }
  );

  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  const popup = within(screen.getByTestId('preview-content'));
  expect(popup.getByText('Nested detail')).toBeVisible();
  expect(popup.queryByText('Root detail')).toBeNull();
  expect(screen.getByText('Current')).toBeVisible();

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());
  await fireEvent.press(screen.getByText('Open detail'));

  expect(screen.getByText('Nested detail')).toBeVisible();
});

it('previews a destination in the parent directory', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'nested/chapters/current': () => (
        <>
          <Text>Current chapter</Text>
          <Link href="../detail">
            <Link.Trigger>Open detail</Link.Trigger>
            <Link.Preview />
          </Link>
        </>
      ),
      'nested/detail': () => <Text>Nested detail</Text>,
      detail: () => <Text>Root detail</Text>,
    },
    { initialUrl: '/nested/chapters/current' }
  );

  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  const popup = within(screen.getByTestId('preview-content'));
  expect(popup.getByText('Nested detail')).toBeVisible();
  expect(popup.queryByText('Root detail')).toBeNull();
  expect(screen.getByText('Current chapter')).toBeVisible();
});

it.skip('previews the directory-relative destination', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      catalog: () => (
        <>
          <Text>Catalog</Text>
          <Link href="./detail" relativeToDirectory>
            <Link.Trigger>Open detail</Link.Trigger>
            <Link.Preview />
          </Link>
        </>
      ),
      'catalog/detail': () => <Text testID="destination">Catalog detail</Text>,
      detail: () => <Text testID="destination">Root detail</Text>,
    },
    { initialUrl: '/catalog' }
  );

  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  const destination = within(screen.getByTestId('preview-content')).getByTestId('destination');
  expect(destination).toBeVisible();
  const previewText = destination.props.children;
  expect(screen.getByText('Catalog')).toBeVisible();

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());
  await fireEvent.press(screen.getByText('Open detail'));

  expect(screen.getByText('Catalog detail')).toBeVisible();
  expect(previewText).toBe('Catalog detail');
});

it.skip('commits to the directory-relative destination', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      catalog: () => (
        <>
          <Text>Catalog</Text>
          <Link href="./detail" relativeToDirectory>
            <Link.Trigger>Open detail</Link.Trigger>
            <Link.Preview>
              <Text>Detail card</Text>
            </Link.Preview>
          </Link>
        </>
      ),
      'catalog/detail': () => <Text testID="destination">Catalog detail</Text>,
      detail: () => <Text testID="destination">Root detail</Text>,
    },
    { initialUrl: '/catalog' }
  );

  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());
  expect(screen.getByText('Detail card')).toBeVisible();

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewTapped?.({ nativeEvent: {} }));
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());

  const committed = screen.getByTestId('destination');
  expect(committed).toBeVisible();
  const committedText = committed.props.children;

  await act(() => router.back());
  expect(screen.getByText('Catalog')).toBeVisible();

  await fireEvent.press(screen.getByText('Open detail'));

  expect(screen.getByText('Catalog detail')).toBeVisible();
  expect(committedText).toBe('Catalog detail');
});

it.skip('preserves the dynamic parent of a relative preview and its commit', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'teams/[team]/summary': () => (
        <>
          <Text>Team summary</Text>
          <Link href="./settings">
            <Link.Trigger>Open settings</Link.Trigger>
            <Link.Preview />
          </Link>
        </>
      ),
      'teams/[team]/settings': function TeamSettings() {
        const { team } = useLocalSearchParams();
        return <Text testID="settings">{`Settings for ${team}`}</Text>;
      },
      'teams/settings': () => <Text testID="settings">General team settings</Text>,
    },
    { initialUrl: '/teams/red/summary' }
  );

  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  const previewed = within(screen.getByTestId('preview-content')).getByTestId('settings');
  expect(previewed).toBeVisible();
  const previewText = previewed.props.children;
  expect(screen.getByText('Team summary')).toBeVisible();

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewTapped?.({ nativeEvent: {} }));
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());

  expect(screen.getByText('Settings for red')).toBeVisible();

  await act(() => router.back());
  await fireEvent.press(screen.getByText('Open settings'));

  expect(screen.getByText('Settings for red')).toBeVisible();
  expect(previewText).toBe('Settings for red');
});

it('previews the app unmatched screen for a missing destination', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    host: () => (
      <Link href="/missing">
        <Link.Trigger>Open missing page</Link.Trigger>
        <Link.Preview />
      </Link>
    ),
    '+not-found': () => <Text>Page missing</Text>,
  });

  await act(() => router.push('/host'));
  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  expect(within(screen.getByTestId('preview-content')).getByText('Page missing')).toBeVisible();

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());
  await act(() => router.back());

  expect(screen.getByText('Home')).toBeVisible();
});

it('shows guarded preview content only after the guard opens', async () => {
  await renderRouter({
    _layout: function Layout() {
      const [allowed, setAllowed] = useState(false);
      return (
        <>
          <Button title="Allow detail" onPress={() => setAllowed(true)} />
          <Stack>
            <Stack.Protected guard={allowed}>
              <Stack.Screen name="detail" />
            </Stack.Protected>
          </Stack>
        </>
      );
    },
    index: () => (
      <>
        <Text>Home</Text>
        <Link href="/detail">
          <Link.Trigger>Open detail</Link.Trigger>
          <Link.Preview />
        </Link>
      </>
    ),
    detail: () => <Text>Private detail</Text>,
  });

  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  const popup = within(screen.getByTestId('preview-content'));
  expect(popup.queryByText('Private detail', { includeHiddenElements: true })).toBeNull();
  expect(screen.getByText('Home')).toBeVisible();

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());
  await fireEvent.press(screen.getByText('Allow detail'));
  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  expect(popup.getByText('Private detail')).toBeVisible();
});

it('renders an inner link trigger without nesting a native preview host', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link href="/detail">
        <Link.Trigger>Open detail</Link.Trigger>
        <Link.Preview />
      </Link>
    ),
    detail: () => (
      <View testID="detail">
        <Link href="/settings">
          <Link.Trigger>Open settings</Link.Trigger>
          <Link.Preview />
        </Link>
      </View>
    ),
    settings: () => <Text>Settings</Text>,
  });

  const popup = within(screen.getByTestId('preview-content'));
  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  const destination = within(popup.getByTestId('detail'));
  expect(destination.getByText('Open settings')).toBeVisible();
  expect(destination.queryByTestId('preview-host', { includeHiddenElements: true })).toBeNull();
});

it.skip('commits an explicit push to a new visit of the same screen', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      detail: function Detail() {
        const [status, setStatus] = useState('Detail');
        return (
          <>
            <Text>{status}</Text>
            <Button title="Mark detail" onPress={() => setStatus('Marked detail')} />
            <Link href="/detail" push>
              <Link.Trigger>Open new detail</Link.Trigger>
              <Link.Preview>
                <Text>Detail card</Text>
              </Link.Preview>
            </Link>
          </>
        );
      },
    },
    { initialUrl: '/detail' }
  );

  await fireEvent.press(screen.getByText('Mark detail'));
  await fireEvent(screen.getByTestId('preview-host'), 'willPreviewOpen');

  const previewHost = screen.getByTestId('preview-host');
  expect(screen.getByText('Detail card')).toBeVisible();

  await fireEvent(previewHost, 'previewTapped', { nativeEvent: {} });
  await fireEvent(previewHost, 'previewWillClose');
  await fireEvent(previewHost, 'previewDidClose');

  expect(screen.getByText('Detail')).toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('Marked detail')).toBeVisible();
});

it('reports the activation path for the correct preloaded route with duplicate names', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    index: function Home() {
      const router = useRouter();
      return (
        <>
          <Text>Home</Text>
          <Button
            title="Prepare A and C"
            onPress={() => {
              router.prefetch('/slotA/test');
              router.prefetch('/slotC/test');
            }}
          />
          <Link prefetch href="/slotB/test">
            <Link.Trigger>Open B</Link.Trigger>
            <Link.Preview />
          </Link>
        </>
      );
    },
    'slotA/_layout': () => <Slot />,
    'slotB/_layout': () => <Slot />,
    'slotC/_layout': () => <Slot />,
    'slotA/test': () => <Text>Detail A</Text>,
    'slotB/test': () => <Text>Detail B</Text>,
    'slotC/test': () => <Text>Detail C</Text>,
  });

  await fireEvent.press(screen.getByText('Prepare A and C'));
  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  expect(screen.getByText('Home')).toBeVisible();
  expect(within(screen.getByTestId('preview-content')).getByText('Detail B')).toBeVisible();

  await waitFor(() => {
    expect(nativePreview.mock.lastCall?.[0].previewActivationPath?.path).toHaveLength(2);
  });
  const props = nativePreview.mock.lastCall?.[0];
  // The second key selects the B layout, whose child has the same name as the other preloads.
  expect(props?.previewActivationPath?.path[1]?.key).toMatch(/^slotB:[-\w]+$/);
  expect(props).not.toHaveProperty('nextScreenId');
  expect(props).not.toHaveProperty('tabPath');
  expect(warn).not.toHaveBeenCalled();
});

it('reports the activation path for the correct nested dynamic route with duplicate names', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    index: function Home() {
      const router = useRouter();
      return (
        <>
          <Text>Home</Text>
          <Button
            title="Prepare A and C"
            onPress={() => {
              router.prefetch('/slotA/test0/test');
              router.prefetch('/slotC/test0/test');
            }}
          />
          <Link prefetch href="/slotB/test0/test">
            <Link.Trigger>Open B</Link.Trigger>
            <Link.Preview />
          </Link>
        </>
      );
    },
    'slotA/[xyz]/_layout': () => <Slot />,
    'slotB/[xyz]/_layout': () => <Slot />,
    'slotC/[xyz]/_layout': () => <Slot />,
    'slotA/[xyz]/test': () => <Text>Detail A</Text>,
    'slotB/[xyz]/test': () => <Text>Detail B</Text>,
    'slotC/[xyz]/test': () => <Text>Detail C</Text>,
  });

  await fireEvent.press(screen.getByText('Prepare A and C'));
  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  expect(screen.getByText('Home')).toBeVisible();
  expect(within(screen.getByTestId('preview-content')).getByText('Detail B')).toBeVisible();

  await waitFor(() => {
    expect(nativePreview.mock.lastCall?.[0].previewActivationPath?.path).toHaveLength(2);
  });
  const props = nativePreview.mock.lastCall?.[0];
  // The second key selects the dynamic B layout.
  expect(props?.previewActivationPath?.path[1]?.key).toMatch(/^slotB\/\[xyz\]:[-\w]+$/);
  expect(props).not.toHaveProperty('nextScreenId');
  expect(props).not.toHaveProperty('tabPath');
  expect(warn).not.toHaveBeenCalled();
});

it('reports an activation path across native tabs', async () => {
  await renderRouter({
    _layout: () => (
      <NativeTabs>
        <NativeTabs.Trigger name="index" />
        <NativeTabs.Trigger name="second" />
      </NativeTabs>
    ),
    index: () => (
      <Link href="/second">
        <Link.Trigger>Open second</Link.Trigger>
        <Link.Preview />
      </Link>
    ),
    second: () => <Text>Second tab</Text>,
  });

  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  expect(within(screen.getByTestId('preview-content')).getByText('Second tab')).toBeVisible();
  expect(screen.getByText('Open second')).toBeVisible();

  await waitFor(() => {
    expect(nativePreview.mock.lastCall?.[0].previewActivationPath?.path).toHaveLength(2);
  });
  // The second key selects the destination tab.
  expect(nativePreview.mock.lastCall?.[0].previewActivationPath?.path[1]?.key).toMatch(
    /^second:[-\w]+$/
  );
});

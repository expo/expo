import { act, fireEvent, screen, within } from '@testing-library/react-native';
import type { ComponentProps, Dispatch, SetStateAction } from 'react';
import { StrictMode, useState } from 'react';
import { Button, Platform, Text, View } from 'react-native';
import {
  type HeaderBarButtonItemMenuAction,
  type HeaderBarButtonItemSubmenu,
  type HeaderBarButtonItemWithAction,
  type HeaderBarButtonItemWithMenu,
  ScreenStackHeaderRightView,
  ScreenStackItem,
} from 'react-native-screens';

import { useLocalSearchParams } from '../../../hooks';
import { router } from '../../../imperative-api';
import { NativeLinkPreviewAction } from '../../../link/preview/native';
import { renderRouter } from '../../../testing-library';
import { RouterToolbarHost, RouterToolbarItem } from '../../../toolbar/native';
import Stack from '../../StackClient';

jest.mock('../../../toolbar/native', () => {
  const { View }: typeof import('react-native') = jest.requireActual('react-native');
  return {
    RouterToolbarHost: jest.fn(({ children }) => (
      <View testID="RouterToolbarHost">{children}</View>
    )),
    RouterToolbarItem: jest.fn((props) => <View testID="RouterToolbarItem" {...props} />),
  };
});

jest.mock('react-native-screens', () => {
  const actualScreens: typeof import('react-native-screens') =
    jest.requireActual('react-native-screens');
  const { View }: typeof import('react-native') = jest.requireActual('react-native');
  return {
    ...actualScreens,
    ScreenStackItem: jest.fn((props: ComponentProps<typeof ScreenStackItem>) => (
      <actualScreens.ScreenStackItem {...props} />
    )),
    ScreenStackHeaderRightView: ({
      children,
      hidesSharedBackground,
    }: ComponentProps<typeof ScreenStackHeaderRightView>) => (
      <View testID="right-header" {...{ hidesSharedBackground }}>
        {children}
      </View>
    ),
    ScreenStackHeaderSearchBarView: () => <View testID="header-search" />,
  };
});

jest.mock('../../../link/preview/native', () => {
  const { View }: typeof import('react-native') = jest.requireActual('react-native');
  return {
    ...jest.requireActual('../../../link/preview/native'),
    NativeLinkPreviewAction: (props: ComponentProps<typeof NativeLinkPreviewAction>) => (
      <View testID="preview-action" {...props} />
    ),
  };
});

const MockedRouterToolbarHost = jest.mocked(RouterToolbarHost);
const MockedRouterToolbarItem = jest.mocked(RouterToolbarItem);
const MockedScreenStackItem = jest.mocked(ScreenStackItem);

beforeEach(() => {
  jest.clearAllMocks();
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('Stack.Toolbar integration tests', () => {
  describe('nested toolbar prevention', () => {
    let consoleErrorSpy: jest.SpyInstance;

    beforeEach(() => {
      consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
      consoleErrorSpy.mockRestore();
    });

    it('throws error when toolbar is nested inside another toolbar', async () => {
      await expect(async () => {
        await renderRouter({
          index: () => (
            <>
              <Stack.Toolbar placement="bottom">
                <Stack.Toolbar>
                  <Stack.Toolbar.Button icon="star" />
                </Stack.Toolbar>
              </Stack.Toolbar>
              <View testID="index" />
            </>
          ),
        });
      }).rejects.toThrow('Stack.Toolbar cannot be nested inside another Stack.Toolbar.');
    });
  });

  describe('left/right placement from layout', () => {
    it('forwards axisBehavior to headerRightBarButtonItems for a right toolbar', async () => {
      await renderRouter({
        _layout: () => (
          <Stack>
            <Stack.Screen name="index">
              <Stack.Toolbar placement="right">
                <Stack.Toolbar.Button icon="questionmark.circle" axisBehavior="horizontalOnly">
                  Help
                </Stack.Toolbar.Button>
              </Stack.Toolbar>
            </Stack.Screen>
          </Stack>
        ),
        index: () => <View testID="index" />,
      });

      expect(screen.getByTestId('index')).toBeVisible();

      const items = MockedScreenStackItem.mock.calls[0]![0].headerConfig?.headerRightBarButtonItems;
      expect(items?.[0]).toMatchObject({
        axisBehavior: 'horizontalOnly',
      });
    });

    it('shows a hidden header and registers both layout toolbar sides', async () => {
      await renderRouter({
        _layout: () => (
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="index">
              <Stack.Toolbar placement="left">
                <Stack.Toolbar.Button icon="sidebar.left" />
              </Stack.Toolbar>
              <Stack.Toolbar placement="right">
                <Stack.Toolbar.Button icon="gear" />
              </Stack.Toolbar>
            </Stack.Screen>
          </Stack>
        ),
        index: () => <View testID="index" />,
      });

      expect(screen.getByTestId('index')).toBeVisible();

      const headerConfig = MockedScreenStackItem.mock.lastCall?.[0].headerConfig;
      expect(headerConfig?.hidden).toBe(false);
      expect(screen.queryByTestId('RouterToolbarHost')).toBeNull();
      const leftItems = headerConfig?.headerLeftBarButtonItems;
      const rightItems = headerConfig?.headerRightBarButtonItems;

      expect(leftItems).toHaveLength(1);
      expect(leftItems?.[0]).toMatchObject({
        type: 'button',
        icon: { type: 'sfSymbol', name: 'sidebar.left' },
      });

      expect(rightItems).toHaveLength(1);
      expect(rightItems?.[0]).toMatchObject({
        type: 'button',
        icon: { type: 'sfSymbol', name: 'gear' },
      });
    });

    it('renders custom left content for asChild left toolbar', async () => {
      await renderRouter({
        _layout: () => (
          <Stack>
            <Stack.Screen name="index">
              <Stack.Toolbar placement="left" asChild>
                <Text testID="custom-left">Custom Left</Text>
              </Stack.Toolbar>
            </Stack.Screen>
          </Stack>
        ),
        index: () => <View testID="index" />,
      });

      expect(screen.getByTestId('index')).toBeVisible();
      expect(screen.getByTestId('custom-left')).toBeVisible();
    });

    it('renders interactive asChild content in the right header', async () => {
      await renderRouter({
        _layout: () => (
          <Stack>
            <Stack.Screen name="index">
              <Stack.Toolbar placement="right" asChild>
                <Button
                  title="Open filters"
                  onPress={() => router.setParams({ filters: 'Filters opened' })}
                />
              </Stack.Toolbar>
            </Stack.Screen>
          </Stack>
        ),
        index: function Home() {
          const { filters } = useLocalSearchParams<{ filters?: string }>();
          return <Text>{filters ?? 'Home'}</Text>;
        },
      });

      expect(screen.getByText('Home')).toBeVisible();
      const header = within(screen.getByTestId('right-header'));
      await fireEvent.press(header.getByRole('button', { name: 'Open filters' }));
      expect(screen.getByText('Filters opened')).toBeVisible();
      expect(
        MockedScreenStackItem.mock.lastCall?.[0].headerConfig?.headerRightBarButtonItems
      ).toBeUndefined();
    });
  });

  describe('invalid children warning', () => {
    let consoleSpy: jest.SpyInstance;

    beforeEach(() => {
      consoleSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
      consoleSpy.mockRestore();
    });

    it('warns about invalid children in left/right placement', async () => {
      await renderRouter({
        _layout: () => (
          <Stack>
            <Stack.Screen name="index">
              <Stack.Toolbar placement="right">
                <Text>Invalid Child</Text>
                <Stack.Toolbar.Button icon="star" />
              </Stack.Toolbar>
            </Stack.Screen>
          </Stack>
        ),
        index: () => <View testID="index" />,
      });

      expect(consoleSpy).toHaveBeenCalledWith(
        'Stack.Toolbar with placement="right" only accepts <Stack.Toolbar.Button>, <Stack.Toolbar.Menu>, <Stack.Toolbar.View>, and <Stack.Toolbar.Spacer> as children. Found invalid children: Text'
      );
    });
  });

  describe('bottom toolbar from layout throws error', () => {
    let consoleErrorSpy: jest.SpyInstance;

    beforeEach(() => {
      consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
      consoleErrorSpy.mockRestore();
    });

    it('throws error when bottom toolbar is in layout', async () => {
      await expect(async () => {
        await renderRouter({
          _layout: () => (
            <Stack>
              <Stack.Screen name="index">
                <Stack.Toolbar placement="bottom">
                  <Stack.Toolbar.Button icon="star" />
                </Stack.Toolbar>
              </Stack.Screen>
            </Stack>
          ),
          index: () => <View testID="index" />,
        });
      }).rejects.toThrow(
        'Stack.Toolbar with placement="bottom" cannot be used inside Stack.Screen.'
      );
    });
  });

  describe('screen with toolbar and other components', () => {
    it('passes title and toolbar items to ScreenStackItem', async () => {
      await renderRouter({
        _layout: () => (
          <Stack>
            <Stack.Screen name="index">
              <Stack.Screen.Title>Page Title {1}</Stack.Screen.Title>
              <Stack.Toolbar placement="right">
                <Stack.Toolbar.Button icon="gear" />
              </Stack.Toolbar>
            </Stack.Screen>
          </Stack>
        ),
        index: () => <View testID="index" />,
      });

      expect(screen.getByTestId('index')).toBeVisible();

      const headerConfig = MockedScreenStackItem.mock.calls[0]![0].headerConfig;
      expect(headerConfig?.title).toBe('Page Title 1');

      const rightItems = headerConfig?.headerRightBarButtonItems;
      expect(rightItems).toHaveLength(1);
      expect(rightItems?.[0]).toMatchObject({
        type: 'button',
        icon: { type: 'sfSymbol', name: 'gear' },
      });
    });

    it('passes back button config and toolbar items to ScreenStackItem', async () => {
      await renderRouter({
        _layout: () => (
          <Stack>
            <Stack.Screen name="index">
              <Stack.Screen.BackButton style={{ fontSize: 18 }} />
              <Stack.Toolbar placement="right">
                <Stack.Toolbar.Button icon="gear" />
              </Stack.Toolbar>
            </Stack.Screen>
          </Stack>
        ),
        index: () => <View testID="index" />,
      });

      expect(screen.getByTestId('index')).toBeVisible();

      const headerConfig = MockedScreenStackItem.mock.calls[0]![0].headerConfig;
      expect(headerConfig?.backTitleFontSize).toBe(18);

      const rightItems = headerConfig?.headerRightBarButtonItems;
      expect(rightItems).toHaveLength(1);
      expect(rightItems?.[0]).toMatchObject({
        type: 'button',
        icon: { type: 'sfSymbol', name: 'gear' },
      });
    });
  });

  describe('route hidden by Activity', () => {
    it('keeps toolbar items while Activity hides the route', async () => {
      await renderRouter({
        _layout: () => <Stack activityEnabled={1} />,
        index: () => (
          <>
            <Stack.Toolbar placement="right">
              <Stack.Toolbar.Button icon="star" />
            </Stack.Toolbar>
            <Stack.Toolbar>
              <Stack.Toolbar.Button icon="heart" />
            </Stack.Toolbar>
            <View testID="index" />
          </>
        ),
        other: () => (
          <>
            <Stack.Toolbar placement="right">
              <Stack.Toolbar.Button icon="gear">Details settings</Stack.Toolbar.Button>
            </Stack.Toolbar>
            <Text>Details</Text>
          </>
        ),
      });

      await act(() => router.push('/other'));

      expect(screen.getByText('Details')).toBeVisible();
      const detailsHeader = MockedScreenStackItem.mock.calls.findLast(([props]) =>
        props.screenId.startsWith('other:')
      )?.[0].headerConfig;
      expect(detailsHeader?.headerRightBarButtonItems).toEqual([
        expect.objectContaining({ type: 'button', title: 'Details settings' }),
      ]);
      expect(
        screen.getByTestId('RouterToolbarItem', { includeHiddenElements: true })
      ).not.toBeVisible();

      expect(screen.getByTestId('index', { includeHiddenElements: true })).not.toBeVisible();
      expect(
        MockedScreenStackItem.mock.calls.findLast(([props]) =>
          props.screenId.startsWith('index:')
        )?.[0].headerConfig?.headerRightBarButtonItems
      ).toEqual([
        expect.objectContaining({ type: 'button', icon: { type: 'sfSymbol', name: 'star' } }),
      ]);
      expect(
        screen.getAllByTestId('RouterToolbarItem', { includeHiddenElements: true })
      ).toHaveLength(1);

      await act(() => router.back());

      expect(screen.getByTestId('index')).toBeVisible();
      expect(
        MockedScreenStackItem.mock.calls.findLast(([props]) =>
          props.screenId.startsWith('index:')
        )?.[0].headerConfig?.headerRightBarButtonItems
      ).toEqual([
        expect.objectContaining({ type: 'button', icon: { type: 'sfSymbol', name: 'star' } }),
      ]);
      expect(screen.getAllByTestId('RouterToolbarItem')).toHaveLength(1);
      expect(MockedRouterToolbarItem).toHaveBeenLastCalledWith(
        expect.objectContaining({ systemImageName: 'heart' }),
        undefined
      );
    });

    it('keeps toolbar items while Activity hides the route in a transition', async () => {
      await renderRouter({
        _layout: () => <Stack activityEnabled={1} />,
        index: () => (
          <>
            <Stack.Toolbar placement="right">
              <Stack.Toolbar.Button icon="star" />
            </Stack.Toolbar>
            <Stack.Toolbar>
              <Stack.Toolbar.Button icon="heart" />
            </Stack.Toolbar>
            <View testID="index" />
          </>
        ),
        other: () => <View testID="other" />,
      });

      await act(() => router.push('/other', { inTransition: true }));

      expect(screen.getByTestId('index', { includeHiddenElements: true })).not.toBeVisible();
      expect(
        MockedScreenStackItem.mock.calls.findLast(([props]) =>
          props.screenId.startsWith('index:')
        )?.[0].headerConfig?.headerRightBarButtonItems
      ).toEqual([
        expect.objectContaining({ type: 'button', icon: { type: 'sfSymbol', name: 'star' } }),
      ]);

      await act(() => router.back({ inTransition: true }));

      expect(screen.getByTestId('index')).toBeVisible();
      expect(
        MockedScreenStackItem.mock.calls.findLast(([props]) =>
          props.screenId.startsWith('index:')
        )?.[0].headerConfig?.headerRightBarButtonItems
      ).toEqual([
        expect.objectContaining({ type: 'button', icon: { type: 'sfSymbol', name: 'star' } }),
      ]);
      expect(screen.getAllByTestId('RouterToolbarItem')).toHaveLength(1);

      await act(() => router.push('/other', { inTransition: true }));
      await act(() => router.back({ inTransition: true }));

      expect(
        MockedScreenStackItem.mock.calls.findLast(([props]) =>
          props.screenId.startsWith('index:')
        )?.[0].headerConfig?.headerRightBarButtonItems
      ).toEqual([
        expect.objectContaining({ type: 'button', icon: { type: 'sfSymbol', name: 'star' } }),
      ]);
    });

    it('keeps toolbar items while Activity hides the route in StrictMode', async () => {
      await renderRouter({
        _layout: () => (
          <StrictMode>
            <Stack activityEnabled={1} />
          </StrictMode>
        ),
        index: () => (
          <>
            <Stack.Toolbar placement="right">
              <Stack.Toolbar.Button icon="star" />
            </Stack.Toolbar>
            <View testID="index" />
          </>
        ),
        other: () => <View testID="other" />,
      });

      await act(() => router.push('/other'));

      expect(
        MockedScreenStackItem.mock.calls.findLast(([props]) =>
          props.screenId.startsWith('index:')
        )?.[0].headerConfig?.headerRightBarButtonItems
      ).toEqual([
        expect.objectContaining({ type: 'button', icon: { type: 'sfSymbol', name: 'star' } }),
      ]);

      await act(() => router.back());

      expect(
        MockedScreenStackItem.mock.calls.findLast(([props]) =>
          props.screenId.startsWith('index:')
        )?.[0].headerConfig?.headerRightBarButtonItems
      ).toEqual([
        expect.objectContaining({ type: 'button', icon: { type: 'sfSymbol', name: 'star' } }),
      ]);
    });

    it('sets toolbar items of a route hidden from its first render', async () => {
      await renderRouter(
        {
          _layout: {
            unstable_settings: { anchor: 'index' },
            default: () => <Stack activityEnabled={1} />,
          },
          index: () => (
            <>
              <Stack.Toolbar placement="right">
                <Stack.Toolbar.Button icon="star" />
              </Stack.Toolbar>
              <Stack.Toolbar>
                <Stack.Toolbar.Button icon="heart" />
              </Stack.Toolbar>
              <View testID="index" />
            </>
          ),
          other: () => <View testID="other" />,
        },
        { initialUrl: '/other' }
      );
      await act(() => jest.runAllTicks());

      expect(screen.getByTestId('index', { includeHiddenElements: true })).not.toBeVisible();
      // A hidden subtree runs no layout effects, so header items register from a microtask.
      expect(
        MockedScreenStackItem.mock.calls.findLast(([props]) =>
          props.screenId.startsWith('index:')
        )?.[0].headerConfig?.headerRightBarButtonItems
      ).toEqual([
        expect.objectContaining({ type: 'button', icon: { type: 'sfSymbol', name: 'star' } }),
      ]);
      expect(
        screen.getAllByTestId('RouterToolbarItem', { includeHiddenElements: true })
      ).toHaveLength(1);

      await act(() => router.back());

      expect(screen.getByTestId('index')).toBeVisible();
      expect(
        MockedScreenStackItem.mock.calls.findLast(([props]) =>
          props.screenId.startsWith('index:')
        )?.[0].headerConfig?.headerRightBarButtonItems
      ).toEqual([
        expect.objectContaining({ type: 'button', icon: { type: 'sfSymbol', name: 'star' } }),
      ]);
      expect(screen.getAllByTestId('RouterToolbarItem')).toHaveLength(1);
      expect(MockedRouterToolbarItem).toHaveBeenLastCalledWith(
        expect.objectContaining({ systemImageName: 'heart' }),
        undefined
      );
    });

    it('removes toolbar items that mount and unmount while Activity hides the route', async () => {
      let setEditing: Dispatch<SetStateAction<boolean>> = () => {};
      const getIndexItems = () =>
        MockedScreenStackItem.mock.calls.findLast(([props]) =>
          props.screenId.startsWith('index:')
        )?.[0].headerConfig?.headerRightBarButtonItems;

      await renderRouter({
        _layout: () => <Stack activityEnabled={1} />,
        index: function Index() {
          const [editing, updateEditing] = useState(false);
          setEditing = updateEditing;
          return editing ? (
            <Stack.Toolbar placement="right">
              <Stack.Toolbar.Button icon="star" />
            </Stack.Toolbar>
          ) : null;
        },
        other: () => <View testID="other" />,
      });

      await act(() => router.push('/other'));
      await act(() => setEditing(true));
      await act(() => jest.runAllTicks());

      expect(getIndexItems()).toEqual([
        expect.objectContaining({ type: 'button', icon: { type: 'sfSymbol', name: 'star' } }),
      ]);

      await act(() => setEditing(false));
      await act(() => jest.runAllTicks());

      expect(screen.getByTestId('other')).toBeVisible();
      expect(getIndexItems()).toBeUndefined();
    });
  });
});

describe('Stack.Toolbar dynamic placement changes', () => {
  it('left to bottom: clears headerLeftBarButtonItems and uses RouterToolbarHost', async () => {
    let setPlacement: Dispatch<SetStateAction<'left' | 'bottom'>>;

    function TestScreen() {
      const [placement, _setPlacement] = useState<'left' | 'bottom'>('left');
      setPlacement = _setPlacement;
      return (
        <>
          <Stack.Toolbar placement={placement}>
            <Stack.Toolbar.Button icon="star" onPress={() => {}} />
          </Stack.Toolbar>
          <Text testID="content">Content</Text>
        </>
      );
    }

    await renderRouter({
      _layout: () => <Stack />,
      index: TestScreen,
    });

    expect(screen.getByTestId('content')).toBeVisible();

    // Render sequence:
    // [0] Initial layout render
    // [1] Screen component renders with left toolbar options
    expect(MockedScreenStackItem).toHaveBeenCalledTimes(2);
    expect(
      MockedScreenStackItem.mock.calls[1]![0].headerConfig?.headerLeftBarButtonItems
    ).toHaveLength(1);

    // Bottom toolbar uses RouterToolbarHost, not called yet
    expect(MockedRouterToolbarHost).not.toHaveBeenCalled();

    jest.clearAllMocks();

    await act(() => setPlacement!('bottom'));

    // Bottom toolbar renders via RouterToolbarHost
    expect(MockedRouterToolbarHost).toHaveBeenCalledTimes(1);

    // RouterToolbarItem is called with correct icon (systemImageName for SF Symbol)
    expect(MockedRouterToolbarItem).toHaveBeenCalledTimes(1);
    expect(MockedRouterToolbarItem.mock.calls[0]![0].systemImageName).toBe('star');

    // Render sequence after placement change:
    // Composition cleanup removes headerLeftBarButtonItems
    expect(MockedScreenStackItem).toHaveBeenCalledTimes(1);
    expect(
      MockedScreenStackItem.mock.calls[0]![0].headerConfig?.headerLeftBarButtonItems
    ).toBeUndefined();
  });

  it('bottom to right: stops using RouterToolbarHost and populates headerRightBarButtonItems', async () => {
    let setPlacement: Dispatch<SetStateAction<'bottom' | 'right'>>;

    function TestScreen() {
      const [placement, _setPlacement] = useState<'bottom' | 'right'>('bottom');
      setPlacement = _setPlacement;
      return (
        <>
          <Stack.Toolbar placement={placement}>
            <Stack.Toolbar.Button icon="star" onPress={() => {}} />
          </Stack.Toolbar>
          <Text testID="content">Content</Text>
        </>
      );
    }

    await renderRouter({
      _layout: () => <Stack />,
      index: TestScreen,
    });

    expect(screen.getByTestId('content')).toBeVisible();

    // Initial render with bottom placement uses RouterToolbarHost
    expect(MockedRouterToolbarHost).toHaveBeenCalledTimes(1);

    // RouterToolbarItem is called with correct icon (systemImageName for SF Symbol)
    expect(MockedRouterToolbarItem).toHaveBeenCalledTimes(1);
    expect(MockedRouterToolbarItem.mock.calls[0]![0].systemImageName).toBe('star');

    // No header bar button items should be set (bottom doesn't use them)
    // All initial calls should have no right bar button items
    expect(
      MockedScreenStackItem.mock.lastCall?.[0].headerConfig?.headerRightBarButtonItems
    ).toBeUndefined();

    jest.clearAllMocks();

    await act(() => setPlacement!('right'));

    // Render sequence after placement change:
    // [0] Right toolbar sets headerRightBarButtonItems
    expect(MockedScreenStackItem).toHaveBeenCalledTimes(1);
    const headerConfigAfter = MockedScreenStackItem.mock.calls[0]![0].headerConfig;
    expect(headerConfigAfter?.headerRightBarButtonItems).toHaveLength(1);
    expect(headerConfigAfter!.headerRightBarButtonItems![0]).toMatchObject({
      icon: { type: 'sfSymbol', name: 'star' },
    });

    // RouterToolbarHost not called after switching away from bottom
    expect(MockedRouterToolbarHost).not.toHaveBeenCalled();
  });

  it('clears the previous toolbar destination when moving from left to right to bottom and back', async () => {
    await renderRouter({
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      index: function Home() {
        const [placement, setPlacement] = useState<'left' | 'right' | 'bottom'>('left');
        return (
          <>
            <Stack.Toolbar placement={placement}>
              <Stack.Toolbar.Button icon="star">Favorite</Stack.Toolbar.Button>
            </Stack.Toolbar>
            <Button title="Move left" onPress={() => setPlacement('left')} />
            <Button title="Move right" onPress={() => setPlacement('right')} />
            <Button title="Move to bottom" onPress={() => setPlacement('bottom')} />
          </>
        );
      },
    });

    // The initial render precedes registration of the page's left toolbar.
    expect(MockedScreenStackItem).toHaveBeenCalledTimes(2);
    expect(MockedScreenStackItem.mock.lastCall?.[0].headerConfig).toMatchObject({
      hidden: false,
      headerLeftBarButtonItems: [{ title: 'Favorite' }],
      headerRightBarButtonItems: undefined,
    });
    expect(screen.queryByTestId('RouterToolbarHost')).toBeNull();

    jest.clearAllMocks();
    await fireEvent.press(screen.getByRole('button', { name: 'Move right' }));

    expect(MockedScreenStackItem).toHaveBeenCalledTimes(1);
    expect(MockedScreenStackItem.mock.lastCall?.[0].headerConfig).toMatchObject({
      hidden: false,
      headerLeftBarButtonItems: undefined,
      headerRightBarButtonItems: [{ title: 'Favorite' }],
    });
    expect(screen.queryByTestId('RouterToolbarHost')).toBeNull();

    jest.clearAllMocks();
    await fireEvent.press(screen.getByRole('button', { name: 'Move to bottom' }));

    expect(MockedScreenStackItem).toHaveBeenCalledTimes(1);
    expect(MockedScreenStackItem.mock.lastCall?.[0].headerConfig).toMatchObject({
      hidden: true,
      headerLeftBarButtonItems: undefined,
      headerRightBarButtonItems: undefined,
    });
    expect(MockedRouterToolbarHost).toHaveBeenCalledTimes(1);
    expect(MockedRouterToolbarItem).toHaveBeenCalledTimes(1);
    const bottom = within(screen.getByTestId('RouterToolbarHost')).getByTestId('RouterToolbarItem');
    expect(bottom.props).toMatchObject({ title: 'Favorite', systemImageName: 'star' });

    jest.clearAllMocks();
    await fireEvent.press(screen.getByRole('button', { name: 'Move left' }));

    expect(MockedScreenStackItem).toHaveBeenCalledTimes(1);
    expect(MockedScreenStackItem.mock.lastCall?.[0].headerConfig).toMatchObject({
      hidden: false,
      headerLeftBarButtonItems: [{ title: 'Favorite' }],
      headerRightBarButtonItems: undefined,
    });
    expect(screen.queryByTestId('RouterToolbarHost')).toBeNull();
  });
});

describe('Stack.Toolbar with navigation', () => {
  it('applies toolbar options after navigation', async () => {
    function IndexScreen() {
      return <Text testID="index">Index</Text>;
    }

    function DetailScreen() {
      return (
        <>
          <Stack.Toolbar placement="right">
            <Stack.Toolbar.Button icon="star" onPress={() => {}} />
          </Stack.Toolbar>
          <Text testID="detail">Detail</Text>
        </>
      );
    }

    await renderRouter({
      _layout: () => <Stack />,
      index: IndexScreen,
      detail: DetailScreen,
    });

    expect(screen.getByTestId('index')).toBeVisible();

    jest.clearAllMocks();

    await act(() => {
      router.push('/detail');
    });

    expect(screen.getByTestId('detail')).toBeVisible();

    // Render sequence after navigation:
    // Multiple renders occur during navigation; the last call should have toolbar options
    expect(MockedScreenStackItem.mock.calls.length).toBeGreaterThanOrEqual(2);

    // Last call should have the toolbar options for the detail screen
    const lastCallIndex = MockedScreenStackItem.mock.calls.length - 1;
    const headerConfig = MockedScreenStackItem.mock.calls[lastCallIndex]![0].headerConfig;
    expect(headerConfig?.headerRightBarButtonItems).toHaveLength(1);
    expect(headerConfig!.headerRightBarButtonItems![0]).toMatchObject({
      icon: { type: 'sfSymbol', name: 'star' },
    });
  });

  it('updates toolbar placement after navigation', async () => {
    let setPlacement: Dispatch<SetStateAction<'left' | 'right'>>;

    function IndexScreen() {
      return <Text testID="index">Index</Text>;
    }

    function DetailScreen() {
      const [placement, _setPlacement] = useState<'left' | 'right'>('left');
      setPlacement = _setPlacement;
      return (
        <>
          <Stack.Toolbar placement={placement}>
            <Stack.Toolbar.Button icon="star" onPress={() => {}} />
          </Stack.Toolbar>
          <Text testID="detail">Detail</Text>
        </>
      );
    }

    await renderRouter({
      _layout: () => <Stack />,
      index: IndexScreen,
      detail: DetailScreen,
    });

    expect(screen.getByTestId('index')).toBeVisible();

    await act(() => {
      router.push('/detail');
    });

    expect(screen.getByTestId('detail')).toBeVisible();

    // After navigation, last call should have left toolbar items
    const lastCallBeforePlacementChange = MockedScreenStackItem.mock.calls.length - 1;
    expect(
      MockedScreenStackItem.mock.calls[lastCallBeforePlacementChange]![0].headerConfig
        ?.headerLeftBarButtonItems
    ).toHaveLength(1);

    jest.clearAllMocks();

    await act(() => setPlacement!('right'));

    expect(MockedScreenStackItem).toHaveBeenCalledTimes(1);
    const headerConfig = MockedScreenStackItem.mock.calls[0]![0].headerConfig;
    expect(headerConfig?.title).toBe('detail');
    expect(headerConfig?.headerLeftBarButtonItems).toBeUndefined();
    expect(headerConfig?.headerRightBarButtonItems).toHaveLength(1);
  });
});

it('updates multiple toolbars correctly when one changes placement', async () => {
  let setRightToolbarPlacement: Dispatch<SetStateAction<'right' | 'bottom'>>;

  function TestScreen() {
    const [rightToolbarPlacement, _setRightToolbarPlacement] = useState<'right' | 'bottom'>(
      'right'
    );
    setRightToolbarPlacement = _setRightToolbarPlacement;
    return (
      <>
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button icon="sidebar.left" onPress={() => {}} />
        </Stack.Toolbar>
        <Stack.Toolbar placement={rightToolbarPlacement}>
          <Stack.Toolbar.Button icon="ellipsis.circle" onPress={() => {}} />
        </Stack.Toolbar>
        <Text testID="content">Content</Text>
      </>
    );
  }

  await renderRouter({
    _layout: () => <Stack />,
    index: TestScreen,
  });

  expect(screen.getByTestId('content')).toBeVisible();

  // Render sequence with two toolbars:
  // [0] Initial layout render
  // [1] toolbar sets options - left and right are batched by React Navigation
  expect(MockedScreenStackItem.mock.calls.length).toBe(2);

  expect(
    MockedScreenStackItem.mock.calls[1]![0].headerConfig?.headerLeftBarButtonItems?.[0]
  ).toMatchObject({ icon: { type: 'sfSymbol', name: 'sidebar.left' } });
  expect(
    MockedScreenStackItem.mock.calls[1]![0].headerConfig!.headerRightBarButtonItems![0]
  ).toMatchObject({ icon: { type: 'sfSymbol', name: 'ellipsis.circle' } });

  jest.clearAllMocks();

  await act(() => setRightToolbarPlacement!('bottom'));

  // RouterToolbarHost called for bottom toolbar
  expect(MockedRouterToolbarHost).toHaveBeenCalledTimes(1);

  // RouterToolbarItem is called with correct icon for the bottom toolbar
  expect(MockedRouterToolbarItem).toHaveBeenCalledTimes(1);
  expect(MockedRouterToolbarItem.mock.calls[0]![0].systemImageName).toBe('ellipsis.circle');

  // Render sequence after changing right to bottom:
  // Composition cleanup removes right items (left toolbar stays)
  expect(MockedScreenStackItem.mock.calls.length).toBeGreaterThanOrEqual(1);

  // Right items cleared via composition cleanup, left items remain
  expect(
    MockedScreenStackItem.mock.calls[0]![0].headerConfig?.headerRightBarButtonItems
  ).toBeUndefined();
  expect(
    MockedScreenStackItem.mock.calls[0]![0].headerConfig?.headerLeftBarButtonItems
  ).toHaveLength(1);
  expect(
    MockedScreenStackItem.mock.calls[0]![0].headerConfig?.headerLeftBarButtonItems?.[0]
  ).toMatchObject({ icon: { type: 'sfSymbol', name: 'sidebar.left' } });
});

it('batched placement changes: ends up in correct final state', async () => {
  let setPlacement: Dispatch<SetStateAction<'left' | 'right' | 'bottom'>>;

  function TestScreen() {
    const [placement, _setPlacement] = useState<'left' | 'right' | 'bottom'>('left');
    setPlacement = _setPlacement;
    return (
      <>
        <Stack.Toolbar placement={placement}>
          <Stack.Toolbar.Button icon="star" onPress={() => {}} />
        </Stack.Toolbar>
        <Text testID="content">Content</Text>
      </>
    );
  }

  await renderRouter({
    _layout: () => <Stack />,
    index: TestScreen,
  });

  expect(screen.getByTestId('content')).toBeVisible();

  jest.clearAllMocks();

  // Rapid changes within single act: left -> right -> bottom -> right
  // React batches these, so only the final state matters
  await act(() => {
    setPlacement!('right');
    setPlacement!('bottom');
    setPlacement!('right');
  });

  // Final state should be right - verify last call has right items
  const lastCall = MockedScreenStackItem.mock.calls.length - 1;
  expect(lastCall).toBeGreaterThanOrEqual(0);
  expect(
    MockedScreenStackItem.mock.calls[lastCall]![0].headerConfig!.headerRightBarButtonItems
  ).toHaveLength(1);
  expect(
    MockedScreenStackItem.mock.calls[lastCall]![0].headerConfig!.headerRightBarButtonItems![0]
  ).toMatchObject({ icon: { type: 'sfSymbol', name: 'star' } });
});

it('updates a composed header button label, icon, and badge', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [button, setButton] = useState<{
        label: string;
        icon: 'bell' | 'archivebox';
        showBadge: boolean;
      }>({ label: 'Inbox', icon: 'bell', showBadge: true });
      return (
        <>
          <Stack.Toolbar placement="right">
            <Stack.Toolbar.Button icon="star">
              <Stack.Toolbar.Label>{button.label}</Stack.Toolbar.Label>
              <Stack.Toolbar.Icon sf={button.icon} />
              {button.showBadge && (
                <Stack.Toolbar.Badge style={{ backgroundColor: 'purple', color: 'yellow' }}>
                  3
                </Stack.Toolbar.Badge>
              )}
            </Stack.Toolbar.Button>
          </Stack.Toolbar>
          <Button
            title="Show archive"
            onPress={() => setButton({ label: 'Archive', icon: 'archivebox', showBadge: false })}
          />
        </>
      );
    },
  });

  expect(
    MockedScreenStackItem.mock.lastCall?.[0].headerConfig?.headerRightBarButtonItems
  ).toMatchObject([
    {
      type: 'button',
      title: 'Inbox',
      icon: { type: 'sfSymbol', name: 'bell' },
      badge: {
        value: '3',
        style: { backgroundColor: 'purple', color: 'yellow' },
      },
    },
  ]);

  await fireEvent.press(screen.getByRole('button', { name: 'Show archive' }));

  const items = MockedScreenStackItem.mock.lastCall?.[0].headerConfig?.headerRightBarButtonItems;
  expect(items).toMatchObject([
    { type: 'button', title: 'Archive', icon: { type: 'sfSymbol', name: 'archivebox' } },
  ]);
  expect(items?.[0]).not.toHaveProperty('badge');
});

it('dispatches header button presses to the current handler', async () => {
  const saveDraft = jest.fn();
  const publish = jest.fn();
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [onPress, setOnPress] = useState(() => () => {
        saveDraft();
        setStatus('Saved draft');
      });
      const [status, setStatus] = useState('Unsaved');
      return (
        <>
          <Stack.Toolbar placement="right">
            <Stack.Toolbar.Button onPress={onPress}>Save</Stack.Toolbar.Button>
          </Stack.Toolbar>
          <Text>{status}</Text>
          <Button
            title="Enable publishing"
            onPress={() =>
              setOnPress(() => () => {
                publish();
                setStatus('Saved published');
              })
            }
          />
        </>
      );
    },
  });

  const draftItem =
    MockedScreenStackItem.mock.lastCall?.[0].headerConfig?.headerRightBarButtonItems?.[0];
  expect(draftItem).toMatchObject({ type: 'button', title: 'Save' });
  // The assertion above establishes the native item's button type.
  const draftButton = draftItem as HeaderBarButtonItemWithAction;
  await act(() => draftButton.onPress());
  expect(screen.getByText('Saved draft')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Enable publishing' }));

  const publishItem =
    MockedScreenStackItem.mock.lastCall?.[0].headerConfig?.headerRightBarButtonItems?.[0];
  expect(publishItem).toMatchObject({ type: 'button', title: 'Save' });
  // The assertion above establishes the native item's button type.
  const publishButton = publishItem as HeaderBarButtonItemWithAction;
  await act(() => publishButton.onPress());
  expect(screen.getByText('Saved published')).toBeVisible();
  expect(saveDraft).toHaveBeenCalledTimes(1);
  expect(publish).toHaveBeenCalledTimes(1);
});

it('opens an inline header submenu with ordered actions and dispatches selection', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [sort, setSort] = useState('Unsorted');
      return (
        <>
          <Stack.Toolbar placement="right">
            <Stack.Toolbar.Menu title="Sort">
              <Stack.Toolbar.Label>Sort records</Stack.Toolbar.Label>
              <Stack.Toolbar.Menu title="Order by" inline>
                <Stack.Toolbar.MenuAction
                  isOn
                  subtitle="Alphabetical"
                  onPress={() => setSort('Sorted by name')}>
                  Name
                </Stack.Toolbar.MenuAction>
                <Stack.Toolbar.MenuAction disabled>Date</Stack.Toolbar.MenuAction>
              </Stack.Toolbar.Menu>
            </Stack.Toolbar.Menu>
          </Stack.Toolbar>
          <Text>{sort}</Text>
        </>
      );
    },
  });

  const item =
    MockedScreenStackItem.mock.lastCall?.[0].headerConfig?.headerRightBarButtonItems?.[0];
  expect(item).toMatchObject({
    type: 'menu',
    title: 'Sort records',
    menu: {
      title: 'Sort',
      items: [
        {
          type: 'submenu',
          title: 'Order by',
          displayInline: true,
          items: [
            { type: 'action', title: 'Name', subtitle: 'Alphabetical', state: 'on' },
            { type: 'action', title: 'Date', disabled: true },
          ],
        },
      ],
    },
  });

  // The assertion above establishes the menu and the types of its nested items.
  const menu = item as HeaderBarButtonItemWithMenu;
  const submenu = menu.menu.items[0] as HeaderBarButtonItemSubmenu;
  const action = submenu.items[0] as HeaderBarButtonItemMenuAction;
  await act(() => action.onPress());
  expect(screen.getByText('Sorted by name')).toBeVisible();
});

it('updates header spacing in native order and removes a hidden button', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [width, setWidth] = useState(16);
      const [hidden, setHidden] = useState(false);
      return (
        <>
          <Stack.Toolbar placement="right">
            <Stack.Toolbar.Button>First</Stack.Toolbar.Button>
            <Stack.Toolbar.Spacer width={width} />
            <Stack.Toolbar.Button hidden={hidden}>Last</Stack.Toolbar.Button>
          </Stack.Toolbar>
          <Button title="Widen spacer" onPress={() => setWidth(24)} />
          <Button title="Hide last button" onPress={() => setHidden(true)} />
        </>
      );
    },
  });

  expect(
    MockedScreenStackItem.mock.lastCall?.[0].headerConfig?.headerRightBarButtonItems
  ).toMatchObject([{ title: 'Last' }, { type: 'spacing', spacing: 16 }, { title: 'First' }]);
  await fireEvent.press(screen.getByRole('button', { name: 'Widen spacer' }));
  expect(
    MockedScreenStackItem.mock.lastCall?.[0].headerConfig?.headerRightBarButtonItems
  ).toMatchObject([{ title: 'Last' }, { type: 'spacing', spacing: 24 }, { title: 'First' }]);
  await fireEvent.press(screen.getByRole('button', { name: 'Hide last button' }));
  expect(
    MockedScreenStackItem.mock.lastCall?.[0].headerConfig?.headerRightBarButtonItems
  ).toMatchObject([{ type: 'spacing', spacing: 24 }, { title: 'First' }]);
});

it('hides and restores a custom header view without removing its sibling button', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [hidden, setHidden] = useState(false);
      return (
        <>
          <Stack.Toolbar placement="right">
            <Stack.Toolbar.Button icon="bell">Alerts</Stack.Toolbar.Button>
            <Stack.Toolbar.View hidesSharedBackground hidden={hidden}>
              <View style={{ width: 40, height: 24 }}>
                <Text>Online</Text>
              </View>
            </Stack.Toolbar.View>
          </Stack.Toolbar>
          <Button title="Toggle status" onPress={() => setHidden(!hidden)} />
        </>
      );
    },
  });

  const header = screen.getByTestId('right-header');
  expect(within(header).getByText('Online')).toBeVisible();
  expect(header.props.hidesSharedBackground).toBe(true);

  await fireEvent.press(screen.getByRole('button', { name: 'Toggle status' }));

  expect(screen.queryByTestId('right-header')).toBeNull();
  expect(
    MockedScreenStackItem.mock.lastCall?.[0].headerConfig?.headerRightBarButtonItems
  ).toMatchObject([{ type: 'button', title: 'Alerts' }]);

  await fireEvent.press(screen.getByRole('button', { name: 'Toggle status' }));

  expect(within(screen.getByTestId('right-header')).getByText('Online')).toBeVisible();
});

it('restores the previous same-side toolbar when the winning toolbar unmounts', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [earlier, setEarlier] = useState(true);
      const [later, setLater] = useState(true);
      const [left, setLeft] = useState(true);
      return (
        <>
          {left && (
            <Stack.Toolbar placement="left">
              <Stack.Toolbar.Button>Back to list</Stack.Toolbar.Button>
            </Stack.Toolbar>
          )}
          {earlier && (
            <Stack.Toolbar placement="right">
              <Stack.Toolbar.Button>Earlier</Stack.Toolbar.Button>
            </Stack.Toolbar>
          )}
          {later && (
            <Stack.Toolbar placement="right">
              <Stack.Toolbar.Button>Later</Stack.Toolbar.Button>
            </Stack.Toolbar>
          )}
          <Text>Home</Text>
          <Button title="Remove later toolbar" onPress={() => setLater(false)} />
          <Button title="Remove earlier toolbar" onPress={() => setEarlier(false)} />
          <Button title="Remove left toolbar" onPress={() => setLeft(false)} />
        </>
      );
    },
  });

  expect(
    MockedScreenStackItem.mock.lastCall?.[0].headerConfig?.headerRightBarButtonItems
  ).toMatchObject([{ title: 'Later' }]);
  expect(
    MockedScreenStackItem.mock.lastCall?.[0].headerConfig?.headerLeftBarButtonItems
  ).toMatchObject([{ title: 'Back to list' }]);

  await fireEvent.press(screen.getByRole('button', { name: 'Remove later toolbar' }));

  expect(
    MockedScreenStackItem.mock.lastCall?.[0].headerConfig?.headerRightBarButtonItems
  ).toMatchObject([{ title: 'Earlier' }]);

  MockedScreenStackItem.mockClear();
  await fireEvent.press(screen.getByRole('button', { name: 'Remove earlier toolbar' }));

  expect(MockedScreenStackItem).toHaveBeenCalledTimes(1);
  expect(
    MockedScreenStackItem.mock.lastCall?.[0].headerConfig?.headerRightBarButtonItems
  ).toBeUndefined();
  expect(
    MockedScreenStackItem.mock.lastCall?.[0].headerConfig?.headerLeftBarButtonItems
  ).toMatchObject([{ title: 'Back to list' }]);

  MockedScreenStackItem.mockClear();
  await fireEvent.press(screen.getByRole('button', { name: 'Remove left toolbar' }));

  expect(MockedScreenStackItem).toHaveBeenCalledTimes(1);
  expect(
    MockedScreenStackItem.mock.lastCall?.[0].headerConfig?.headerLeftBarButtonItems
  ).toBeUndefined();
  expect(screen.getByText('Home')).toBeVisible();
});

it('replaces an asChild layout toolbar with later regular items on the same side', async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="index">
          <Stack.Toolbar placement="right" asChild>
            <Button title="Custom action" onPress={() => {}} />
          </Stack.Toolbar>
          <Stack.Toolbar placement="right">
            <Stack.Toolbar.Button icon="gear">Regular</Stack.Toolbar.Button>
          </Stack.Toolbar>
        </Stack.Screen>
      </Stack>
    ),
    index: () => <Text>Home</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Custom action' })).toBeNull();
  expect(
    MockedScreenStackItem.mock.lastCall?.[0].headerConfig?.headerRightBarButtonItems
  ).toMatchObject([{ type: 'button', title: 'Regular' }]);
});

it('renders ordered native items and dispatches a button press in the default bottom toolbar', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [status, setStatus] = useState('Unsaved');
      return (
        <>
          <Stack.Toolbar>
            <Stack.Toolbar.Button
              icon="square.and.pencil"
              axisBehavior="horizontalOnly"
              onPress={() => setStatus('Draft saved')}>
              Save draft
            </Stack.Toolbar.Button>
            <Stack.Toolbar.Spacer />
            <Stack.Toolbar.Spacer width={16} />
          </Stack.Toolbar>
          <Text>{status}</Text>
        </>
      );
    },
  });

  expect(screen.getByText('Unsaved')).toBeVisible();
  const items = within(screen.getByTestId('RouterToolbarHost')).getAllByTestId('RouterToolbarItem');
  expect(items.map((item) => item.props)).toMatchObject([
    { title: 'Save draft', systemImageName: 'square.and.pencil', axisBehavior: 'horizontalOnly' },
    { type: 'fluidSpacer' },
    { type: 'fixedSpacer', width: 16 },
  ]);

  await fireEvent(items[0]!, 'selected');

  expect(screen.getByText('Draft saved')).toBeVisible();
});

it('dispatches a bottom menu action that keeps its menu presented', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [status, setStatus] = useState('Unpinned');
      return (
        <>
          <Stack.Toolbar>
            <Stack.Toolbar.Menu title="Actions" icon="ellipsis">
              <Stack.Toolbar.Label>More actions</Stack.Toolbar.Label>
              <Stack.Toolbar.MenuAction unstable_keepPresented onPress={() => setStatus('Pinned')}>
                Pin
              </Stack.Toolbar.MenuAction>
            </Stack.Toolbar.Menu>
          </Stack.Toolbar>
          <Text>{status}</Text>
        </>
      );
    },
  });

  expect(screen.getByText('Unpinned')).toBeVisible();
  const [menu, action] = within(screen.getByTestId('RouterToolbarHost')).getAllByTestId(
    'preview-action'
  );
  expect(menu?.props).toMatchObject({ title: 'Actions', label: 'More actions' });
  expect(action?.props).toMatchObject({ title: 'Pin', keepPresented: true });

  await fireEvent(action!, 'selected');

  expect(screen.getByText('Pinned')).toBeVisible();
});

it('reserves and releases an iOS 26 bottom search slot without hiding header search', async () => {
  jest.spyOn(Platform, 'Version', 'get').mockReturnValue('26.0');
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [separate, setSeparate] = useState(false);
      const [hidden, setHidden] = useState(false);
      return (
        <>
          <Stack.SearchBar placeholder="Find notes" />
          <Stack.Toolbar>
            <Stack.Toolbar.Button icon="folder" />
            <Stack.Toolbar.SearchBarSlot
              hidesSharedBackground
              separateBackground={separate}
              hidden={hidden}
            />
            <Stack.Toolbar.Button icon="ellipsis" />
          </Stack.Toolbar>
          <Button title="Separate search background" onPress={() => setSeparate(true)} />
          <Button title="Toggle search slot" onPress={() => setHidden(!hidden)} />
        </>
      );
    },
  });

  const toolbar = within(screen.getByTestId('RouterToolbarHost'));
  expect(toolbar.getAllByTestId('RouterToolbarItem').map((item) => item.props)).toMatchObject([
    { systemImageName: 'folder' },
    { type: 'searchBar', hidesSharedBackground: true, sharesBackground: true },
    { systemImageName: 'ellipsis' },
  ]);

  await fireEvent.press(screen.getByRole('button', { name: 'Separate search background' }));

  expect(toolbar.getAllByTestId('RouterToolbarItem')[1]?.props).toMatchObject({
    type: 'searchBar',
    hidesSharedBackground: true,
    sharesBackground: false,
  });

  await fireEvent.press(screen.getByRole('button', { name: 'Toggle search slot' }));

  expect(toolbar.getAllByTestId('RouterToolbarItem').map((item) => item.props)).toMatchObject([
    { systemImageName: 'folder' },
    { systemImageName: 'ellipsis' },
  ]);
  expect(screen.getByTestId('header-search')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Toggle search slot' }));

  expect(toolbar.getAllByTestId('RouterToolbarItem').map((item) => item.props)).toMatchObject([
    { systemImageName: 'folder' },
    { type: 'searchBar', hidesSharedBackground: true, sharesBackground: false },
    { systemImageName: 'ellipsis' },
  ]);
});

it('omits the bottom search slot before iOS 26', async () => {
  jest.spyOn(Platform, 'Version', 'get').mockReturnValue('25.0');
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <>
        <Stack.Toolbar>
          <Stack.Toolbar.Button icon="folder" />
          <Stack.Toolbar.SearchBarSlot />
        </Stack.Toolbar>
        <Text>Home</Text>
      </>
    ),
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(
    within(screen.getByTestId('RouterToolbarHost'))
      .getAllByTestId('RouterToolbarItem')
      .map((item) => item.props)
  ).toMatchObject([{ systemImageName: 'folder' }]);
});

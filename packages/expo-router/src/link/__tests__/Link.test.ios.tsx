import { screen, act, fireEvent } from '@testing-library/react-native';
import { Platform, Text, View } from 'react-native';

import Stack from '../../layouts/Stack';
import type { ParamListBase, StackNavigationState } from '../../react-navigation/native';
import { renderRouter } from '../../testing-library';
import { Pressable } from '../../views/Pressable';
import { Link } from '../Link';
import { HrefPreview } from '../preview/HrefPreview';
import {
  type NativeLinkPreviewActionProps,
  type NativeLinkPreviewContentProps,
  type NativeLinkPreviewProps,
  NativeLinkPreview,
} from '../preview/native';

jest.mock('../preview/native', () => {
  const { View } = require('react-native');
  return {
    NativeLinkPreview: jest.fn(({ children }: NativeLinkPreviewProps) => (
      <View testID="link-preview-native-view">{children}</View>
    )),
    NativeLinkPreviewContent: jest.fn(({ children }: NativeLinkPreviewContentProps) => (
      <View testID="link-preview-native-preview-view" children={children} />
    )),
    NativeLinkPreviewAction: jest.fn(({ children, onSelected }: NativeLinkPreviewActionProps) => (
      <View testID="link-preview-native-action-view" onPress={onSelected}>
        {children}
      </View>
    )),
    LinkZoomTransitionSource: jest.fn(({ children }) => (
      <View testID="link-zoom-transition-source" children={children} />
    )),
    LinkZoomTransitionAlignmentRectDetector: jest.fn(({ children }) => (
      <View testID="link-zoom-transition-alignment-rect-detector" children={children} />
    )),
    LinkZoomTransitionEnabler: jest.fn(({ children }) => (
      <View testID="link-zoom-transition-enabler" children={children} />
    )),
  };
});

jest.mock('../zoom/ZoomTransitionEnabler', () => {
  const originalModule = jest.requireActual(
    '../zoom/ZoomTransitionEnabler'
  ) as typeof import('../zoom/ZoomTransitionEnabler');
  return {
    ...originalModule,
    isZoomTransitionEnabled: () => true,
  };
});

afterEach(() => {
  jest.useRealTimers();
});

describe('prefetch', () => {
  it('prefetches a protected route when guard is true', async () => {
    const result = await renderRouter({
      index: () => {
        return <Link prefetch href="/test" />;
      },
      test: () => <Text testID="guarded-content">guarded</Text>,
      _layout: () => (
        <Stack>
          <Stack.Protected guard>
            <Stack.Screen name="test" />
          </Stack.Protected>
        </Stack>
      ),
    });

    const innerState = result.getRouterState()?.routes[0]?.state;
    if (!innerState) {
      throw new Error('Expected a stack navigator');
    }
    // The complete initial state stays typeless until this navigator dispatches an action.
    expect((innerState as StackNavigationState<ParamListBase>).routes).toEqual([
      {
        key: expect.stringMatching(/^index:/),
        name: 'index',
        path: '/',
      },
      {
        key: expect.stringMatching(/^test:/),
        name: 'test',
        params: {},
        isPreloaded: true,
      },
    ]);
  });

  it('does not prefetch a protected route when guard is false', async () => {
    const result = await renderRouter({
      index: () => {
        return <Link prefetch href="/test" />;
      },
      test: () => <Text testID="guarded-content">guarded</Text>,
      _layout: () => (
        <Stack>
          <Stack.Protected guard={false}>
            <Stack.Screen name="test" />
          </Stack.Protected>
        </Stack>
      ),
    });

    expect(screen.queryByTestId('guarded-content')).toBeNull();
    const innerState = result.getRouterState()?.routes[0]?.state;
    if (!innerState) {
      throw new Error('Expected a stack navigator');
    }
    // A failing guard blocks its route, so the navigator rejects the preload.
    expect((innerState as StackNavigationState<ParamListBase>).routes).toEqual([
      {
        key: expect.stringMatching(/^index:/),
        name: 'index',
        path: '/',
      },
    ]);
  });
});

describe('Preview', () => {
  describe('Link.Menu', () => {
    it('when Link.Menu items are passed, correct actions are passed to native', async () => {
      const NativeLinkPreviewAction = require('../preview/native').NativeLinkPreviewAction;
      await renderRouter({
        index: () => {
          return (
            <Link prefetch href="/test">
              <Link.Preview />
              <Link.Trigger>Trigger</Link.Trigger>
              <Link.Menu>
                <Link.MenuAction title="Test Item" onPress={() => {}} />
                <Text>Text child</Text>
                <Link.MenuAction title="Second actions" onPress={() => {}} />
              </Link.Menu>
            </Link>
          );
        },
        test: () => <View testID="test-view" />,
      });
      expect(screen.getByTestId('link-preview-native-view')).toBeVisible();
      expect(screen.getAllByTestId('link-preview-native-action-view')).toHaveLength(3);
      expect(NativeLinkPreviewAction.mock.calls[0][0]).toMatchObject({
        title: '',
        children: [expect.any(Object), expect.any(Object)],
        onSelected: expect.any(Function),
      });
      expect(NativeLinkPreviewAction.mock.calls[1][0]).toMatchObject({
        title: 'Test Item',
        onSelected: expect.any(Function),
      });
      expect(NativeLinkPreviewAction.mock.calls[2][0]).toMatchObject({
        title: 'Second actions',
        onSelected: expect.any(Function),
      });
    });
    describe('multiple Link.Menus in single Link', () => {
      it('when there are multiple Link.Menus, only the first one is rendered', async () => {
        const NativeLinkPreviewAction = require('../preview/native').NativeLinkPreviewAction;
        await renderRouter({
          index: () => {
            return (
              <Link prefetch href="/test">
                <Link.Preview />
                <Link.Trigger>Trigger</Link.Trigger>
                <Link.Menu>
                  <Link.MenuAction title="Menu-1-1" onPress={() => {}} />
                  <Link.MenuAction title="Menu-1-2" onPress={() => {}} />
                </Link.Menu>
                <Link.Menu>
                  <Link.MenuAction title="Menu-2-1" onPress={() => {}} />
                  <Link.MenuAction title="Menu-2-2" onPress={() => {}} />
                </Link.Menu>
              </Link>
            );
          },
          test: () => <View testID="test-view" />,
        });
        expect(screen.getByTestId('link-preview-native-view')).toBeVisible();
        expect(screen.getAllByTestId('link-preview-native-action-view')).toHaveLength(3);
        expect(NativeLinkPreviewAction).toHaveBeenCalledTimes(3);
        expect(NativeLinkPreviewAction.mock.calls[0][0]).toEqual({
          title: '',
          children: [expect.any(Object), expect.any(Object)],
          onSelected: expect.any(Function),
          identifier: expect.any(String),
        });
        expect(NativeLinkPreviewAction.mock.calls[1][0]).toMatchObject({
          title: 'Menu-1-1',
          onSelected: expect.any(Function),
          identifier: expect.any(String),
        });
        expect(NativeLinkPreviewAction.mock.calls[2][0]).toMatchObject({
          title: 'Menu-1-2',
          onSelected: expect.any(Function),
          identifier: expect.any(String),
        });
      });
    });
    describe('nested Link.Menus', () => {
      it('correctly creates nested menu actions', async () => {
        const indexIos = require('../preview/native');
        const NativeLinkPreviewAction = indexIos.NativeLinkPreviewAction;

        const action1OnPress = () => {};
        const action2OnPress = () => {};

        await renderRouter({
          index: () => {
            return (
              <View>
                <Link prefetch href="/test">
                  <Link.Preview />
                  <Link.Trigger>Trigger</Link.Trigger>
                  <Link.Menu title="base menu">
                    <Link.MenuAction onPress={action1OnPress}>Action 1</Link.MenuAction>
                    <Link.Menu title="Nested Menu">
                      <Link.MenuAction onPress={action2OnPress}>Action 2</Link.MenuAction>
                    </Link.Menu>
                  </Link.Menu>
                </Link>
              </View>
            );
          },
          test: () => <View testID="test-view" />,
        });

        expect(screen.getByTestId('link-preview-native-view')).toBeVisible();
        expect(screen.getAllByTestId('link-preview-native-action-view')).toHaveLength(4);

        expect(NativeLinkPreviewAction.mock.calls[0][0]).toEqual({
          title: 'base menu',
          children: [expect.any(Object), expect.any(Object)],
          onSelected: expect.any(Function),
          identifier: expect.any(String),
        });
        expect(NativeLinkPreviewAction.mock.calls[1][0]).toMatchObject({
          title: 'Action 1',
          onSelected: expect.any(Function),
          identifier: expect.any(String),
        });
        expect(NativeLinkPreviewAction.mock.calls[2][0]).toMatchObject({
          title: 'Nested Menu',
          children: [expect.any(Object)],
          identifier: expect.any(String),
        });
        expect(NativeLinkPreviewAction.mock.calls[3][0]).toMatchObject({
          title: 'Action 2',
          onSelected: expect.any(Function),
          identifier: expect.any(String),
        });
      });
    });
  });

  it('correctly passes props to child component with asChild, Preview and trigger', async () => {
    const { getByText, getByTestId } = await renderRouter({
      index: () => (
        <Link asChild href="/foo">
          <Link.Preview />
          <Link.Trigger>
            <View testID="pressable">
              <Text testID="inner-text">Button</Text>
            </View>
          </Link.Trigger>
        </Link>
      ),
    });
    const node = getByText('Button');
    expect(node.props).toEqual({
      children: 'Button',
      testID: 'inner-text',
    });

    const pressable = getByTestId('pressable');
    if (Platform.OS === 'web') {
      expect(pressable.props).toEqual(
        expect.objectContaining({
          children: expect.anything(),
          href: '/foo',
          role: 'link',
          testID: 'pressable',
          onClick: expect.any(Function),
        })
      );
    } else {
      expect(pressable.props).toEqual(
        expect.objectContaining({
          children: expect.anything(),
          href: '/foo',
          role: 'link',
          testID: 'pressable',
          onPress: expect.any(Function),
        })
      );
    }
  });
  describe('external links in preview', () => {
    it('when link preview is used with external href, no context menu, and asChild, then normal link is rendered', async () => {
      await renderRouter({
        index: () => (
          <Link href="https://expo.dev" asChild>
            <Link.Trigger>
              <Text>https://expo.dev</Text>
            </Link.Trigger>
            <Link.Preview />
          </Link>
        ),
      });
      expect(screen.getByText('https://expo.dev')).toBeVisible();
      expect(NativeLinkPreview).not.toHaveBeenCalled();
    });
    it('when link is used with external href and context menu, then native link is used', async () => {
      await renderRouter({
        index: () => (
          <Link href="https://expo.dev">
            <Link.Trigger>https://expo.dev</Link.Trigger>
            <Link.Menu>
              <Link.MenuAction title="Open in Safari" onPress={() => {}} />
            </Link.Menu>
          </Link>
        ),
      });
      expect(screen.getByText('https://expo.dev')).toBeVisible();
      expect(NativeLinkPreview).toHaveBeenCalled();
    });
    it('when link preview is used with external href and context menu, then native link is used', async () => {
      await renderRouter({
        index: () => (
          <Link href="https://expo.dev">
            <Link.Trigger>https://expo.dev</Link.Trigger>
            <Link.Preview />
            <Link.Menu>
              <Link.MenuAction title="Open in Safari" onPress={() => {}} />
            </Link.Menu>
          </Link>
        ),
      });
      expect(screen.getByText('https://expo.dev')).toBeVisible();
      expect(NativeLinkPreview).toHaveBeenCalled();
    });
  });
});

describe('Link.Trigger', () => {
  it('renders a Link.Trigger with single text child', async () => {
    await renderRouter({
      index: () => (
        <Link href="/test">
          <Link.Trigger>Test</Link.Trigger>
        </Link>
      ),
      test: () => <View testID="test-page" />,
    });
    expect(screen.getByText('Test')).toBeVisible();
    const linkTrigger = screen.getByText('Test');
    await act(() => fireEvent.press(linkTrigger));
    expect(screen.getByTestId('test-page')).toBeVisible();
  });
  it('renders a Link.Trigger with single child', async () => {
    await renderRouter({
      index: () => (
        <Link href="/test">
          <Link.Trigger>
            <View>
              <Text>Test</Text>
            </View>
          </Link.Trigger>
        </Link>
      ),
      test: () => <View testID="test-page" />,
    });
    expect(screen.getByText('Test')).toBeVisible();
    const linkTrigger = screen.getByText('Test');
    await act(() => fireEvent.press(linkTrigger));
    expect(screen.getByTestId('test-page')).toBeVisible();
  });
  it('renders a Link.Trigger with multiple children', async () => {
    await renderRouter({
      index: () => (
        <Link href="/test">
          <Link.Trigger>
            <View>
              <Text>Test</Text>
            </View>
            <View>
              <Text>Another child</Text>
            </View>
          </Link.Trigger>
        </Link>
      ),
      test: () => <View testID="test-page" />,
    });
    expect(screen.getByText('Test')).toBeVisible();
    const linkTrigger = screen.getByText('Test');
    await act(() => fireEvent.press(linkTrigger));
    expect(screen.getByTestId('test-page')).toBeVisible();
  });
  it('renders a Link.Trigger with single child in asChild', async () => {
    await renderRouter({
      index: () => (
        <Link href="/test">
          <Link.Trigger>
            <Pressable testID="pressable">
              <Text>Test</Text>
            </Pressable>
          </Link.Trigger>
        </Link>
      ),
      test: () => <View testID="test-page" />,
    });
    expect(screen.getByText('Test')).toBeVisible();
    const linkTrigger = screen.getByText('Test');
    await act(() => fireEvent.press(linkTrigger));
    expect(screen.getByTestId('test-page')).toBeVisible();
  });
  it('throws an error when a Link.Trigger with multiple children is used in asChild', async () => {
    await expect(
      async () =>
        await renderRouter({
          index: () => (
            <Link href="/test" asChild>
              <Link.Trigger>
                <Pressable testID="pressable">
                  <Text>Test</Text>
                </Pressable>
                <Text>Another child</Text>
              </Link.Trigger>
            </Link>
          ),
          test: () => <View testID="test-page" />,
        })
    ).rejects.toThrow(
      'When using Link.Trigger in an asChild Link, you must pass a single child element that will emit onPress event.'
    );
  });
  it('throws an error when a Link.Trigger with text is used in asChild', async () => {
    await expect(
      async () =>
        await renderRouter({
          index: () => (
            <Link href="/test" asChild>
              <Link.Trigger>Test</Link.Trigger>
            </Link>
          ),
          test: () => <View testID="test-page" />,
        })
    ).rejects.toThrow(
      'When using Link.Trigger in an asChild Link, you must pass a single child element that will emit onPress event.'
    );
  });
});

describe('Link with zoom transition', () => {
  let consoleWarnMock: jest.SpyInstance;
  beforeEach(() => {
    consoleWarnMock = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    consoleWarnMock.mockRestore();
  });
  it('When Link.AppleZoom is used without asChild a warning is shown', async () => {
    await expect(
      async () =>
        await renderRouter({
          index: () => (
            <View testID="index-page">
              <Link href="/test">
                <Link.AppleZoom>Test</Link.AppleZoom>
              </Link>
            </View>
          ),
          test: () => <View testID="test-page" />,
        })
    ).rejects.toThrow(
      '[expo-router] Link must be used with `asChild` prop to enable zoom transitions.'
    );
  });
  it('When multiple children are passed to Link.AppleZoom a warning is shown', async () => {
    await renderRouter({
      index: () => (
        <View testID="index-page">
          <Link href="/test" asChild>
            <Link.AppleZoom>
              <Pressable />
              <Pressable />
            </Link.AppleZoom>
          </Link>
        </View>
      ),
      test: () => <View testID="test-page" />,
    });
    expect(screen.getByTestId('index-page')).toBeVisible();
    expect(consoleWarnMock).toHaveBeenCalledTimes(1);
    expect(consoleWarnMock).toHaveBeenCalledWith(
      '[expo-router] Link.ZoomTransitionSource only accepts a single child component. Please wrap multiple children in a View or another container component.'
    );
  });
  it('When external link is used with Link.AppleZoom, a warning is shown', async () => {
    await expect(
      async () =>
        await renderRouter({
          index: () => (
            <View testID="index-page">
              <Link href="http://example.com" asChild>
                <Link.AppleZoom>
                  <Pressable />
                </Link.AppleZoom>
              </Link>
            </View>
          ),
          test: () => <View testID="test-page" />,
        })
    ).rejects.toThrow('[expo-router] Zoom transitions can only be used with internal links.');
  });

  it('When multiple nested Link.AppleZoom components are used within same link an error is thrown', async () => {
    await expect(
      async () =>
        await renderRouter({
          index: () => (
            <View testID="index-page">
              <Link href="/test" asChild>
                <Link.AppleZoom>
                  <Link.AppleZoom>
                    <Pressable />
                  </Link.AppleZoom>
                </Link.AppleZoom>
              </Link>
            </View>
          ),
          test: () => <View testID="test-page" />,
        })
    ).rejects.toThrow(
      '[expo-router] Only one Link.ZoomTransitionSource can be used within a single Link component.'
    );
  });

  it('When multiple Link.AppleZoom components are used within same link an error is thrown', async () => {
    await expect(
      async () =>
        await renderRouter({
          index: () => (
            <View testID="index-page">
              <Link href="/test" asChild>
                <Pressable>
                  <Link.AppleZoom>
                    <Text>Test</Text>
                  </Link.AppleZoom>
                  <Link.AppleZoom>
                    <Text>Test 2</Text>
                  </Link.AppleZoom>
                </Pressable>
              </Link>
            </View>
          ),
          test: () => <View testID="test-page" />,
        })
    ).rejects.toThrow(
      '[expo-router] Only one Link.ZoomTransitionSource can be used within a single Link component.'
    );
  });

  it('can use Link.AppleZoom', async () => {
    await renderRouter({
      index: () => (
        <Link href="/test" asChild>
          <Link.AppleZoom>
            <Text>Test</Text>
          </Link.AppleZoom>
        </Link>
      ),
      test: () => <View testID="test-page" />,
    });
    expect(screen.getByText('Test')).toBeVisible();
    const linkTrigger = screen.getByText('Test');
    await act(() => fireEvent.press(linkTrigger));
    expect(screen.getByTestId('test-page')).toBeVisible();
    expect(consoleWarnMock).not.toHaveBeenCalled();
  });

  it('can render Link.AppleZoom in preview', async () => {
    await renderRouter({
      index: () => (
        <View testID="index-page">
          <HrefPreview href="/test" />
        </View>
      ),
      test: () => (
        <View testID="test-page">
          <Link href="/" asChild>
            <Link.AppleZoom>
              <Text>Index</Text>
            </Link.AppleZoom>
          </Link>
        </View>
      ),
    });
    expect(screen.getByTestId('index-page')).toBeVisible();
    expect(screen.getByTestId('test-page')).toBeVisible();
    expect(consoleWarnMock).not.toHaveBeenCalled();
  });
});

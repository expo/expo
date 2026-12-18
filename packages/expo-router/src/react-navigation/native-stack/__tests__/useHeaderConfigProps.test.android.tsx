import { render, renderHook, within } from '@testing-library/react-native';
import { StyleSheet, View } from 'react-native';

import { useHeaderConfigProps } from '../views/useHeaderConfigProps';
import {
  DEFAULT_COLORS,
  DEFAULT_FONTS,
  defaultProps,
  getMocks,
} from './useHeaderConfigProps-setup';

jest.mock('react-native-screens', () => {
  const MockedReact = require('react');
  const RN = require('react-native');
  const mockComp = (testID: string) =>
    jest.fn(({ children, ...props }: any) =>
      MockedReact.createElement(RN.View, { testID, ...props }, children)
    );
  return {
    isSearchBarAvailableForCurrentPlatform: true,
    ScreenStackHeaderBackButtonImage: mockComp('ScreenStackHeaderBackButtonImage'),
    ScreenStackHeaderCenterView: mockComp('ScreenStackHeaderCenterView'),
    ScreenStackHeaderLeftView: mockComp('ScreenStackHeaderLeftView'),
    ScreenStackHeaderRightView: mockComp('ScreenStackHeaderRightView'),
    ScreenStackHeaderSearchBarView: mockComp('ScreenStackHeaderSearchBarView'),
    SearchBar: mockComp('SearchBar'),
  };
});

jest.mock('../../native', () => ({
  useLocale: jest.fn(),
  useTheme: jest.fn(),
}));

jest.mock('../../elements', () => {
  return {
    getHeaderTitle: (
      options: { title?: string; headerTitle?: string | ((...args: any[]) => any) },
      fallback: string
    ) =>
      typeof options.headerTitle === 'string'
        ? options.headerTitle
        : options.title !== undefined
          ? options.title
          : fallback,
    HeaderTitle: jest.requireActual('../../elements/Header/HeaderTitle').HeaderTitle,
  };
});

const { mockedUseLocale, mockedUseTheme } = getMocks();

afterEach(() => {
  jest.restoreAllMocks();
});

beforeEach(() => {
  mockedUseLocale.mockReturnValue({ direction: 'ltr' });
  mockedUseTheme.mockReturnValue({
    dark: false,
    colors: DEFAULT_COLORS,
    fonts: DEFAULT_FONTS,
  } as any);
});

// ─── tintColor ──────────────────────────────────────────────────────────────────

describe('tintColor', () => {
  test('defaults to colors.text on Android', async () => {
    const { result } = await renderHook(() => useHeaderConfigProps(defaultProps()));
    expect(result.current.color).toBe(DEFAULT_COLORS.text);
  });

  test('custom headerTintColor overrides default', async () => {
    const { result } = await renderHook(() =>
      useHeaderConfigProps(defaultProps({ headerTintColor: 'green' }))
    );
    expect(result.current.color).toBe('green');
  });
});

// ─── backgroundColor ────────────────────────────────────────────────────────────

describe('backgroundColor', () => {
  test('not transparent when headerLargeTitleEnabled on Android', async () => {
    const { result } = await renderHook(() =>
      useHeaderConfigProps(defaultProps({ headerLargeTitleEnabled: true }))
    );
    expect(result.current.backgroundColor).toBe(DEFAULT_COLORS.card);
  });
});

// ─── translucent ────────────────────────────────────────────────────────────────

describe('translucent', () => {
  test('false with large title (no iOS-specific translucency)', async () => {
    const { result } = await renderHook(() =>
      useHeaderConfigProps(defaultProps({ headerLargeTitleEnabled: true }))
    );
    expect(result.current.translucent).toBe(false);
  });

  test('uses the Android value of headerTransparent', async () => {
    const { result } = await renderHook(() =>
      useHeaderConfigProps(defaultProps({ headerTransparent: { ios: true, android: false } }))
    );
    expect(result.current).toMatchObject({
      backgroundColor: DEFAULT_COLORS.card,
      translucent: false,
    });
  });
});

// ─── backButtonDisplayMode ──────────────────────────────────────────────────────

describe('backButtonDisplayMode', () => {
  test('falls back on Android (not iOS)', async () => {
    const { result } = await renderHook(() =>
      useHeaderConfigProps(defaultProps({ headerBackButtonDisplayMode: 'minimal' }))
    );
    expect(result.current.backButtonDisplayMode).toBeUndefined();
  });
});

// ─── backButtonInCustomView ─────────────────────────────────────────────────────

describe('backButtonInCustomView', () => {
  test('true when headerTitle is a function and no headerLeft', async () => {
    const { result } = await renderHook(() =>
      useHeaderConfigProps(defaultProps({ headerTitle: () => <View /> }))
    );
    expect(result.current.backButtonInCustomView).toBe(true);
  });

  test('false when headerTitle is function but headerLeft is provided', async () => {
    const { result } = await renderHook(() =>
      useHeaderConfigProps(
        defaultProps({ headerTitle: () => <View />, headerLeft: () => <View /> })
      )
    );
    expect(result.current.backButtonInCustomView).toBeFalsy();
  });
});

// ─── headerLeft / headerRight receive backgroundColor ────────────────────────────

describe('headerLeft and headerRight receive backgroundColor', () => {
  test('headerLeft receives default backgroundColor (colors.card)', async () => {
    const headerLeft = jest.fn(() => <View />);
    await renderHook(() => useHeaderConfigProps(defaultProps({ headerLeft })));
    expect(headerLeft).toHaveBeenCalledWith(
      expect.objectContaining({ backgroundColor: DEFAULT_COLORS.card })
    );
  });

  test('headerRight receives default backgroundColor (colors.card)', async () => {
    const headerRight = jest.fn(() => <View />);
    await renderHook(() => useHeaderConfigProps(defaultProps({ headerRight })));
    expect(headerRight).toHaveBeenCalledWith(
      expect.objectContaining({ backgroundColor: DEFAULT_COLORS.card })
    );
  });

  test('custom headerStyle.backgroundColor flows to headerLeft and headerRight', async () => {
    const headerLeft = jest.fn(() => <View />);
    const headerRight = jest.fn(() => <View />);
    await renderHook(() =>
      useHeaderConfigProps(
        defaultProps({
          headerLeft,
          headerRight,
          headerStyle: { backgroundColor: 'purple' },
        })
      )
    );
    expect(headerLeft).toHaveBeenCalledWith(expect.objectContaining({ backgroundColor: 'purple' }));
    expect(headerRight).toHaveBeenCalledWith(
      expect.objectContaining({ backgroundColor: 'purple' })
    );
  });
});

// ─── letter spacing ─────────────────────────────────────────────────────────────

describe('letter spacing', () => {
  test('titleLetterSpacing from headerTitleStyle', async () => {
    const { result } = await renderHook(() =>
      useHeaderConfigProps(defaultProps({ headerTitleStyle: { letterSpacing: -0.5 } }))
    );
    expect(result.current.titleLetterSpacing).toBe(-0.5);
  });

  test('titleLetterSpacing is undefined when not set', async () => {
    const { result } = await renderHook(() => useHeaderConfigProps(defaultProps()));
    expect(result.current.titleLetterSpacing).toBeUndefined();
  });

  test.each([
    {
      name: 'the centered title',
      options: { headerTitleAlign: 'center' as const },
      container: 'ScreenStackHeaderCenterView',
    },
    {
      name: 'the title next to headerLeft',
      options: { headerLeft: () => <View testID="left" /> },
      container: 'ScreenStackHeaderLeftView',
    },
  ])('applies headerTitleStyle letterSpacing to $name', async ({ options, container }) => {
    const { result } = await renderHook(() =>
      useHeaderConfigProps(
        defaultProps({
          title: 'Spaced',
          headerTitleStyle: { letterSpacing: -0.5 },
          ...options,
        })
      )
    );
    const { getByTestId } = await render(<>{result.current.children}</>);
    const title = within(getByTestId(container)).getByRole('heading', { name: 'Spaced' });
    expect(StyleSheet.flatten(title.props.style)).toMatchObject({ letterSpacing: -0.5 });
  });
});

// ─── children rendering (Android) ───────────────────────────────────────────────

describe('children rendering', () => {
  test('headerLeft and headerTitle function in ScreenStackHeaderLeftView', async () => {
    const { result } = await renderHook(() =>
      useHeaderConfigProps(
        defaultProps({
          headerLeft: () => <View testID="left" />,
          headerTitle: () => <View testID="title-fn" />,
        })
      )
    );
    const { getByTestId } = await render(<>{result.current.children}</>);
    const leftView = getByTestId('ScreenStackHeaderLeftView');
    expect(within(leftView).getByTestId('left')).toBeTruthy();
    expect(within(leftView).getByTestId('title-fn')).toBeTruthy();
  });

  test('headerTitleAlign center renders title in ScreenStackHeaderCenterView', async () => {
    const { result } = await renderHook(() =>
      useHeaderConfigProps(defaultProps({ headerTitleAlign: 'center' }))
    );
    const { getByTestId } = await render(<>{result.current.children}</>);
    expect(getByTestId('ScreenStackHeaderCenterView')).toBeTruthy();
  });

  test('headerRight renders in ScreenStackHeaderRightView', async () => {
    const { result } = await renderHook(() =>
      useHeaderConfigProps(defaultProps({ headerRight: () => <View testID="header-right" /> }))
    );
    const { getByTestId } = await render(<>{result.current.children}</>);
    const rightView = getByTestId('ScreenStackHeaderRightView');
    expect(within(rightView).getByTestId('header-right')).toBeTruthy();
  });

  test('headerTitle function without headerLeft renders in ScreenStackHeaderLeftView', async () => {
    const { result } = await renderHook(() =>
      useHeaderConfigProps(defaultProps({ headerTitle: () => <View testID="title-only" /> }))
    );
    const { getByTestId } = await render(<>{result.current.children}</>);
    const leftView = getByTestId('ScreenStackHeaderLeftView');
    expect(within(leftView).getByTestId('title-only')).toBeTruthy();
  });
});

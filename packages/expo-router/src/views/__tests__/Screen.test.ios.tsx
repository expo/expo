import { act, screen } from '@testing-library/react-native';
import { StrictMode, useState, type Dispatch, type SetStateAction } from 'react';
import { Text, View } from 'react-native';

import { router } from '../../imperative-api';
import Stack from '../../layouts/Stack';
import { NativeTabs } from '../../native-tabs';
import type { NativeStackNavigationOptions } from '../../react-navigation/native-stack';
import { renderRouter } from '../../testing-library';

jest.mock('react-native-screens', () => {
  const { View } = jest.requireActual('react-native') as typeof import('react-native');
  const actualScreens = jest.requireActual(
    'react-native-screens'
  ) as typeof import('react-native-screens');
  return {
    ...actualScreens,
    Tabs: {
      ...actualScreens.Tabs,
      Host: jest.fn(({ children }) => <View>{children}</View>),
      Screen: jest.fn(({ children }) => <View>{children}</View>),
    },
  };
});

type HeaderTitleFunction = Extract<
  NativeStackNavigationOptions['headerTitle'],
  (...args: any) => any
>;

describe('Screen', () => {
  it('should throw an error when name is set outside of a Layout', async () => {
    await expect(
      async () =>
        await renderRouter({
          _layout: () => <Stack />,
          index: () => <Stack.Screen name="index" />,
        })
    ).rejects.toThrow(
      `The name prop on the Screen component may only be used when it is inside a Layout route`
    );
  });
  it('should throw an error when name is set outside of a Layout, even when options are provided', async () => {
    await expect(
      async () =>
        await renderRouter({
          _layout: () => <Stack />,
          index: () => <Stack.Screen name="index" options={{ title: 'Test Title' }} />,
        })
    ).rejects.toThrow(
      `The name prop on the Screen component may only be used when it is inside a Layout route`
    );
  });

  it('should not throw an error when name is set inside a Layout', async () => {
    await expect(
      renderRouter({
        _layout: () => (
          <Stack>
            <Stack.Screen name="index" />
          </Stack>
        ),
        index: () => <View />,
      })
    ).resolves.toBeDefined();
  });

  it('should not throw an error when name is set inside a protected route with a true guard', async () => {
    await expect(
      renderRouter({
        _layout: () => (
          <Stack>
            <Stack.Protected guard>
              <Stack.Screen name="index" />
            </Stack.Protected>
          </Stack>
        ),
        index: () => <View testID="index" />,
      })
    ).resolves.toBeDefined();

    expect(screen.getByTestId('index')).toBeVisible();
  });

  it('should not throw an error when name is set inside a protected route with a false guard', async () => {
    await expect(
      renderRouter({
        _layout: () => (
          <Stack>
            <Stack.Protected guard={false}>
              <Stack.Screen name="index" />
            </Stack.Protected>
          </Stack>
        ),
        index: () => <View testID="index" />,
        _sitemap: () => <View testID="sitemap" />,
      })
    ).resolves.toBeDefined();

    expect(screen.getByTestId('sitemap')).toBeVisible();
  });

  it('should set options when used inside a Layout', async () => {
    const headerTitle = jest.fn((...args: Parameters<HeaderTitleFunction>) => null);
    await renderRouter({
      _layout: () => (
        <Stack screenOptions={{ headerTitle }}>
          <Stack.Screen name="index" options={{ title: 'Test Title' }} />
        </Stack>
      ),
      index: () => <View />,
    });

    expect(headerTitle).toHaveBeenCalledTimes(1);
    expect(headerTitle.mock.calls[0]![0]).toEqual(
      expect.objectContaining({
        children: 'Test Title',
      })
    );
  });
  it('should set options when used inside a Screen', async () => {
    const headerTitle = jest.fn((...args: Parameters<HeaderTitleFunction>) => null);
    await renderRouter({
      _layout: () => <Stack screenOptions={{ headerTitle }} />,
      index: () => <Stack.Screen options={{ title: 'Test Title' }} />,
    });

    expect(headerTitle).toHaveBeenCalledTimes(2);
    expect(headerTitle.mock.calls[0]![0]).toEqual(
      expect.objectContaining({
        children: 'index',
      })
    );
    expect(headerTitle.mock.calls[1]![0]).toEqual(
      expect.objectContaining({
        children: 'Test Title',
      })
    );
  });

  it('should set options of a tab that mounts under a modal', async () => {
    await renderRouter(
      {
        _layout: {
          unstable_settings: { anchor: '(tabs)' },
          default: () => (
            <Stack activityEnabled screenOptions={{ headerShown: false }}>
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="feedback" options={{ presentation: 'modal' }} />
            </Stack>
          ),
        },
        '(tabs)/_layout': () => (
          <NativeTabs activityEnabled>
            <NativeTabs.Trigger name="(recents)" />
          </NativeTabs>
        ),
        '(tabs)/(recents)/_layout': () => (
          <Stack
            screenOptions={{
              header: ({ options }) => <Text testID="recents-title">{options.title}</Text>,
            }}
          />
        ),
        '(tabs)/(recents)/index': () => <Stack.Screen options={{ title: 'Recents' }} />,
        feedback: () => <View testID="feedback" />,
      },
      { initialUrl: '/feedback' }
    );
    await act(() => jest.runAllTicks());

    expect(screen.getByTestId('feedback')).toBeVisible();
    expect(screen.getByTestId('recents-title', { includeHiddenElements: true })).toHaveTextContent(
      'Recents'
    );
  });

  it('should set options of a tab that has not been opened', async () => {
    await renderRouter({
      _layout: () => (
        <NativeTabs activityEnabled>
          <NativeTabs.Trigger name="index" />
          <NativeTabs.Trigger name="settings" />
        </NativeTabs>
      ),
      index: () => <View testID="index" />,
      'settings/_layout': () => (
        <Stack
          screenOptions={{
            header: ({ options }) => <Text testID="settings-title">{options.title}</Text>,
          }}
        />
      ),
      'settings/index': () => <Stack.Screen options={{ title: 'Settings' }} />,
    });
    await act(() => jest.runAllTicks());

    expect(screen.getByTestId('index')).toBeVisible();
    expect(screen.getByTestId('settings-title', { includeHiddenElements: true })).toHaveTextContent(
      'Settings'
    );
  });

  it('should apply Stack.Title and Stack.Toolbar of a tab that has not been opened', async () => {
    await renderRouter({
      _layout: () => (
        <NativeTabs activityEnabled>
          <NativeTabs.Trigger name="index" />
          <NativeTabs.Trigger name="settings" />
        </NativeTabs>
      ),
      index: () => <View testID="index" />,
      'settings/_layout': () => (
        <Stack
          screenOptions={{
            header: ({ options }) => (
              <View testID="settings-header">
                <Text>{options.title}</Text>
                {options.headerRight?.({})}
              </View>
            ),
          }}
        />
      ),
      'settings/index': () => (
        <>
          <Stack.Title>Settings</Stack.Title>
          <Stack.Toolbar placement="right" asChild>
            <Text>Edit</Text>
          </Stack.Toolbar>
        </>
      ),
    });
    await act(() => jest.runAllTicks());

    expect(screen.getByTestId('index')).toBeVisible();
    expect(
      screen.getByTestId('settings-header', { includeHiddenElements: true })
    ).toHaveTextContent('SettingsEdit');
  });

  it('should set options of focused and hidden routes in StrictMode', async () => {
    await renderRouter(
      {
        _layout: () => (
          <NativeTabs activityEnabled>
            <NativeTabs.Trigger name="(home)" />
            <NativeTabs.Trigger name="settings" />
          </NativeTabs>
        ),
        '(home)/_layout': () => (
          <Stack
            screenOptions={{
              header: ({ options }) => <Text testID="home-title">{options.title}</Text>,
            }}
          />
        ),
        '(home)/index': () => <Stack.Screen options={{ title: 'Home' }} />,
        'settings/_layout': () => (
          <Stack
            screenOptions={{
              header: ({ options }) => <Text testID="settings-title">{options.title}</Text>,
            }}
          />
        ),
        'settings/index': () => <Stack.Screen options={{ title: 'Settings' }} />,
      },
      { wrapper: StrictMode }
    );
    await act(() => jest.runAllTicks());

    expect(screen.getByTestId('home-title')).toHaveTextContent('Home');
    expect(screen.getByTestId('settings-title', { includeHiddenElements: true })).toHaveTextContent(
      'Settings'
    );
  });

  it('should update options of a route while it is hidden', async () => {
    let setTitle: Dispatch<SetStateAction<string>> = () => {};

    await renderRouter({
      _layout: () => (
        <Stack
          activityEnabled={1}
          screenOptions={{
            header: ({ options, route }) => (
              <Text testID={`${route.name}-title`}>{options.title}</Text>
            ),
          }}
        />
      ),
      index: function Index() {
        const [title, updateTitle] = useState('Inbox');
        setTitle = updateTitle;
        return <Stack.Screen options={{ title }} />;
      },
      details: () => <View testID="details" />,
    });

    await act(() => router.push('/details'));
    await act(() => setTitle('Inbox (1)'));
    await act(() => jest.runAllTicks());

    expect(screen.getByTestId('details')).toBeVisible();
    expect(screen.getByTestId('index-title', { includeHiddenElements: true })).toHaveTextContent(
      'Inbox (1)'
    );
  });
});

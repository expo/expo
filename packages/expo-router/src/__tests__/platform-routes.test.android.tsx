import { act } from '@testing-library/react-native';
import { Text } from 'react-native';

import { getRoutes } from '../getRoutes';
import { useLocalSearchParams } from '../hooks';
import { router } from '../imperative-api';
import Stack from '../layouts/Stack';
import { renderRouter, screen } from '../testing-library';
import { inMemoryContext } from '../testing-library/context-stubs';

afterEach(() => {
  jest.useRealTimers();
});

// This test needs to run in a web environment, as it needs to follow the platform extensions for `ctx-web.tsx`

it(`should only load android and native routes`, () => {
  expect(
    getRoutes(
      inMemoryContext({
        './(app)/index': () => null,
        './(app)/page.ts': () => null,
        './(app)/page.web.ts': () => null,
        './(app)/page2.ts': () => null,
        './(app)/page2.native.ts': () => null,
        './(app)/page3.ts': () => null,
        './(app)/page3.android.ts': () => null,
        './(app)/page4.ts': () => null,
        './(app)/page4.ios.ts': () => null,
      }),
      { internal_stripLoadRoute: true, platform: process.env.EXPO_OS, skipGenerated: true }
    )
  ).toEqual({
    children: [
      {
        children: [],
        contextKey: './(app)/index.js',
        dynamic: null,
        entryPoints: ['expo-router/build/views/Navigator.js', './(app)/index.js'],
        route: '(app)/index',
        type: 'route',
      },
      {
        children: [],
        contextKey: './(app)/page.ts',
        dynamic: null,
        entryPoints: ['expo-router/build/views/Navigator.js', './(app)/page.ts'],
        route: '(app)/page',
        type: 'route',
      },
      {
        children: [],
        contextKey: './(app)/page2.native.ts',
        dynamic: null,
        entryPoints: ['expo-router/build/views/Navigator.js', './(app)/page2.native.ts'],
        route: '(app)/page2',
        type: 'route',
      },
      {
        children: [],
        contextKey: './(app)/page3.android.ts',
        dynamic: null,
        entryPoints: ['expo-router/build/views/Navigator.js', './(app)/page3.android.ts'],
        route: '(app)/page3',
        type: 'route',
      },
      {
        children: [],
        contextKey: './(app)/page4.ts',
        dynamic: null,
        entryPoints: ['expo-router/build/views/Navigator.js', './(app)/page4.ts'],
        route: '(app)/page4',
        type: 'route',
      },
    ],
    contextKey: 'expo-router/build/views/Navigator.js',
    dynamic: null,
    generated: true,
    route: '',
    type: 'layout',
  });
});

it(`should work with layout routes`, () => {
  expect(
    getRoutes(
      inMemoryContext({
        './(app)/index.tsx': () => null,
        './(app)/_layout.tsx': () => null,
        './(app)/_layout.android.tsx': () => null,
      }),
      { internal_stripLoadRoute: true, platform: process.env.EXPO_OS, skipGenerated: true }
    )
  ).toEqual({
    children: [
      {
        children: [
          {
            children: [],
            contextKey: './(app)/index.tsx',
            dynamic: null,
            entryPoints: [
              'expo-router/build/views/Navigator.js',
              './(app)/_layout.android.tsx',
              './(app)/index.tsx',
            ],
            route: 'index',
            type: 'route',
          },
        ],
        contextKey: './(app)/_layout.android.tsx',
        dynamic: null,
        groupName: 'app',
        route: '(app)',
        type: 'layout',
      },
    ],
    contextKey: 'expo-router/build/views/Navigator.js',
    dynamic: null,
    generated: true,
    route: '',
    type: 'layout',
  });
});

it('opens the native catch-all on Android when there is no Android file', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'guide/[...rest]': () => <Text>Universal guide</Text>,
      'guide/[...rest].ios': () => <Text>iOS guide</Text>,
      'guide/[...rest].native': function NativeGuide() {
        const { rest } = useLocalSearchParams();
        return <Text>{`Native ${JSON.stringify(rest)}`}</Text>;
      },
      'guide/[...rest].web': () => <Text>Web guide</Text>,
    },
    { initialUrl: '/guide/setup/linux' }
  );
  expect(screen.getByText('Native ["setup","linux"]')).toBeVisible();
  expect(screen).toHavePathname('/guide/setup/linux');
});

it('opens the universal catch-all on Android when only a web variant exists', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'reference/[...rest]': function UniversalReference() {
      const { rest } = useLocalSearchParams();
      return <Text>{`Universal reference ${JSON.stringify(rest)}`}</Text>;
    },
    'reference/[...rest].web': () => <Text>Web reference</Text>,
  });

  await act(() => router.push('/reference/intro'));
  expect(screen.getByText('Universal reference ["intro"]')).toBeVisible();
  expect(screen).toHavePathname('/reference/intro');
});

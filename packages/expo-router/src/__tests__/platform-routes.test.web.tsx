/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Platform } from 'react-native';

import { ExpoRoot } from '../ExpoRoot';
import { getRoutes } from '../getRoutes';
import { useLocalSearchParams } from '../hooks';
import { Link } from '../link';
import { inMemoryContext } from '../testing-library/context-stubs';
import { getMockContext } from '../testing-library/mock-config';
import { Slot } from '../views/Navigator';

afterEach(() => {
  jest.restoreAllMocks();
});

// This test needs to run in a web environment, as it needs to follow the platform extensions for `ctx-web.tsx`

it(`should only load web routes`, () => {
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
      { internal_stripLoadRoute: true, platform: Platform.OS, skipGenerated: true }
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
        contextKey: './(app)/page.web.ts',
        dynamic: null,
        entryPoints: ['expo-router/build/views/Navigator.js', './(app)/page.web.ts'],
        route: '(app)/page',
        type: 'route',
      },
      {
        children: [],
        contextKey: './(app)/page2.ts',
        dynamic: null,
        entryPoints: ['expo-router/build/views/Navigator.js', './(app)/page2.ts'],
        route: '(app)/page2',
        type: 'route',
      },
      {
        children: [],
        contextKey: './(app)/page3.ts',
        dynamic: null,
        entryPoints: ['expo-router/build/views/Navigator.js', './(app)/page3.ts'],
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

it.each([
  ['web', 'web', './(website)/blog/[...slug].web.tsx'],
  ['iOS', 'ios', './(website)/blog/[...slug].ios.tsx'],
  ['Android', 'android', './(website)/blog/[...slug].android.tsx'],
  ['a platform-neutral build', undefined, './(website)/blog/[...slug].tsx'],
])('resolves a platform-specific deep dynamic route on %s', (_, platform, contextKey) => {
  const routes = getRoutes(
    inMemoryContext({
      './(website)/blog/[...slug].tsx': () => null,
      './(website)/blog/[...slug].android.tsx': () => null,
      './(website)/blog/[...slug].ios.tsx': () => null,
      './(website)/blog/[...slug].native.tsx': () => null,
      './(website)/blog/[...slug].web.tsx': () => null,
    }),
    { internal_stripLoadRoute: true, platform, skipGenerated: true }
  );

  expect(routes?.children).toEqual([
    expect.objectContaining({
      contextKey,
      dynamic: [{ deep: true, name: 'slug' }],
      route: '(website)/blog/[...slug]',
      type: 'route',
    }),
  ]);
});

it(`should skip platform routes when no platform has been provided`, () => {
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
      { internal_stripLoadRoute: true, platform: undefined, skipGenerated: true }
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
        contextKey: './(app)/page2.ts',
        dynamic: null,
        entryPoints: ['expo-router/build/views/Navigator.js', './(app)/page2.ts'],
        route: '(app)/page2',
        type: 'route',
      },
      {
        children: [],
        contextKey: './(app)/page3.ts',
        dynamic: null,
        entryPoints: ['expo-router/build/views/Navigator.js', './(app)/page3.ts'],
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

describe(`will throw if a route does not have a platform fallback`, () => {
  it('layouts', () => {
    expect(() => {
      getRoutes(
        inMemoryContext({
          './folder/_layout.web.tsx': () => null,
          './folder/page.tsx': () => null,
        }),
        { internal_stripLoadRoute: true, platform: Platform.OS, skipGenerated: true }
      );
    }).toThrowErrorMatchingInlineSnapshot(
      `"The file ./folder/_layout.web.tsx does not have a fallback sibling file without a platform extension."`
    );
  });

  it('pages', () => {
    expect(() => {
      getRoutes(
        inMemoryContext({
          './folder/page.web.tsx': () => null,
        }),
        { internal_stripLoadRoute: true, platform: Platform.OS, skipGenerated: true }
      );
    }).toThrowErrorMatchingInlineSnapshot(
      `"The file ./folder/page.web.tsx does not have a fallback sibling file without a platform extension."`
    );
  });
});

it(`can display platform routes`, () => {
  expect(
    getRoutes(
      inMemoryContext({
        './(app)/index': () => null,
        './(app)/page.ts': () => null,
        './(app)/page.web.ts': () => null,
      }),
      {
        internal_stripLoadRoute: true,
        platform: Platform.OS,
        skipGenerated: true,
        platformRoutes: false,
      }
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
        './(app)/_layout.web.tsx': () => null,
      }),
      { internal_stripLoadRoute: true, platform: Platform.OS, skipGenerated: true }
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
              './(app)/_layout.web.tsx',
              './(app)/index.tsx',
            ],
            route: 'index',
            type: 'route',
          },
        ],
        contextKey: './(app)/_layout.web.tsx',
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

it('opens the web catch-all at the universal pathname', async () => {
  jest.replaceProperty(process, 'env', { ...process.env, EXPO_ROUTER_IMPORT_MODE: 'sync' });
  window.history.replaceState(null, '', '/guide/setup/linux');

  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Slot />,
        'guide/[...rest]': () => <p>Universal guide</p>,
        'guide/[...rest].ios': () => <p>iOS guide</p>,
        'guide/[...rest].native': () => <p>Native guide</p>,
        'guide/[...rest].web': function WebGuide() {
          const { rest } = useLocalSearchParams();
          return (
            <>
              <p>{`Web ${JSON.stringify(rest)}`}</p>
              <Link href="/guide/intro">Open intro</Link>
            </>
          );
        },
      })}
      location={new URL(window.location.href)}
    />
  );
  expect(screen.getByText('Web ["setup","linux"]')).toBeVisible();

  fireEvent.click(screen.getByRole('link', { name: 'Open intro' }));
  expect(await screen.findByText('Web ["intro"]')).toBeVisible();
  await waitFor(() => expect(window.location.pathname).toBe('/guide/intro'));
});

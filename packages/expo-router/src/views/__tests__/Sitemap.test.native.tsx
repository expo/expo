import Constants from 'expo-constants';
import { Text } from 'react-native';

import { router, Sitemap, Slot, useSitemap } from '../../exports';
import { renderHook as renderRouterHook } from '../../hooks/__tests__/renderHook';
import Stack from '../../layouts/Stack';
import { act, fireEvent, renderHook, renderRouter, screen, within } from '../../testing-library';

jest.mock('expo-constants', () => {
  const actual: typeof import('expo-constants') = jest.requireActual('expo-constants');
  return {
    ...actual,
    __esModule: true,
    default: Object.create(actual.default, {
      expoConfig: {
        configurable: true,
        get: () => actual.default.expoConfig,
      },
    }),
  };
});

const originalLocation = Object.getOwnPropertyDescriptor(window, 'location');
const originalHermes = Object.getOwnPropertyDescriptor(globalThis, 'HermesInternal');

beforeAll(() => {
  // The native Jest environment does not provide window.location.
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { origin: 'http://localhost:8081' },
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
  if (originalHermes) {
    Object.defineProperty(globalThis, 'HermesInternal', originalHermes);
  } else {
    Reflect.deleteProperty(globalThis, 'HermesInternal');
  }
});

afterAll(() => {
  if (originalLocation) {
    Object.defineProperty(window, 'location', originalLocation);
  } else {
    Reflect.deleteProperty(window, 'location');
  }
});

it('opens an empty sitemap for a layout-only app', async () => {
  await renderRouter({ _layout: () => <Slot /> });

  await act(() => router.replace('/_sitemap'));

  expect(screen).toHavePathname('/_sitemap');
  const sitemap = screen.getByTestId('expo-router-sitemap');
  expect(sitemap).toBeVisible();
  expect(within(sitemap).queryByTestId('sitemap-item-container')).toBeNull();
  expect(within(sitemap).queryByRole('link')).toBeNull();
});

it('lists the app routes without generated system pages', async () => {
  await renderRouter(
    {
      _layout: () => <Slot />,
      index: () => <Text>Home</Text>,
      about: () => <Text>About</Text>,
      contact: () => <Text>Contact</Text>,
    },
    { initialUrl: '/_sitemap' }
  );

  const sitemap = within(screen.getByTestId('expo-router-sitemap'));
  expect(sitemap.getAllByRole('link')).toHaveLength(3);
  expect(
    within(sitemap.getByRole('link', { name: './index.js' })).getByText('index.js')
  ).toBeVisible();
  expect(
    within(sitemap.getByRole('link', { name: './about.js' })).getByText('about.js')
  ).toBeVisible();
  expect(
    within(sitemap.getByRole('link', { name: './contact.js' })).getByText('contact.js')
  ).toBeVisible();
});

it('displays an empty nested layout as a disclosure', async () => {
  await renderRouter(
    {
      index: () => <Text>Home</Text>,
      'nested/_layout': () => <Slot />,
    },
    { initialUrl: '/_sitemap' }
  );

  const sitemap = within(screen.getByTestId('expo-router-sitemap'));
  const layout = sitemap.getByText('nested/_layout.js');
  expect(layout).toBeVisible();
  expect(sitemap.getAllByRole('link')).toHaveLength(1);
  expect(sitemap.getByRole('link', { name: './index.js' })).toBeVisible();

  await fireEvent.press(layout);

  expect(screen).toHavePathname('/_sitemap');
  expect(sitemap.getAllByRole('link')).toHaveLength(1);
});

it('toggles a nested layout’s children', async () => {
  await renderRouter(
    {
      index: () => <Text>Home</Text>,
      'nested/_layout': () => <Slot />,
      'nested/overview': () => <Text>Overview</Text>,
      'nested/contact': () => <Text>Contact</Text>,
    },
    { initialUrl: '/_sitemap' }
  );

  expect(screen.queryByText('overview.js')).toBeNull();
  expect(screen.queryByText('contact.js')).toBeNull();

  await fireEvent.press(screen.getByText('nested/_layout.js'));

  expect(screen.getByText('overview.js')).toBeVisible();
  expect(screen.getByText('contact.js')).toBeVisible();

  await fireEvent.press(screen.getByText('nested/_layout.js'));

  expect(screen.queryByText('overview.js')).toBeNull();
  expect(screen.queryByText('contact.js')).toBeNull();
  expect(screen.getByText('index.js')).toBeVisible();
  expect(screen).toHavePathname('/_sitemap');
});

it('toggles a deeper layout independently of its parent', async () => {
  await renderRouter(
    {
      index: () => <Text>Home</Text>,
      'nested/_layout': () => <Slot />,
      'nested/overview': () => <Text>Overview</Text>,
      'nested/deep/_layout': () => <Slot />,
      'nested/deep/article': () => <Text>Article</Text>,
    },
    { initialUrl: '/_sitemap' }
  );

  await fireEvent.press(screen.getByText('nested/_layout.js'));

  expect(screen.getByText('overview.js')).toBeVisible();
  expect(screen.getByText('deep/_layout.js')).toBeVisible();
  expect(screen.queryByText('article.js')).toBeNull();

  await fireEvent.press(screen.getByText('deep/_layout.js'));

  expect(screen.getByText('article.js')).toBeVisible();

  await fireEvent.press(screen.getByText('deep/_layout.js'));

  expect(screen.queryByText('article.js')).toBeNull();
  expect(screen.getByText('overview.js')).toBeVisible();

  await fireEvent.press(screen.getByText('deep/_layout.js'));
  await fireEvent.press(screen.getByRole('link', { name: './nested/deep/article.js' }));

  expect(screen.getByText('Article')).toBeVisible();
  expect(screen).toHavePathname('/nested/deep/article');
});

it('shows system diagnostics', async () => {
  jest.spyOn(Constants, 'expoConfig', 'get').mockReturnValue({
    name: 'Test',
    slug: 'test',
    sdkVersion: '54.0.0',
  });
  Object.defineProperty(globalThis, 'HermesInternal', {
    configurable: true,
    value: {
      getRuntimeProperties: () => ({
        'OSS Release Version': 'for RN 0.79.5',
      }),
    },
  });

  await renderRouter({ index: () => <Text>Home</Text> }, { initialUrl: '/_sitemap' });

  expect(screen.getByText('System Information')).toBeVisible();
  expect(within(screen.getByText('Mode').parent!).getByText('test')).toBeVisible();
  expect(
    within(screen.getByText('Location origin').parent!).getByText('http://localhost:8081')
  ).toBeVisible();
  expect(within(screen.getByText('Expo SDK').parent!).getByText('54.0.0')).toBeVisible();
  expect(
    within(screen.getByText('Hermes version').parent!).getByText('for RN 0.79.5')
  ).toBeVisible();
});

it('shows an unknown SDK and omits unavailable optional diagnostics', async () => {
  jest.spyOn(Constants, 'expoConfig', 'get').mockReturnValue({ name: 'Test', slug: 'test' });
  jest.replaceProperty(window.location, 'origin', '');
  Object.defineProperty(globalThis, 'HermesInternal', {
    configurable: true,
    value: undefined,
  });

  await renderRouter({ index: () => <Text>Home</Text> }, { initialUrl: '/_sitemap' });

  expect(within(screen.getByText('Expo SDK').parent!).getByText('Unknown')).toBeVisible();
  expect(screen.queryByText('Location origin')).toBeNull();
  expect(screen.queryByText('Hermes version')).toBeNull();
});

it('shows system diagnostics when window.location is undefined', async () => {
  jest.spyOn(Constants, 'expoConfig', 'get').mockReturnValue({
    name: 'Test',
    slug: 'test',
    sdkVersion: '54.0.0',
  });
  const location = window.location;
  Object.defineProperty(window, 'location', { value: undefined });

  try {
    await renderRouter({ index: () => <Text>Home</Text> }, { initialUrl: '/_sitemap' });

    expect(screen.getByText('System Information')).toBeVisible();
    expect(within(screen.getByText('Expo SDK').parent!).getByText('54.0.0')).toBeVisible();
    expect(screen.queryByText('Location origin')).toBeNull();
  } finally {
    Object.defineProperty(window, 'location', { value: location });
  }
});

it('opens the root index from its file row', async () => {
  await renderRouter(
    {
      index: () => <Text>Home page</Text>,
      about: () => <Text>About page</Text>,
    },
    { initialUrl: '/_sitemap' }
  );

  await fireEvent.press(screen.getByRole('link', { name: './index.js' }));

  expect(screen.getByText('Home page')).toBeVisible();
  expect(screen).toHavePathname('/');
});

it('replaces the current screen when a public Sitemap link opens a leaf', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home page</Text>,
    directory: () => <Sitemap />,
    about: () => <Text>About page</Text>,
  });

  expect(screen.getByText('Home page')).toBeVisible();
  await act(() => router.push('/directory'));
  expect(screen).toHavePathname('/directory');

  await fireEvent.press(screen.getByRole('link', { name: './about.js' }));

  expect(screen.getByText('About page')).toBeVisible();
  expect(screen).toHavePathname('/about');

  await act(() => router.back());

  expect(screen.getByText('Home page')).toBeVisible();
  expect(screen).toHavePathname('/');
});

it('opens a nested index at the directory URL', async () => {
  await renderRouter(
    {
      index: () => <Text>Home page</Text>,
      'nested/_layout': () => <Slot />,
      'nested/index': () => <Text>Nested home</Text>,
    },
    { initialUrl: '/_sitemap' }
  );

  const sitemap = within(screen.getByTestId('expo-router-sitemap'));
  expect(sitemap.getAllByRole('link')).toHaveLength(1);

  await fireEvent.press(sitemap.getByText('nested/_layout.js'));

  expect(sitemap.getAllByRole('link')).toHaveLength(2);
  await fireEvent.press(sitemap.getByRole('link', { name: './nested/index.js' }));

  expect(screen.getByText('Nested home')).toBeVisible();
  expect(screen).toHavePathname('/nested');
});

it('opens the selected group when two routes share a group-free URL', async () => {
  await renderRouter(
    {
      index: () => <Text>Home</Text>,
      '(alpha)/_layout': () => <Slot />,
      '(alpha)/settings': () => <Text>Alpha settings</Text>,
      '(zeta)/_layout': () => <Slot />,
      '(zeta)/settings': () => <Text>Zeta settings</Text>,
    },
    { initialUrl: '/_sitemap' }
  );

  await fireEvent.press(screen.getByText('(zeta)/_layout.js'));

  expect(screen.queryByRole('link', { name: './(alpha)/settings.js' })).toBeNull();
  await fireEvent.press(screen.getByRole('link', { name: './(zeta)/settings.js' }));

  expect(screen.getByText('Zeta settings')).toBeVisible();
  expect(screen).toHavePathname('/settings');
});

it('opens a single-segment dynamic route from its template row', async () => {
  await renderRouter(
    {
      index: () => <Text>Home</Text>,
      'products/index': () => <Text>Products</Text>,
      'products/[id]': () => <Text>Product details</Text>,
    },
    { initialUrl: '/_sitemap' }
  );

  expect(screen.getByText('products/[id].js')).toBeVisible();
  await fireEvent.press(screen.getByRole('link', { name: './products/[id].js' }));

  expect(screen.getByText('Product details')).toBeVisible();
});

it('opens the catch-all route when a single-segment route competes', async () => {
  await renderRouter(
    {
      index: () => <Text>Home</Text>,
      'docs/[slug]': () => <Text>Single document</Text>,
      'docs/[...parts]': () => <Text>Document path</Text>,
    },
    { initialUrl: '/_sitemap' }
  );

  await fireEvent.press(screen.getByRole('link', { name: './docs/[...parts].js' }));

  expect(screen.getByText('Document path')).toBeVisible();
});

it('uses the root _sitemap file at the reserved path', async () => {
  await renderRouter(
    {
      index: () => <Text>Home</Text>,
      _sitemap: () => <Text>Custom sitemap</Text>,
    },
    { initialUrl: '/_sitemap' }
  );

  expect(screen.getByText('Custom sitemap')).toBeVisible();
  expect(screen).toHavePathname('/_sitemap');
  expect(screen.queryByTestId('expo-router-sitemap')).toBeNull();
});

it('opens the app fallback when sitemap generation is disabled', async () => {
  jest.spyOn(Constants, 'expoConfig', 'get').mockReturnValue({
    name: 'Test',
    slug: 'test',
    extra: { router: { sitemap: false } },
  });

  await renderRouter(
    {
      index: () => <Text>Home</Text>,
      '+not-found': () => <Text>Missing route</Text>,
    },
    { initialUrl: '/_sitemap' }
  );

  expect(screen.getByText('Missing route')).toBeVisible();
  expect(screen).toHavePathname('/_sitemap');
});

it('keeps the app sitemap when generation is disabled', async () => {
  jest.spyOn(Constants, 'expoConfig', 'get').mockReturnValue({
    name: 'Test',
    slug: 'test',
    extra: { router: { sitemap: false } },
  });

  await renderRouter(
    {
      index: () => <Text>Home</Text>,
      _sitemap: () => <Text>Custom sitemap</Text>,
      '+not-found': () => <Text>Missing route</Text>,
    },
    { initialUrl: '/_sitemap' }
  );

  expect(screen.getByText('Custom sitemap')).toBeVisible();
  expect(screen).toHavePathname('/_sitemap');
});

it('returns the app route tree from useSitemap', async () => {
  const { result } = await renderRouterHook(
    () => useSitemap(),
    ['_layout', 'index', 'about/company', '(shop)/_layout', '(shop)/index', '(shop)/products/[id]']
  );

  expect(result.current?.children).toHaveLength(3);
  expect(
    result.current?.children.find((child) => child.contextKey === './(shop)/_layout.js')?.children
  ).toHaveLength(2);
  expect(result.current).toEqual({
    contextKey: './_layout.js',
    filename: './_layout.js',
    href: '/',
    isInternal: false,
    isGenerated: false,
    children: expect.arrayContaining([
      {
        contextKey: './index.js',
        filename: 'index.js',
        href: '/',
        isInternal: false,
        isGenerated: false,
        children: [],
      },
      {
        contextKey: './about/company.js',
        filename: 'about/company.js',
        href: '/about/company',
        isInternal: false,
        isGenerated: false,
        children: [],
      },
      {
        contextKey: './(shop)/_layout.js',
        filename: '(shop)/_layout.js',
        href: '/(shop)',
        isInternal: false,
        isGenerated: false,
        children: expect.arrayContaining([
          {
            contextKey: './(shop)/index.js',
            filename: 'index.js',
            href: '/(shop)',
            isInternal: false,
            isGenerated: false,
            children: [],
          },
          {
            contextKey: './(shop)/products/[id].js',
            filename: 'products/[id].js',
            href: '/(shop)/products/[id]',
            isInternal: false,
            isGenerated: false,
            children: [],
          },
        ]),
      },
    ]),
  });
});

it('marks the default root layout as generated in useSitemap', async () => {
  const { result } = await renderRouterHook(() => useSitemap(), ['index']);

  expect(result.current).toMatchObject({
    href: '/',
    isGenerated: true,
    children: [{ contextKey: './index.js', isGenerated: false }],
  });
});

it('returns null from useSitemap without a route tree', async () => {
  const { result } = await renderHook(() => useSitemap());

  expect(result.current).toBeNull();
});

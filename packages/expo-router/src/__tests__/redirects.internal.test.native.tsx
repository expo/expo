import * as Linking from 'expo-linking';
import { Linking as NativeLinking, Text } from 'react-native';

import { router, useLocalSearchParams } from '../exports';
import Stack from '../layouts/Stack';
import { cleanup, renderRouter, screen } from '../testing-library';

jest.mock('expo-constants', () => ({
  ...jest.requireActual('expo-constants'),
  expoConfig: {
    extra: {
      router: {
        redirects: [{ source: '/docs/old', destination: '/docs/guide' }],
      },
    },
  },
}));

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('opens the internal redirect destination on a custom-scheme launch', async () => {
  const url = 'myapp://docs/old?tab=overview#examples';
  jest.spyOn(Linking, 'getLinkingURL').mockReturnValue(url);
  jest.spyOn(NativeLinking, 'getInitialURL').mockResolvedValue(url);

  await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text>Home</Text>,
      'docs/[slug]': function Document() {
        const { slug, tab, '#': fragment } = useLocalSearchParams();
        return <Text>{`Slug: ${slug}, tab: ${tab}, fragment: ${fragment}`}</Text>;
      },
    },
    { initialUrl: null }
  );

  expect(screen).toHavePathname('/docs/guide');
  expect(screen.getByText('Slug: guide, tab: overview, fragment: examples')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('applies the internal redirect after a synchronous native intent hook passes through an HTTPS launch URL', async () => {
  const url = 'https://app.example/docs/old';
  jest.spyOn(Linking, 'getLinkingURL').mockReturnValue(url);
  jest.spyOn(NativeLinking, 'getInitialURL').mockResolvedValue(url);
  const redirectSystemPath = jest.fn(({ path }: { path: string }) => path);

  await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text>Home</Text>,
      'docs/[slug]': function Document() {
        const { slug } = useLocalSearchParams();
        return <Text>{`Slug: ${slug}`}</Text>;
      },
      '+native-intent': { redirectSystemPath },
    },
    { initialUrl: null }
  );

  expect(redirectSystemPath).toHaveBeenCalledWith({
    path: 'https://app.example/docs/old',
    initial: true,
  });
  expect(screen).toHavePathname('/docs/guide');
  expect(screen.getByText('Slug: guide')).toBeVisible();
});

it('applies the internal redirect to the path returned by an asynchronous native intent hook at launch', async () => {
  const url = 'myapp://legacy';
  jest.spyOn(Linking, 'getLinkingURL').mockReturnValue(url);
  jest.spyOn(NativeLinking, 'getInitialURL').mockResolvedValue(url);
  const redirectSystemPath = jest.fn(async () => '/docs/old');

  await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text>Home</Text>,
      'docs/[slug]': function Document() {
        const { slug } = useLocalSearchParams();
        return <Text>{`Slug: ${slug}`}</Text>;
      },
      '+native-intent': { redirectSystemPath },
    },
    { initialUrl: null }
  );

  expect(redirectSystemPath).toHaveBeenCalledWith({ path: 'myapp://legacy', initial: true });
  expect(screen).toHavePathname('/docs/guide');
  expect(screen.getByText('Slug: guide')).toBeVisible();
});

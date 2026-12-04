import * as Linking from 'expo-linking';
import { Linking as NativeLinking, Text } from 'react-native';

import { useLocalSearchParams } from '../exports';
import Stack from '../layouts/Stack';
import { act, cleanup, renderRouter, screen } from '../testing-library';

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

it('keeps a fragment on a custom-scheme launch URL', async () => {
  jest.spyOn(Linking, 'getLinkingURL').mockReturnValue('myapp://docs/guide#examples');
  jest.spyOn(NativeLinking, 'getInitialURL').mockResolvedValue('myapp://docs/guide#examples');

  await renderRouter(
    {
      index: () => <Text>Home</Text>,
      'docs/guide': function Guide() {
        const { '#': fragment } = useLocalSearchParams();
        return <Text>{`Fragment: ${fragment}`}</Text>;
      },
    },
    { initialUrl: null }
  );

  expect(screen).toHavePathname('/docs/guide');
  expect(screen.getByText('Fragment: examples')).toBeVisible();
});

it('keeps the query and fragment through a live custom-scheme redirect', async () => {
  const addEventListener = jest.spyOn(Linking, 'addEventListener');

  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'docs/guide': function Guide() {
      const { tab, '#': fragment } = useLocalSearchParams();
      return <Text>{`Tab: ${tab}, fragment: ${fragment}`}</Text>;
    },
  });

  const [, listener] = addEventListener.mock.lastCall!;
  await act(async () => listener({ url: 'myapp://docs/old?tab=overview#examples' }));

  expect(screen).toHavePathname('/docs/guide');
  expect(screen.getByText('Tab: overview, fragment: examples')).toBeVisible();
});

it('keeps an escaped number sign in the query and the fragment after a live native intent rewrite', async () => {
  const addEventListener = jest.spyOn(Linking, 'addEventListener');

  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'docs/guide': function Guide() {
      const { tab, '#': fragment } = useLocalSearchParams();
      return <Text>{`Tab: ${tab}, fragment: ${fragment}`}</Text>;
    },
    '+native-intent': {
      redirectSystemPath({ path, initial }) {
        return initial ? path : 'myapp://docs/guide?tab=a%23b#examples';
      },
    },
  });
  expect(screen.getByText('Home')).toBeVisible();

  const [, listener] = addEventListener.mock.lastCall!;
  await act(async () => listener({ url: 'myapp://legacy' }));

  expect(screen).toHavePathname('/docs/guide');
  expect(screen.getByText('Tab: a#b, fragment: examples')).toBeVisible();
});

it('keeps an escaped number sign in the launch query when the URL has no fragment', async () => {
  jest.spyOn(Linking, 'getLinkingURL').mockReturnValue('myapp://docs/guide?tab=a%23b');
  jest.spyOn(NativeLinking, 'getInitialURL').mockResolvedValue('myapp://docs/guide?tab=a%23b');

  await renderRouter(
    {
      index: () => <Text>Home</Text>,
      'docs/guide': function Guide() {
        const params = useLocalSearchParams();
        return <Text>{JSON.stringify(params)}</Text>;
      },
    },
    { initialUrl: null }
  );

  expect(screen).toHavePathname('/docs/guide');
  expect(screen.getByText('{"tab":"a#b"}')).toBeVisible();
});

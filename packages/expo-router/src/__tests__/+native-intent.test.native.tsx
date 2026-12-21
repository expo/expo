import { screen, act } from '@testing-library/react-native';
import { View } from 'react-native';

import { renderRouter } from '../testing-library';
import { Slot } from '../views/Navigator';

const nativeIntentAppDir = './src/__tests__/fixtures/native-intent';

it('can use redirectSystemPath initial', () => {
  renderRouter({
    index: () => <View testID="index" />,
    page: () => <View testID="page" />,
    '+native-intent': {
      redirectSystemPath({ path, initial }) {
        if (initial) {
          return '/page';
        }
        return path;
      },
    },
  });

  expect(screen.getByTestId('page')).toBeVisible();
});

it('uses a +native-intent override when rendering an app directory', () => {
  renderRouter(
    {
      appDir: './src/__tests__/fixtures/context-stubs',
      overrides: {
        _layout: Slot,
        old: () => <View testID="old" />,
        'nested/route': () => <View testID="nested" />,
        '+native-intent': { redirectSystemPath: () => '/nested/route' },
      },
    },
    { initialUrl: '/old' }
  );

  expect(screen.getByTestId('nested')).toBeVisible();
});

it.each(['+native-intent', './+native-intent.js'])(
  'prefers a %s override over the app directory +native-intent.tsx file',
  (key) => {
    renderRouter(
      {
        appDir: nativeIntentAppDir,
        overrides: {
          index: () => <View testID="home" />,
          old: () => <View testID="old" />,
          new: () => <View testID="new" />,
          [key]: { redirectSystemPath: () => '/new' },
        },
      },
      { initialUrl: '/old' }
    );

    expect(screen.getByTestId('new')).toBeVisible();
  }
);

it('loads the app directory +native-intent.tsx file when overrides add routes', () => {
  renderRouter(
    {
      appDir: nativeIntentAppDir,
      overrides: {
        index: () => <View testID="home" />,
        old: () => <View testID="old" />,
      },
    },
    { initialUrl: '/old' }
  );

  expect(screen.getByTestId('home')).toBeVisible();
});

it('can use async redirectSystemPath', async () => {
  let resolve: (path: string) => void;
  const promise = new Promise<string>((res) => (resolve = res));

  renderRouter({
    index: () => <View testID="index" />,
    page: () => <View testID="page" />,
    '+native-intent': {
      redirectSystemPath({ path, initial }) {
        if (initial) {
          return promise;
        }
        return path;
      },
    },
  });

  expect(screen.toJSON()).toBeNull();

  await act(async () => resolve('/page'));

  expect(screen.getByTestId('page')).toBeVisible();
});

it('legacy_subscribe', () => {
  let listener: (url: string) => void = () => {};

  renderRouter({
    index: () => <View testID="index" />,
    apple: () => <View testID="apple" />,
    '+native-intent': {
      legacy_subscribe(listenerFn) {
        listener = listenerFn;
        return () => {};
      },
    },
  });

  expect(screen.getByTestId('index')).toBeVisible();

  act(() => listener('/apple'));
  expect(screen.getByTestId('apple')).toBeVisible();
});

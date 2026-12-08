import { fireEvent, screen } from '@testing-library/react-native';
import { Button } from 'react-native';

import { Stack, useNavigation } from '../index';
import { renderRouter } from '../testing-library';

it('resolves an absolute layout path with a trailing slash', async () => {
  const readId = jest.fn();

  await renderRouter(
    {
      _layout: () => <Stack />,
      'orders/_layout': () => <Stack />,
      'orders/menu/_layout': () => <Stack />,
      'orders/menu/index': function Menu() {
        const navigation = useNavigation('/orders/menu/');
        return <Button title="Read Menu ID" onPress={() => readId(navigation.getId())} />;
      },
    },
    { initialUrl: '/orders/menu' }
  );

  await fireEvent.press(screen.getByRole('button', { name: /^Read Menu ID$/i }));
  expect(readId).toHaveBeenCalledWith('/orders/menu');
});

it('resolves one relative level to a layout with a multi-segment path', async () => {
  const readParent = jest.fn();

  await renderRouter(
    {
      _layout: () => <Stack />,
      'orders/_layout': () => <Stack />,
      'orders/menu/_layout': () => <Stack />,
      'orders/menu/items/_layout': () => <Stack />,
      'orders/menu/items/index': function Items() {
        const navigation = useNavigation('../');
        return (
          <Button
            title="Read Items parent"
            onPress={() => {
              const state = navigation.getState();
              readParent(navigation.getId(), state?.routes[state.index]?.name);
            }}
          />
        );
      },
    },
    { initialUrl: '/orders/menu/items' }
  );

  await fireEvent.press(screen.getByRole('button', { name: /^Read Items parent$/i }));
  expect(readParent).toHaveBeenCalledWith('/orders/menu', 'items');
});

it('resolves two relative levels to the explicit app root', async () => {
  const readRoot = jest.fn();

  await renderRouter({
    _layout: () => <Stack />,
    '(a)/_layout': () => <Stack />,
    '(a)/(b)/_layout': () => <Stack />,
    '(a)/(b)/index': function Home() {
      const root = useNavigation('/');
      const relativeRoot = useNavigation('../..');
      readRoot(relativeRoot, root);
      return null;
    },
  });

  expect(readRoot).toHaveBeenCalled();
  const [relativeRoot, absoluteRoot] = readRoot.mock.lastCall!;
  expect(relativeRoot.getId()).toBe('');
  expect(relativeRoot).toBe(absoluteRoot);
});

it('resolves one relative level to the generated app root', async () => {
  const readRoot = jest.fn();

  await renderRouter({
    '(a)/_layout': () => <Stack />,
    '(a)/index': function Home() {
      const root = useNavigation('/');
      const relativeRoot = useNavigation('../');
      readRoot(relativeRoot, root);
      return null;
    },
  });

  expect(readRoot).toHaveBeenCalled();
  const [relativeRoot, absoluteRoot] = readRoot.mock.lastCall!;
  expect(relativeRoot.getId()).toBe('/expo-router/build/views/Navigator');
  expect(relativeRoot).toBe(absoluteRoot);
});

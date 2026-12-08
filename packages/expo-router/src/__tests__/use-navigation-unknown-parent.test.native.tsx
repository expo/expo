import { fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Button, Text } from 'react-native';

import { Stack, useNavigation } from '../index';
import { renderRouter } from '../testing-library';

afterEach(() => {
  jest.restoreAllMocks();
});

it('rejects an unknown layout from an explicit root navigator', async () => {
  await expect(
    renderRouter({
      _layout: () => <Stack />,
      index: function Home() {
        useNavigation('/non-existent');
        return <Text>Home</Text>;
      },
    })
  ).rejects.toThrow(
    new Error(
      'Could not find parent navigation with route "/non-existent". Available routes are: \'__root\''
    )
  );
});

it('rejects an unknown layout from an implicit root navigator', async () => {
  await expect(
    renderRouter({
      index: function Home() {
        useNavigation('/non-existent');
        return <Text>Home</Text>;
      },
    })
  ).rejects.toThrow(
    new Error(
      "Could not find parent navigation with route \"/non-existent\". Available routes are: '/expo-router/build/views/Navigator', '__root'"
    )
  );
});

it('rejects an unknown nested parent in production', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'orders/_layout': () => <Stack />,
      'orders/menu/_layout': () => <Stack />,
      'orders/menu/index': function Menu() {
        const [showLookup, setShowLookup] = useState(false);
        return (
          <>
            <Button title="Look up parent" onPress={() => setShowLookup(true)} />
            {showLookup && <UnknownParent />}
          </>
        );
      },
    },
    { initialUrl: '/orders/menu' }
  );

  function UnknownParent() {
    useNavigation('/non-existent');
    return <Text>Unknown parent consumer</Text>;
  }

  jest.replaceProperty(process.env, 'NODE_ENV', 'production');

  await expect(
    fireEvent.press(screen.getByRole('button', { name: /^Look up parent$/i }))
  ).rejects.toThrow(
    new Error(
      "Could not find parent navigation with route \"/non-existent\". Available routes are: '/orders/menu', '/orders', '__root'"
    )
  );
});

it('rejects the app root as a parent of the internal navigator', async () => {
  await expect(
    renderRouter({
      _layout: function Layout() {
        useNavigation('/');
        return <Stack />;
      },
      index: () => null,
    })
  ).rejects.toThrow(
    new Error('Could not find parent navigation with route "/". Available routes are: \'__root\'')
  );
});

it('rejects relative ascent from the app root', async () => {
  await expect(
    renderRouter({
      _layout: () => <Stack />,
      index: function Home() {
        useNavigation('../');
        return null;
      },
    })
  ).rejects.toThrow(
    new Error('Invalid parent path "../". Cannot go up 1 levels from the current route.')
  );
});

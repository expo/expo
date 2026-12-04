import { Button, Text } from 'react-native';

import Head from '..';
import { useRouter } from '../../hooks';
import Stack from '../../layouts/Stack';
import { cleanup, fireEvent, renderRouter, screen } from '../../testing-library';

jest.mock('../ExpoHeadModule', () => ({ ExpoHead: null }));

afterEach(async () => {
  await cleanup();
  jest.useRealTimers();
});

it('renders the app through Head.Provider when Head discards its children', async () => {
  await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      index: function Home() {
        const router = useRouter();
        return (
          <>
            <Head>
              <title>Home</title>
              <meta name="description" content="Welcome home" />
              <Text>Inside Head</Text>
            </Head>
            <Text>Home screen</Text>
            <Button
              title="Open about"
              accessibilityLabel="Open about"
              onPress={() => router.push('/about')}
            />
          </>
        );
      },
      about: function About() {
        const router = useRouter();
        return (
          <>
            <Text>About screen</Text>
            <Button
              title="Back to home"
              accessibilityLabel="Back to home"
              onPress={() => router.back()}
            />
          </>
        );
      },
    },
    { wrapper: Head.Provider }
  );

  expect(screen.getByText('Home screen')).toBeVisible();
  expect(screen.queryByText('Inside Head', { includeHiddenElements: true })).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: 'Open about' }));
  expect(screen.getByText('About screen')).toBeVisible();
  expect(screen.queryByText('Inside Head', { includeHiddenElements: true })).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: 'Back to home' }));
  expect(screen.getByText('Home screen')).toBeVisible();
  expect(screen.queryByText('Inside Head', { includeHiddenElements: true })).toBeNull();
});

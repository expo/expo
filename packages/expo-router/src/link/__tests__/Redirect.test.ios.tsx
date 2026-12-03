import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { Button, Text, View } from 'react-native';

import { router } from '../../imperative-api';
import { Stack } from '../../layouts/Stack';
import { renderRouter } from '../../testing-library';
import { Redirect } from '../Redirect';
import { HrefPreview } from '../preview/HrefPreview';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('redirects the host screen when a preview is mounted beside it', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    index: () => (
      <View>
        <Text>Home</Text>
        <HrefPreview href="/preview" />
        <Redirect href="/foo" />
      </View>
    ),
    preview: () => <Text>Preview body</Text>,
    foo: () => <Text>Foo</Text>,
  });

  expect(screen.getByText('Foo')).toBeVisible();
  expect(screen.queryByText('Home', { includeHiddenElements: true })).toBeNull();
  expect(warn).not.toHaveBeenCalled();
});

it('suppresses a redirect in a preview and allows it on actual navigation', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <>
        <Text>Home</Text>
        <HrefPreview href="/preview" />
        <Button
          title="Open previewed screen"
          accessibilityLabel="Open previewed screen"
          onPress={() => router.push('/preview')}
        />
      </>
    ),
    preview: () => (
      <>
        <Text>Preview body</Text>
        <View testID="redirect-container">
          <Redirect href="/foo" />
        </View>
      </>
    ),
    foo: () => <Text>Foo</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Preview body')).toBeVisible();
  expect(within(screen.getByTestId('redirect-container')).queryByRole('link')).toBeNull();
  expect(screen.queryByText('Foo', { includeHiddenElements: true })).toBeNull();
  expect(warn).not.toHaveBeenCalled();

  await act(() => fireEvent.press(screen.getByLabelText('Open previewed screen')));
  expect(screen.getByText('Foo')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

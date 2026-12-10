import { fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Button, Text } from 'react-native';

import { useLocalSearchParams, useRouter, useSegments } from '../../exports';
import { Stack } from '../../layouts/Stack';
import { useIsPreview } from '../../link';
import { HrefPreview } from '../../link/preview/HrefPreview';
import { renderRouter } from '../../testing-library';

afterEach(() => {
  jest.useRealTimers();
});

it('reads the preview target without changing the host segments', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [href, setHref] = useState<'/foo' | '/bar'>();
      return (
        <>
          <Text>Host segments {JSON.stringify(useSegments())}</Text>
          <Button title="Preview Foo" onPress={() => setHref('/foo')} />
          <Button title="Preview Bar" onPress={() => setHref('/bar')} />
          <Button title="Hide preview" onPress={() => setHref(undefined)} />
          {href && <HrefPreview href={href} />}
        </>
      );
    },
    foo: function Foo() {
      return <Text>Foo segments {JSON.stringify(useSegments())}</Text>;
    },
    bar: function Bar() {
      return <Text>Bar segments {JSON.stringify(useSegments())}</Text>;
    },
  });

  expect(screen.getByText('Host segments []')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Preview Foo' }));
  expect(screen.getByText('Foo segments ["foo"]')).toBeVisible();
  expect(screen.getByText('Host segments []')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Hide preview' }));
  expect(screen.queryByText('Foo segments ["foo"]')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Preview Bar' }));
  expect(screen.getByText('Bar segments ["bar"]')).toBeVisible();
  expect(screen.getByText('Host segments []')).toBeVisible();
});

it.skip('preserves dynamic file tokens in a preview', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [showPreview, setShowPreview] = useState(false);
      const router = useRouter();
      return (
        <>
          <Button title="Preview user" onPress={() => setShowPreview(true)} />
          <Button title="Hide preview" onPress={() => setShowPreview(false)} />
          <Button title="Open user" onPress={() => router.push('/42')} />
          {showPreview && <HrefPreview href="/42" />}
        </>
      );
    },
    '[id]': function User() {
      const { id } = useLocalSearchParams();
      const isPreview = useIsPreview();
      return (
        <>
          <Text>User {id}</Text>
          <Text testID={`user-segments-preview-${isPreview}`}>{JSON.stringify(useSegments())}</Text>
        </>
      );
    },
  });

  await fireEvent.press(screen.getByRole('button', { name: 'Preview user' }));
  expect(screen.getByText('User 42')).toBeVisible();
  expect(screen.getByTestId('user-segments-preview-true')).toHaveTextContent('["[id]"]');

  await fireEvent.press(screen.getByRole('button', { name: 'Hide preview' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Open user' }));
  expect(screen.getByText('User 42')).toBeVisible();
  expect(screen.getByTestId('user-segments-preview-false')).toHaveTextContent('["[id]"]');
});

it.skip('excludes query data from preview segments', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [href, setHref] = useState<'/foo?tab=overview' | '/foo?tab=activity'>();
      return (
        <>
          <Button title="Preview overview" onPress={() => setHref('/foo?tab=overview')} />
          <Button title="Preview activity" onPress={() => setHref('/foo?tab=activity')} />
          {href && <HrefPreview href={href} />}
        </>
      );
    },
    foo: function Foo() {
      const { tab } = useLocalSearchParams();
      return (
        <>
          <Text>Tab {tab}</Text>
          <Text testID="foo-segments">{JSON.stringify(useSegments())}</Text>
        </>
      );
    },
  });

  await fireEvent.press(screen.getByRole('button', { name: 'Preview overview' }));
  expect(screen.getByText('Tab overview')).toBeVisible();
  expect(screen.getByTestId('foo-segments')).toHaveTextContent('["foo"]');

  await fireEvent.press(screen.getByRole('button', { name: 'Preview activity' }));
  expect(screen.getByText('Tab activity')).toBeVisible();
  expect(screen.getByTestId('foo-segments')).toHaveTextContent('["foo"]');
});

it.skip('omits the index file token in a preview', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [showPreview, setShowPreview] = useState(false);
      const router = useRouter();
      return (
        <>
          <Button title="Preview account" onPress={() => setShowPreview(true)} />
          <Button title="Open account" onPress={() => router.push('/account')} />
          {showPreview && <HrefPreview href="/account" />}
        </>
      );
    },
    'account/index': function Account() {
      const isPreview = useIsPreview();
      return (
        <Text testID={`account-segments-preview-${isPreview}`}>
          {JSON.stringify(useSegments())}
        </Text>
      );
    },
  });

  await fireEvent.press(screen.getByRole('button', { name: 'Preview account' }));
  expect(screen.getByTestId('account-segments-preview-true')).toBeVisible();
  expect(screen.getByTestId('account-segments-preview-true')).toHaveTextContent('["account"]');

  await fireEvent.press(screen.getByRole('button', { name: 'Open account' }));
  expect(screen.getByTestId('account-segments-preview-false')).toBeVisible();
  expect(screen.getByTestId('account-segments-preview-false')).toHaveTextContent('["account"]');
});

it.skip('preserves each file segment of a grouped preview', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [showPreview, setShowPreview] = useState(false);
      const router = useRouter();
      return (
        <>
          <Button title="Preview profile" onPress={() => setShowPreview(true)} />
          <Button title="Hide preview" onPress={() => setShowPreview(false)} />
          <Button title="Open profile" onPress={() => router.push('/(feed)/profile')} />
          {showPreview && <HrefPreview href="/(feed)/profile" />}
        </>
      );
    },
    '(feed)/profile': function Profile() {
      const isPreview = useIsPreview();
      return (
        <Text testID={`profile-segments-preview-${isPreview}`}>
          {JSON.stringify(useSegments())}
        </Text>
      );
    },
  });

  await fireEvent.press(screen.getByRole('button', { name: 'Preview profile' }));
  expect(screen.getByTestId('profile-segments-preview-true')).toBeVisible();
  expect(screen.getByTestId('profile-segments-preview-true')).toHaveTextContent(
    '["(feed)","profile"]'
  );

  await fireEvent.press(screen.getByRole('button', { name: 'Hide preview' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Open profile' }));
  expect(screen.getByTestId('profile-segments-preview-false')).toBeVisible();
  expect(screen.getByTestId('profile-segments-preview-false')).toHaveTextContent(
    '["(feed)","profile"]'
  );
});

it('preserves the group segment of a preview inside a group layout', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [showPreview, setShowPreview] = useState(false);
      const router = useRouter();
      return (
        <>
          <Button title="Preview profile" onPress={() => setShowPreview(true)} />
          <Button title="Hide preview" onPress={() => setShowPreview(false)} />
          <Button title="Open profile" onPress={() => router.push('/(feed)/profile')} />
          {showPreview && <HrefPreview href="/(feed)/profile" />}
        </>
      );
    },
    '(feed)/_layout': () => <Stack />,
    '(feed)/profile': function Profile() {
      const isPreview = useIsPreview();
      return (
        <Text testID={`profile-segments-preview-${isPreview}`}>
          {JSON.stringify(useSegments())}
        </Text>
      );
    },
  });

  await fireEvent.press(screen.getByRole('button', { name: 'Preview profile' }));
  expect(screen.getByTestId('profile-segments-preview-true')).toBeVisible();
  expect(screen.getByTestId('profile-segments-preview-true')).toHaveTextContent(
    '["(feed)","profile"]'
  );

  await fireEvent.press(screen.getByRole('button', { name: 'Hide preview' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Open profile' }));
  expect(screen.getByTestId('profile-segments-preview-false')).toBeVisible();
  expect(screen.getByTestId('profile-segments-preview-false')).toHaveTextContent(
    '["(feed)","profile"]'
  );
});

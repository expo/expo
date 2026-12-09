import { fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Button, Text } from 'react-native';

import { usePathname, useRouter } from '../../exports';
import { Stack } from '../../layouts/Stack';
import { useIsPreview } from '../../link';
import { HrefPreview } from '../../link/preview/HrefPreview';
import { renderRouter } from '../../testing-library';

afterEach(() => {
  jest.useRealTimers();
});

it('reads the preview destination while the host stays selected', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [showPreview, setShowPreview] = useState(false);
      const router = useRouter();
      return (
        <>
          <Text>Host path {usePathname()}</Text>
          <Button title="Show preview" onPress={() => setShowPreview(true)} />
          <Button title="Open Foo" onPress={() => router.push('/foo')} />
          {showPreview && <HrefPreview href="/foo" />}
        </>
      );
    },
    foo: function Foo() {
      const isPreview = useIsPreview();
      return <Text testID={`preview-${isPreview}`}>{usePathname()}</Text>;
    },
  });

  expect(screen.getByText('Host path /')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Show preview' }));
  expect(screen.getByText('Host path /')).toBeVisible();
  expect(screen.getByTestId('preview-true')).toBeVisible();
  expect(screen.getByTestId('preview-true')).toHaveTextContent('/foo');

  await fireEvent.press(screen.getByRole('button', { name: 'Open Foo' }));
  expect(screen.getByTestId('preview-false')).toBeVisible();
  expect(screen.getByTestId('preview-false')).toHaveTextContent('/foo');
});

it.skip('excludes search and fragment from the preview pathname', async () => {
  const href = '/users/42?tab=overview#bio';
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [showPreview, setShowPreview] = useState(false);
      const router = useRouter();
      return (
        <>
          <Text>Host path {usePathname()}</Text>
          <Button title="Show preview" onPress={() => setShowPreview(true)} />
          <Button title="Open user" onPress={() => router.push(href)} />
          {showPreview && <HrefPreview href={href} />}
        </>
      );
    },
    'users/[id]': function User() {
      const isPreview = useIsPreview();
      return <Text testID={`preview-${isPreview}`}>{usePathname()}</Text>;
    },
  });

  expect(screen.getByText('Host path /')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Show preview' }));
  expect(screen.getByText('Host path /')).toBeVisible();
  expect(screen.getByTestId('preview-true')).toBeVisible();
  expect(screen.getByTestId('preview-true')).toHaveTextContent('/users/42');

  await fireEvent.press(screen.getByRole('button', { name: 'Open user' }));
  expect(screen.getByTestId('preview-false')).toBeVisible();
  expect(screen.getByTestId('preview-false')).toHaveTextContent('/users/42');
});

it.skip('resolves an object href to the preview pathname', async () => {
  const href = { pathname: '/users/[id]', params: { id: '42' } };
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [showPreview, setShowPreview] = useState(false);
      const router = useRouter();
      return (
        <>
          <Text>Host path {usePathname()}</Text>
          <Button title="Show preview" onPress={() => setShowPreview(true)} />
          <Button title="Open user" onPress={() => router.push(href)} />
          {showPreview && <HrefPreview href={href} />}
        </>
      );
    },
    'users/[id]': function User() {
      const isPreview = useIsPreview();
      return <Text testID={`preview-${isPreview}`}>{usePathname()}</Text>;
    },
  });

  expect(screen.getByText('Host path /')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Show preview' }));
  expect(screen.getByText('Host path /')).toBeVisible();
  expect(screen.getByTestId('preview-true')).toBeVisible();
  expect(screen.getByTestId('preview-true')).toHaveTextContent('/users/42');

  await fireEvent.press(screen.getByRole('button', { name: 'Open user' }));
  expect(screen.getByTestId('preview-false')).toBeVisible();
  expect(screen.getByTestId('preview-false')).toHaveTextContent('/users/42');
});

it.skip('resolves a relative href to the preview pathname', async () => {
  const href = '../foo';
  await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text>Home</Text>,
      'inner/_layout': () => <Stack />,
      'inner/index': function Inner() {
        const [showPreview, setShowPreview] = useState(false);
        const router = useRouter();
        return (
          <>
            <Text>Host path {usePathname()}</Text>
            <Button title="Show preview" onPress={() => setShowPreview(true)} />
            <Button title="Open Foo" onPress={() => router.push(href)} />
            {showPreview && <HrefPreview href={href} />}
          </>
        );
      },
      foo: function Foo() {
        const isPreview = useIsPreview();
        return <Text testID={`preview-${isPreview}`}>{usePathname()}</Text>;
      },
    },
    { initialUrl: '/inner' }
  );

  expect(screen.getByText('Host path /inner')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Show preview' }));
  expect(screen.getByText('Host path /inner')).toBeVisible();
  expect(screen.getByTestId('preview-true')).toBeVisible();
  expect(screen.getByTestId('preview-true')).toHaveTextContent('/foo');

  await fireEvent.press(screen.getByRole('button', { name: 'Open Foo' }));
  expect(screen.getByTestId('preview-false')).toBeVisible();
  expect(screen.getByTestId('preview-false')).toHaveTextContent('/foo');
});

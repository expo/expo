import { act, fireEvent, screen } from '@testing-library/react-native';
import { useState, type ReactElement } from 'react';
import { Button, Text } from 'react-native';

import {
  ErrorBoundary as DefaultErrorBoundary,
  Slot,
  router,
  useRouter,
  type ErrorBoundaryProps,
} from '../../exports';
import { Stack } from '../../layouts/Stack';
import { renderRouter } from '../../testing-library';

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('uses the route boundary before either layout boundary', async () => {
  const loadError = new Error('Catalog unavailable');

  await renderRouter(
    {
      _layout: {
        default: () => (
          <>
            <Text>Root shell</Text>
            <Slot />
          </>
        ),
        ErrorBoundary: ({ error }: ErrorBoundaryProps) => <Text>Root error: {error.message}</Text>,
      },
      'shop/_layout': {
        default: function ShopLayout() {
          const router = useRouter();
          return (
            <>
              <Text>Shop shell</Text>
              <Button
                title="Open shop index"
                accessibilityLabel="Open shop index"
                onPress={() => router.navigate('/shop')}
              />
              <Slot />
            </>
          );
        },
        ErrorBoundary: ({ error }: ErrorBoundaryProps) => <Text>Shop error: {error.message}</Text>,
      },
      'shop/index': () => <Text>Shop index</Text>,
      'shop/broken': {
        default: () => {
          throw loadError;
        },
        ErrorBoundary: ({ error }: ErrorBoundaryProps) => <Text>Route error: {error.message}</Text>,
      },
    },
    { initialUrl: '/shop/broken' }
  );

  expect(screen.getByText('Route error: Catalog unavailable')).toBeVisible();
  expect(screen.getByText('Root shell')).toBeVisible();
  expect(screen.getByText('Shop shell')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Open shop index' }));

  expect(screen.getByText('Shop index')).toBeVisible();
  expect(screen.getByText('Root shell')).toBeVisible();
  expect(screen.getByText('Shop shell')).toBeVisible();
  expect(screen.queryByText('Route error: Catalog unavailable')).toBeNull();
});

it('uses the parent boundary when the route fallback throws', async () => {
  await renderRouter({
    _layout: {
      default: () => <Slot />,
      ErrorBoundary: ({ error }: ErrorBoundaryProps) => (
        <Text>Parent fallback: {error.message}</Text>
      ),
    },
    index: {
      default: () => {
        throw new Error('Page failed');
      },
      ErrorBoundary: () => {
        throw new Error('Fallback failed');
      },
    },
  });

  expect(screen.getByText('Parent fallback: Fallback failed')).toBeVisible();
});

it('uses a layout boundary when its own layout throws before rendering its slot', async () => {
  await renderRouter(
    {
      _layout: {
        default: () => <Slot />,
        ErrorBoundary: ({ error }: ErrorBoundaryProps) => (
          <Text>Root fallback: {error.message}</Text>
        ),
      },
      'shop/_layout': {
        default: () => {
          throw new Error('Shop failed');
        },
        ErrorBoundary: ({ error }: ErrorBoundaryProps) => (
          <Text>Shop fallback: {error.message}</Text>
        ),
      },
      'shop/index': () => <Text>Shop index</Text>,
    },
    { initialUrl: '/shop' }
  );

  expect(screen.getByText('Shop fallback: Shop failed')).toBeVisible();
});

it('recovers through the nearest layout boundary while preserving the root layout state', async () => {
  const loadError = new Error('Catalog unavailable');
  let renderCatalog = (loadCatalog: () => void): ReactElement => (
    <Button title="Load catalog" accessibilityLabel="Load catalog" onPress={loadCatalog} />
  );

  await renderRouter(
    {
      _layout: {
        default: function RootLayout() {
          const [draft, setDraft] = useState('Empty root draft');
          return (
            <>
              <Text>{draft}</Text>
              <Button
                title="Save root draft"
                accessibilityLabel="Save root draft"
                onPress={() => setDraft('Saved root draft')}
              />
              <Slot />
            </>
          );
        },
        ErrorBoundary: ({ error }: ErrorBoundaryProps) => <Text>Root error: {error.message}</Text>,
      },
      'shop/_layout': {
        default: () => (
          <>
            <Text>Shop shell</Text>
            <Slot />
          </>
        ),
        ErrorBoundary: ({ error, retry }: ErrorBoundaryProps) => (
          <>
            <Text>Shop error: {error.message}</Text>
            <Button title="Retry shop" accessibilityLabel="Retry shop" onPress={retry} />
          </>
        ),
      },
      'shop/broken': function Catalog() {
        const [renderContent, setRenderContent] = useState(() => renderCatalog);
        return renderContent(() => {
          setRenderContent(() => () => {
            throw loadError;
          });
        });
      },
    },
    { initialUrl: '/shop/broken' }
  );

  await fireEvent.press(screen.getByRole('button', { name: 'Save root draft' }));
  expect(screen.getByText('Saved root draft')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Load catalog' }));

  expect(screen.getByText('Shop error: Catalog unavailable')).toBeVisible();
  expect(screen.getByText('Saved root draft')).toBeVisible();
  expect(screen.queryByText('Shop shell', { includeHiddenElements: true })).toBeNull();

  renderCatalog = () => <Text>Catalog loaded</Text>;
  await act(async () => {
    fireEvent.press(screen.getByRole('button', { name: 'Retry shop' }));
  });

  expect(screen.getByText('Catalog loaded')).toBeVisible();
  expect(screen.getByText('Saved root draft')).toBeVisible();
  expect(screen.getByText('Shop shell')).toBeVisible();
  expect(screen.queryByText('Shop error: Catalog unavailable')).toBeNull();
});

it('recovers through the root layout boundary when nearer routes have no boundary', async () => {
  const loadError = new Error('Catalog unavailable');
  let renderCatalog = (): ReactElement => {
    throw loadError;
  };

  await renderRouter(
    {
      _layout: {
        default: () => (
          <>
            <Text>Root shell</Text>
            <Slot />
          </>
        ),
        ErrorBoundary: ({ error, retry }: ErrorBoundaryProps) => (
          <>
            <Text>Root error: {error.message}</Text>
            <Button title="Retry root" accessibilityLabel="Retry root" onPress={retry} />
          </>
        ),
      },
      'shop/_layout': () => (
        <>
          <Text>Shop shell</Text>
          <Slot />
        </>
      ),
      'shop/broken': () => renderCatalog(),
    },
    { initialUrl: '/shop/broken' }
  );

  expect(screen.getByText('Root error: Catalog unavailable')).toBeVisible();
  expect(screen.queryByText('Root shell', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('Shop shell', { includeHiddenElements: true })).toBeNull();

  renderCatalog = () => <Text>Catalog loaded</Text>;
  await act(async () => {
    fireEvent.press(screen.getByRole('button', { name: 'Retry root' }));
  });

  expect(screen.getByText('Catalog loaded')).toBeVisible();
  expect(screen.getByText('Root shell')).toBeVisible();
  expect(screen.getByText('Shop shell')).toBeVisible();
  expect(screen.queryByText('Root error: Catalog unavailable')).toBeNull();
});

it('passes the original thrown error to the route boundary', async () => {
  const loadError = new Error('Catalog unavailable');
  const inspectError = jest.fn<void, [Error]>();

  await renderRouter({
    index: {
      default: () => {
        throw loadError;
      },
      ErrorBoundary: ({ error }: ErrorBoundaryProps) => (
        <>
          <Text>{error.message}</Text>
          <Button
            title="Inspect error"
            accessibilityLabel="Inspect error"
            onPress={() => inspectError(error)}
          />
        </>
      ),
    },
  });

  expect(screen.getByText('Catalog unavailable')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Inspect error' }));

  expect(inspectError).toHaveBeenCalledTimes(1);
  const [firstInspection] = inspectError.mock.calls;
  expect(firstInspection?.[0]).toBe(loadError);
});

it('resolves each retry promise and renders the same route again', async () => {
  const firstError = new Error('First failure');
  const secondError = new Error('Second failure');
  let renderCatalog = (): ReactElement => {
    throw firstError;
  };
  const onRetried = jest.fn<void, [unknown]>();

  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => (
      <Button
        title="Open catalog"
        accessibilityLabel="Open catalog"
        onPress={() => router.push('/broken')}
      />
    ),
    broken: {
      default: () => renderCatalog(),
      ErrorBoundary: ({ error, retry }: ErrorBoundaryProps) => (
        <>
          <Text>Catalog error: {error.message}</Text>
          <Button
            title="Retry catalog"
            accessibilityLabel="Retry catalog"
            onPress={async () => {
              await retry();
              onRetried(screen.queryByText('Catalog loaded'));
            }}
          />
        </>
      ),
    },
  });

  await fireEvent.press(screen.getByRole('button', { name: 'Open catalog' }));
  expect(screen.getByText('Catalog error: First failure')).toBeVisible();

  renderCatalog = () => {
    throw secondError;
  };
  await act(async () => {
    fireEvent.press(screen.getByRole('button', { name: 'Retry catalog' }));
  });

  expect(screen.getByText('Catalog error: Second failure')).toBeVisible();
  expect(screen.queryByText('Catalog error: First failure')).toBeNull();
  expect(onRetried).toHaveBeenCalledTimes(1);
  onRetried.mockClear();

  renderCatalog = () => <Text>Catalog loaded</Text>;
  await act(async () => {
    fireEvent.press(screen.getByRole('button', { name: 'Retry catalog' }));
  });

  expect(onRetried).toHaveBeenCalledTimes(1);
  // The retry promise resolves after the recovered route renders.
  expect(onRetried.mock.lastCall?.[0]).toHaveTextContent('Catalog loaded');
  expect(screen.getByText('Catalog loaded')).toBeVisible();
  expect(screen).toHavePathname('/broken');
  expect(screen.queryByRole('button', { name: 'Retry catalog' })).toBeNull();

  await act(() => router.back());

  expect(screen.getByRole('button', { name: 'Open catalog' })).toBeVisible();
});

it('shows the error details and recovers through the built-in Retry control', async () => {
  const loadError = new Error('Catalog unavailable');
  let renderCatalog = (): ReactElement => {
    throw loadError;
  };

  await renderRouter(
    {
      broken: {
        default: () => renderCatalog(),
        ErrorBoundary: DefaultErrorBoundary,
      },
    },
    { initialUrl: '/broken' }
  );

  expect(screen.getByRole('heading', { name: 'Something went wrong' })).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Error: Catalog unavailable' })).toBeVisible();
  expect(screen.getByText('Retry')).toBeVisible();

  renderCatalog = () => <Text>Catalog loaded</Text>;
  await act(async () => {
    fireEvent.press(screen.getByText('Retry'));
  });

  expect(screen.getByText('Catalog loaded')).toBeVisible();
  expect(screen).toHavePathname('/broken');
  expect(screen.queryByRole('heading', { name: 'Something went wrong' })).toBeNull();
  expect(screen.queryByText('Retry')).toBeNull();
});

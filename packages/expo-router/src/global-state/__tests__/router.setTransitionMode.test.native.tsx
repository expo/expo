import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { expectTypeOf } from 'expect-type';
import {
  act as reactAct,
  createContext,
  Suspense,
  use,
  useCallback,
  useEffect,
  useState,
  type PropsWithChildren,
} from 'react';
import { Button, Text } from 'react-native';

import { lazyModule } from '../../__tests__/lazyModule';
import {
  router,
  unstable_useIsNavigating,
  useFocusEffect,
  useIsFocused,
  useNavigation,
  usePathname,
  useRouter,
  type NavigationTransitionMode,
} from '../../exports';
import { Stack } from '../../layouts/Stack';
import { Link } from '../../link/Link';
import { renderRouter } from '../../testing-library';

afterEach(async () => {
  await cleanup();
  router.setTransitionMode('preload-only');
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('shows the fallback for an ordinary push in the default mode', async () => {
  const details = Promise.withResolvers<string>();
  await renderRouter({
    _layout: {
      default: function Layout() {
        return (
          <>
            <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
            <Stack />
          </>
        );
      },
      SuspenseFallback: () => <Text>Loading screen</Text>,
    },
    index: function Home() {
      const [draft, setDraft] = useState('Empty home draft');
      return (
        <>
          <Text>{draft}</Text>
          <Button title="Save home draft" onPress={() => setDraft('Saved home draft')} />
        </>
      );
    },
    details: function Details() {
      return <Text>{use(details.promise)}</Text>;
    },
  });

  await fireEvent.press(screen.getByRole('button', { name: /^Save home draft$/i }));
  expect(screen.getByText('Saved home draft')).toBeVisible();

  const navigation = reactAct(() => router.push('/details'));
  try {
    expect(screen.getByText('Loading screen')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('false');
    expect(screen.queryByText('Saved home draft')).toBeNull();
  } finally {
    await act(() => details.resolve('Details'));
    await navigation;
  }

  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');
  await act(() => router.back());
  expect(screen.getByText('Saved home draft')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('preloads a slow route in a transition by default', async () => {
  const details = Promise.withResolvers<string>();
  await renderRouter({
    _layout: {
      default: function Layout() {
        return (
          <>
            <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
            <Stack activityEnabled={false} />
          </>
        );
      },
      SuspenseFallback: () => <Text>Loading screen</Text>,
    },
    index: () => <Text>Home</Text>,
    details: function Details() {
      return <Text>{use(details.promise)}</Text>;
    },
  });

  const navigation = reactAct(() => router.prefetch('/details'));
  try {
    expect(screen.getByText('Home')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('true');
    expect(screen.queryByText('Loading screen', { includeHiddenElements: true })).toBeNull();
  } finally {
    await act(() => details.resolve('Details'));
    await navigation;
  }

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Details', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');

  await act(() => router.push('/details'));
  expect(screen.getByText('Details')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('preloads urgently when never overrides an explicit opt-in', async () => {
  const details = Promise.withResolvers<string>();
  await renderRouter({
    _layout: {
      default: function Layout() {
        return (
          <>
            <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
            <Stack activityEnabled={false} />
          </>
        );
      },
      SuspenseFallback: () => <Text>Loading screen</Text>,
    },
    index: () => <Text>Home</Text>,
    details: function Details() {
      return <Text>{use(details.promise)}</Text>;
    },
  });

  await act(() => router.setTransitionMode('never'));
  const navigation = reactAct(() => router.prefetch('/details', { inTransition: true }));
  try {
    expect(screen.getByText('Home')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('false');
    expect(screen.getByText('Loading screen', { includeHiddenElements: true })).not.toBeVisible();
  } finally {
    await act(() => details.resolve('Details'));
    await navigation;
  }

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Details', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');

  await act(() => router.push('/details'));
  expect(screen.getByText('Details')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('preloads urgently under never without an explicit override', async () => {
  const details = Promise.withResolvers<string>();
  await renderRouter({
    _layout: {
      default: function Layout() {
        return (
          <>
            <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
            <Stack activityEnabled={false} />
          </>
        );
      },
      SuspenseFallback: () => <Text>Loading screen</Text>,
    },
    index: () => <Text>Home</Text>,
    details: function Details() {
      return <Text>{use(details.promise)}</Text>;
    },
  });

  await act(() => router.setTransitionMode('never'));
  const navigation = reactAct(() => router.prefetch('/details'));
  try {
    expect(screen.getByText('Home')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('false');
    expect(screen.getByText('Loading screen', { includeHiddenElements: true })).not.toBeVisible();
  } finally {
    await act(() => details.resolve('Details'));
    await navigation;
  }

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Details', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');

  await act(() => router.push('/details'));
  expect(screen.getByText('Details')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('honors always selected before the root mounts', async () => {
  const details = Promise.withResolvers<string>();
  router.setTransitionMode('always');
  await renderRouter({
    _layout: {
      default: function Layout() {
        return (
          <>
            <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
            <Stack />
          </>
        );
      },
      SuspenseFallback: () => <Text>Loading screen</Text>,
    },
    index: () => <Text>Home</Text>,
    details: function Details() {
      return <Text>{use(details.promise)}</Text>;
    },
  });

  const navigation = reactAct(() => router.push('/details'));
  try {
    expect(screen.getByText('Home')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('true');
    expect(screen.queryByText('Loading screen', { includeHiddenElements: true })).toBeNull();
  } finally {
    await act(() => details.resolve('Details'));
    await navigation;
  }

  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');
});

it('honors never selected before the root mounts', async () => {
  const details = Promise.withResolvers<string>();
  router.setTransitionMode('never');
  await renderRouter({
    _layout: {
      default: function Layout() {
        return (
          <>
            <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
            <Stack />
          </>
        );
      },
      SuspenseFallback: () => <Text>Loading screen</Text>,
    },
    index: () => <Text>Home</Text>,
    details: function Details() {
      return <Text>{use(details.promise)}</Text>;
    },
  });

  const navigation = reactAct(() => router.push('/details', { inTransition: true }));
  try {
    expect(screen.getByText('Loading screen')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('false');
    expect(screen.queryByText('Home')).toBeNull();
  } finally {
    await act(() => details.resolve('Details'));
    await navigation;
  }

  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it.skip('honors the mode set at module scope in the root layout', async () => {
  const details = Promise.withResolvers<string>();
  const layout = {
    default: function Layout() {
      return (
        <>
          <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
          <Stack />
        </>
      );
    },
    SuspenseFallback: () => <Text>Loading screen</Text>,
  };

  await renderRouter({
    get _layout() {
      router.setTransitionMode('always');
      // Metro evaluates a route module once even when several consumers read its exports.
      Object.defineProperty(this, '_layout', { value: layout });
      return layout;
    },
    index: () => <Text>Home</Text>,
    details: function Details() {
      return <Text>{use(details.promise)}</Text>;
    },
  });

  const navigation = reactAct(() => router.push('/details'));
  try {
    expect(screen.getByTestId('pending')).toHaveTextContent('true');
    expect(screen.getByText('Home')).toBeVisible();
    expect(screen.queryByText('Loading screen', { includeHiddenElements: true })).toBeNull();
  } finally {
    await act(() => details.resolve('Details'));
    await navigation;
  }

  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');
});

it('applies the screen hook mode to later singleton navigation', async () => {
  const details = Promise.withResolvers<string>();
  const review = Promise.withResolvers<string>();
  await renderRouter({
    _layout: {
      default: function Layout() {
        return (
          <>
            <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
            <Stack />
          </>
        );
      },
      SuspenseFallback: () => <Text>Loading screen</Text>,
    },
    index: () => <Text>Home</Text>,
    editor: function Editor() {
      const screenRouter = useRouter();

      return (
        <>
          <Text>Editor</Text>
          <Button
            title="Enable transitions"
            onPress={() => screenRouter.setTransitionMode('always')}
          />
          <Button
            title="Disable transitions"
            onPress={() => screenRouter.setTransitionMode('never')}
          />
        </>
      );
    },
    details: function Details() {
      return <Text>{use(details.promise)}</Text>;
    },
    review: function Review() {
      return <Text>{use(review.promise)}</Text>;
    },
  });

  await act(() => router.push('/editor'));
  await fireEvent.press(screen.getByRole('button', { name: /^enable transitions$/i }));

  const openingDetails = reactAct(() => router.push('/details'));
  try {
    expect(screen.getByText('Editor')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('true');
    expect(screen.queryByText('Loading screen', { includeHiddenElements: true })).toBeNull();
  } finally {
    await act(() => details.resolve('Details'));
    await openingDetails;
  }

  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');
  await act(() => router.back());
  expect(screen.getByText('Editor')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: /^disable transitions$/i }));

  const openingReview = reactAct(() => router.push('/review', { inTransition: true }));
  try {
    expect(screen.getByText('Loading screen')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('false');
    expect(screen.queryByText('Editor')).toBeNull();
  } finally {
    await act(() => review.resolve('Review'));
    await openingReview;
  }

  expect(screen.getByText('Review')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');
  await act(() => router.back());
  expect(screen.getByText('Editor')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('uses the new mode for the next batch and restores opt-in under preload-only', async () => {
  const first = Promise.withResolvers<string>();
  const details = Promise.withResolvers<string>();
  const next = Promise.withResolvers<string>();
  await renderRouter({
    _layout: {
      default: function Layout() {
        return (
          <>
            <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
            <Stack />
          </>
        );
      },
      SuspenseFallback: () => <Text>Loading screen</Text>,
    },
    index: () => <Text>Home</Text>,
    first: function First() {
      return <Text>{use(first.promise)}</Text>;
    },
    details: function Details() {
      return <Text>{use(details.promise)}</Text>;
    },
    next: function Next() {
      return <Text>{use(next.promise)}</Text>;
    },
  });

  const openingFirst = reactAct(() => {
    router.setTransitionMode('always');
    router.push('/first');
  });
  try {
    expect(screen.getByText('Home')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('true');
    expect(screen.queryByText('Loading screen', { includeHiddenElements: true })).toBeNull();
  } finally {
    await act(() => first.resolve('First'));
    await openingFirst;
  }

  expect(screen.getByText('First')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);

  const openingDetails = reactAct(() => {
    router.setTransitionMode('preload-only');
    router.push('/details');
  });
  try {
    expect(screen.getByText('Loading screen')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('false');
    expect(screen.queryByText('Home')).toBeNull();
  } finally {
    await act(() => details.resolve('Details'));
    await openingDetails;
  }

  expect(screen.getByText('Details')).toBeVisible();

  const openingNext = reactAct(() => router.push('/next', { inTransition: true }));
  try {
    expect(screen.getByText('Details')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('true');
    expect(screen.queryByText('Loading screen', { includeHiddenElements: true })).toBeNull();
  } finally {
    await act(() => next.resolve('Next'));
    await openingNext;
  }

  expect(screen.getByText('Next')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');
  await act(() => router.back());
  expect(screen.getByText('Details')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('overrides an explicit push opt-in after switching to never', async () => {
  const details = Promise.withResolvers<string>();
  router.setTransitionMode('always');
  await renderRouter({
    _layout: {
      default: function Layout() {
        return (
          <>
            <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
            <Stack />
          </>
        );
      },
      SuspenseFallback: () => <Text>Loading screen</Text>,
    },
    index: () => <Text>Home</Text>,
    details: function Details() {
      return <Text>{use(details.promise)}</Text>;
    },
  });

  const navigation = reactAct(() => {
    router.setTransitionMode('never');
    router.push('/details', { inTransition: true });
  });
  try {
    expect(screen.getByText('Loading screen')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('false');
    expect(screen.queryByText('Home')).toBeNull();
  } finally {
    await act(() => details.resolve('Details'));
    await navigation;
  }

  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('allows a single push to opt out without changing always for later pushes', async () => {
  const details = Promise.withResolvers<string>();
  const next = Promise.withResolvers<string>();
  await renderRouter({
    _layout: {
      default: function Layout() {
        return (
          <>
            <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
            <Stack />
          </>
        );
      },
      SuspenseFallback: () => <Text>Loading screen</Text>,
    },
    index: () => <Text>Home</Text>,
    details: function Details() {
      return <Text>{use(details.promise)}</Text>;
    },
    next: function Next() {
      return <Text>{use(next.promise)}</Text>;
    },
  });

  await act(() => router.setTransitionMode('always'));

  const openingDetails = reactAct(() => router.push('/details', { inTransition: false }));
  try {
    expect(screen.getByText('Loading screen')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('false');
    expect(screen.queryByText('Home')).toBeNull();
  } finally {
    await act(() => details.resolve('Details'));
    await openingDetails;
  }

  expect(screen.getByText('Details')).toBeVisible();

  const openingNext = reactAct(() => router.push('/next'));
  try {
    expect(screen.getByText('Details')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('true');
    expect(screen.queryByText('Loading screen', { includeHiddenElements: true })).toBeNull();
  } finally {
    await act(() => next.resolve('Next'));
    await openingNext;
  }

  expect(screen.getByText('Next')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');
  await act(() => router.back());
  expect(screen.getByText('Details')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('lets the first push opt the entire always batch out', async () => {
  const details = Promise.withResolvers<string>();
  await renderRouter({
    _layout: {
      default: function Layout() {
        return (
          <>
            <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
            <Stack />
          </>
        );
      },
      SuspenseFallback: () => <Text>Loading screen</Text>,
    },
    index: () => <Text>Home</Text>,
    first: () => <Text>First</Text>,
    details: function Details() {
      return <Text>{use(details.promise)}</Text>;
    },
  });

  await act(() => router.setTransitionMode('always'));

  const navigation = reactAct(() => {
    router.push('/first', { inTransition: false });
    router.push('/details');
  });
  try {
    expect(screen.getByText('Loading screen')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('false');
    expect(screen.queryByText('Home')).toBeNull();
  } finally {
    await act(() => details.resolve('Details'));
    await navigation;
  }

  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');
  await act(() => router.back());
  expect(screen.getByText('First')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('lets the last push opt the entire always batch out', async () => {
  const details = Promise.withResolvers<string>();
  await renderRouter({
    _layout: {
      default: function Layout() {
        return (
          <>
            <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
            <Stack />
          </>
        );
      },
      SuspenseFallback: () => <Text>Loading screen</Text>,
    },
    index: () => <Text>Home</Text>,
    first: () => <Text>First</Text>,
    details: function Details() {
      return <Text>{use(details.promise)}</Text>;
    },
  });

  await act(() => router.setTransitionMode('always'));

  const navigation = reactAct(() => {
    router.push('/first');
    router.push('/details', { inTransition: false });
  });
  try {
    expect(screen.getByText('Loading screen')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('false');
    expect(screen.queryByText('Home')).toBeNull();
  } finally {
    await act(() => details.resolve('Details'));
    await navigation;
  }

  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');
  await act(() => router.back());
  expect(screen.getByText('First')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('lets a preload in the middle opt the entire always batch out', async () => {
  const details = Promise.withResolvers<string>();
  await renderRouter({
    _layout: {
      default: function Layout() {
        return (
          <>
            <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
            <Stack />
          </>
        );
      },
      SuspenseFallback: () => <Text>Loading screen</Text>,
    },
    index: () => <Text>Home</Text>,
    first: () => <Text>First</Text>,
    spare: () => <Text>Spare</Text>,
    details: function Details() {
      return <Text>{use(details.promise)}</Text>;
    },
  });

  await act(() => router.setTransitionMode('always'));

  const navigation = reactAct(() => {
    router.push('/first');
    router.prefetch('/spare', { inTransition: false });
    router.push('/details');
  });
  try {
    expect(screen.getByText('Loading screen')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('false');
    expect(screen.queryByText('Home')).toBeNull();
  } finally {
    await act(() => details.resolve('Details'));
    await navigation;
  }

  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');
  await act(() => router.back());
  expect(screen.getByText('First')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('requires every operation in a preload-only batch to qualify', async () => {
  const details = Promise.withResolvers<string>();
  await renderRouter({
    _layout: {
      default: function Layout() {
        return (
          <>
            <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
            <Stack activityEnabled={false} />
          </>
        );
      },
      SuspenseFallback: () => <Text>Loading screen</Text>,
    },
    index: () => <Text>Home</Text>,
    spare: () => <Text>Spare</Text>,
    details: function Details() {
      return <Text>{use(details.promise)}</Text>;
    },
  });

  const navigation = reactAct(() => {
    router.prefetch('/spare');
    router.push('/details');
  });
  try {
    expect(screen.getByText('Loading screen')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('false');
    expect(screen.queryByText('Home')).toBeNull();
  } finally {
    await act(() => details.resolve('Details'));
    await navigation;
  }

  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');
  expect(screen.getByText('Spare', { includeHiddenElements: true })).not.toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
  expect(screen.getByText('Spare', { includeHiddenElements: true })).not.toBeVisible();
});

it('keeps the mounted singleton mode across a root remount', async () => {
  const details = Promise.withResolvers<string>();
  const firstRoot = await renderRouter({
    _layout: {
      default: function Layout() {
        return (
          <>
            <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
            <Stack />
          </>
        );
      },
      SuspenseFallback: () => <Text>Loading screen</Text>,
    },
    index: () => <Text>Home</Text>,
  });

  await act(() => router.setTransitionMode('always'));
  await firstRoot.unmount();

  await renderRouter({
    _layout: {
      default: function Layout() {
        return (
          <>
            <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
            <Stack />
          </>
        );
      },
      SuspenseFallback: () => <Text>Loading screen</Text>,
    },
    index: () => <Text>Home</Text>,
    details: function Details() {
      return <Text>{use(details.promise)}</Text>;
    },
  });

  const navigation = reactAct(() => router.push('/details'));
  try {
    expect(screen.getByText('Home')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('true');
    expect(screen.queryByText('Loading screen', { includeHiddenElements: true })).toBeNull();
  } finally {
    await act(() => details.resolve('Details'));
    await navigation;
  }

  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('keeps the mode set by the screen hook across a root remount', async () => {
  const firstRoot = await renderRouter({
    _layout: () => <Stack />,
    index: function Settings() {
      const screenRouter = useRouter();
      return (
        <Button
          title="Enable transitions"
          onPress={() => screenRouter.setTransitionMode('always')}
        />
      );
    },
  });

  await fireEvent.press(firstRoot.getByRole('button', { name: /^enable transitions$/i }));
  await firstRoot.unmount();

  const details = Promise.withResolvers<string>();
  await renderRouter({
    _layout: {
      default: function Layout() {
        return (
          <>
            <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
            <Stack />
          </>
        );
      },
      SuspenseFallback: () => <Text>Loading screen</Text>,
    },
    index: () => <Text>Home</Text>,
    details: function Details() {
      return <Text>{use(details.promise)}</Text>;
    },
  });

  const navigation = reactAct(() => router.push('/details'));
  try {
    expect(screen.getByTestId('pending')).toHaveTextContent('true');
    expect(screen.getByText('Home')).toBeVisible();
  } finally {
    await act(() => details.resolve('Details'));
    await navigation;
  }

  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');
});

it('applies always to a queued back action', async () => {
  const homeContent = Promise.withResolvers<string>();
  let waitOnReturn = false;

  await renderRouter({
    _layout: {
      default: function Layout() {
        return (
          <>
            <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
            <Stack />
          </>
        );
      },
      SuspenseFallback: () => <Text>Loading home</Text>,
    },
    index: function Home() {
      const isFocused = useIsFocused();
      const [draft, setDraft] = useState('Empty home draft');
      return (
        <>
          <Text>{draft}</Text>
          <Button title="Save home draft" onPress={() => setDraft('Saved home draft')} />
          {isFocused && waitOnReturn && <ReturningHome />}
        </>
      );
    },
    editor: () => <Text>Editor</Text>,
  });

  function ReturningHome() {
    return <Text>{use(homeContent.promise)}</Text>;
  }

  await act(() => router.setTransitionMode('always'));
  await fireEvent.press(screen.getByRole('button', { name: /^save home draft$/i }));
  expect(screen.getByText('Saved home draft')).toBeVisible();
  await act(() => router.push('/editor'));
  expect(screen.getByText('Editor')).toBeVisible();
  waitOnReturn = true;

  const returningHome = reactAct(() => router.back());
  try {
    expect(screen.getByText('Editor')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('true');
    expect(screen.queryByText('Loading home', { includeHiddenElements: true })).toBeNull();
  } finally {
    await act(() => homeContent.resolve('Home is ready'));
    await returningHome;
  }

  expect(screen.getByText('Home is ready')).toBeVisible();
  expect(screen.getByText('Saved home draft')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');
  expect(router.canGoBack()).toBe(false);
});

it('commits two eligible pushes in one always transition', async () => {
  const details = Promise.withResolvers<string>();
  const FirstFocusContext = createContext<() => void>(() => {});

  await renderRouter({
    _layout: {
      default: function Layout() {
        const [focusCount, setFocusCount] = useState(0);
        const recordFocus = useCallback(() => setFocusCount((count) => count + 1), []);

        return (
          <>
            <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
            <Text testID="first-focus">{focusCount}</Text>
            <FirstFocusContext.Provider value={recordFocus}>
              <Stack />
            </FirstFocusContext.Provider>
          </>
        );
      },
      SuspenseFallback: () => <Text>Loading screen</Text>,
    },
    index: () => <Text>Home</Text>,
    first: function First() {
      const recordFocus = use(FirstFocusContext);
      useFocusEffect(recordFocus);
      return <Text>First</Text>;
    },
    details: function Details() {
      return <Text>{use(details.promise)}</Text>;
    },
  });

  await act(() => router.setTransitionMode('always'));

  const navigation = reactAct(() => {
    router.push('/first');
    router.push('/details');
  });
  try {
    expect(screen.getByText('Home')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('true');
    expect(screen.getByTestId('first-focus')).toHaveTextContent('0');
    expect(screen.queryByText('Loading screen', { includeHiddenElements: true })).toBeNull();
  } finally {
    await act(() => details.resolve('Details'));
    await navigation;
  }

  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');
  expect(screen.getByTestId('first-focus')).toHaveTextContent('0');
  await act(() => router.back());
  expect(screen.getByText('First')).toBeVisible();
  expect(screen.getByTestId('first-focus')).toHaveTextContent('1');
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it.skip('keeps mounted screens and their effects when the mode changes', async () => {
  type Effect = 'focus' | 'router' | 'navigation';
  const EffectLogContext = createContext<(effect: Effect) => void>(() => {});

  function EffectLog({ children }: PropsWithChildren) {
    const [counts, setCounts] = useState({ focus: 0, router: 0, navigation: 0 });
    const record = useCallback((effect: Effect) => {
      setCounts((previous) => ({
        ...previous,
        [effect]: previous[effect] + 1,
      }));
    }, []);

    return (
      <EffectLogContext.Provider value={record}>
        <Text testID="effect-counts">
          {`Focus: ${counts.focus}, Router: ${counts.router}, Navigation: ${counts.navigation}`}
        </Text>
        {children}
      </EffectLogContext.Provider>
    );
  }

  await renderRouter(
    {
      _layout: () => <Stack />,
      index: function Home() {
        const screenRouter = useRouter();
        const navigation = useNavigation();
        const record = use(EffectLogContext);
        const [draft, setDraft] = useState('Empty home draft');

        useFocusEffect(
          useCallback(() => {
            record('focus');
          }, [record])
        );
        useEffect(() => {
          record('router');
        }, [record, screenRouter]);
        useEffect(() => {
          record('navigation');
        }, [record, navigation]);

        return (
          <>
            <Text testID="home-draft">{draft}</Text>
            <Button title="Save home draft" onPress={() => setDraft('Saved home draft')} />
            <Button
              title="Enable transitions"
              onPress={() => screenRouter.setTransitionMode('always')}
            />
          </>
        );
      },
      details: () => <Text>Details</Text>,
    },
    { wrapper: EffectLog }
  );

  expect(screen.getByTestId('effect-counts')).toHaveTextContent(
    'Focus: 1, Router: 1, Navigation: 1'
  );
  await fireEvent.press(screen.getByRole('button', { name: /^save home draft$/i }));
  expect(screen.getByTestId('home-draft')).toHaveTextContent('Saved home draft');
  await fireEvent.press(screen.getByRole('button', { name: /^enable transitions$/i }));
  expect(screen.getByTestId('home-draft')).toHaveTextContent('Saved home draft');
  expect(screen.getByTestId('effect-counts')).toHaveTextContent(
    'Focus: 1, Router: 1, Navigation: 1'
  );

  await act(() => router.push('/details'));
  expect(screen.getByText('Details')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByTestId('effect-counts')).toHaveTextContent(
    'Focus: 2, Router: 1, Navigation: 1'
  );
});

it.skip('throws outside ExpoRoot without changing the mode of the next root', async () => {
  function OutsideRoot() {
    const screenRouter = useRouter();
    return (
      <Button title="Enable transitions" onPress={() => screenRouter.setTransitionMode('always')} />
    );
  }

  const outsideRoot = await render(<OutsideRoot />);
  await expect(
    fireEvent.press(outsideRoot.getByRole('button', { name: /^enable transitions$/i }))
  ).rejects.toThrow(
    new Error(
      'Attempted to navigate from a component rendered outside the Expo Router root. Render the component inside `ExpoRoot`. If this happened inside `ExpoRoot`, please report a bug at https://github.com/expo/expo/issues.'
    )
  );
  await outsideRoot.unmount();

  const details = Promise.withResolvers<string>();
  await renderRouter({
    _layout: {
      default: function Layout() {
        return (
          <>
            <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
            <Stack />
          </>
        );
      },
      SuspenseFallback: () => <Text>Loading screen</Text>,
    },
    index: () => <Text>Home</Text>,
    details: function Details() {
      return <Text>{use(details.promise)}</Text>;
    },
  });

  const navigation = reactAct(() => router.push('/details'));
  try {
    expect(screen.getByTestId('pending')).toHaveTextContent('false');
    expect(screen.getByText('Loading screen')).toBeVisible();
    expect(screen.queryByText('Home')).toBeNull();
  } finally {
    await act(() => details.resolve('Details'));
    await navigation;
  }

  expect(screen.getByText('Details')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('uses always when a link is pressed', async () => {
  const details = Promise.withResolvers<string>();

  await renderRouter({
    _layout: function Layout() {
      return (
        <>
          <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
          <Suspense fallback={<Text>Loading banner</Text>}>
            <Banner />
          </Suspense>
          <Stack />
        </>
      );
    },
    index: function Home() {
      const [draft, setDraft] = useState('Empty home draft');
      return (
        <>
          <Text>{draft}</Text>
          <Button title="Save home draft" onPress={() => setDraft('Saved home draft')} />
          <Link href="/details">Open details</Link>
        </>
      );
    },
    details: () => <Text>Details</Text>,
  });

  function Banner() {
    const path = usePathname();
    return (
      <Text>
        {path === '/' && 'Home banner'}
        {path === '/details' && <DetailsBanner />}
      </Text>
    );
  }

  function DetailsBanner() {
    return use(details.promise);
  }

  await act(() => router.setTransitionMode('always'));
  await fireEvent.press(screen.getByRole('button', { name: /^save home draft$/i }));
  expect(screen.getByText('Saved home draft')).toBeVisible();

  try {
    await fireEvent.press(screen.getByText('Open details'));
    expect(screen.getByText('Saved home draft')).toBeVisible();
    expect(screen.getByText('Open details')).toBeVisible();
    expect(screen.getByText('Home banner')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('true');
    expect(screen.queryByText('Loading banner', { includeHiddenElements: true })).toBeNull();
  } finally {
    await act(() => details.resolve('Details banner'));
  }

  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.getByText('Details banner')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');
  await act(() => router.back());
  expect(screen.getByText('Saved home draft')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('resumes navigation in a transition after a lazy layout loads', async () => {
  const banner = Promise.withResolvers<string>();
  const layout = lazyModule({
    unstable_settings: { anchor: 'index' },
    default: () => <Stack />,
  });
  await renderRouter({
    _layout: function Layout() {
      return (
        <>
          <Suspense fallback={<Text>Loading banner</Text>}>
            <Banner />
          </Suspense>
          <Stack />
        </>
      );
    },
    index: () => <Text>Home</Text>,
    'profile/_layout': layout.load,
    'profile/index': () => <Text>Profile index</Text>,
    'profile/[id]': () => <Text>Profile one</Text>,
  });

  function Banner() {
    const path = usePathname();
    return (
      <Text>
        {path === '/' && 'Home banner'}
        {path === '/profile/one' && <ProfileBanner />}
      </Text>
    );
  }

  function ProfileBanner() {
    return use(banner.promise);
  }

  await act(() => router.setTransitionMode('always'));

  try {
    await act(() => router.push('/profile/one', { withAnchor: true }));
    expect(screen.getByText('Home')).toBeVisible();
    expect(screen.getByText('Home banner')).toBeVisible();

    await act(async () => layout.resolve());
    expect(screen.getByText('Home')).toBeVisible();
    expect(screen.getByText('Home banner')).toBeVisible();
    expect(screen.queryByText('Loading banner', { includeHiddenElements: true })).toBeNull();
  } finally {
    await act(() => {
      layout.resolve();
      banner.resolve('Profile banner');
    });
  }

  expect(screen.getByText('Profile one')).toBeVisible();
  expect(screen.getByText('Profile banner')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Profile index')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('resumes an opted-in navigation without a transition after a lazy layout loads in never mode', async () => {
  const banner = Promise.withResolvers<string>();
  const layout = lazyModule({
    unstable_settings: { anchor: 'index' },
    default: () => <Stack />,
  });
  await renderRouter({
    _layout: function Layout() {
      return (
        <>
          <Suspense fallback={<Text>Loading banner</Text>}>
            <Banner />
          </Suspense>
          <Stack />
        </>
      );
    },
    index: () => <Text>Home</Text>,
    'profile/_layout': layout.load,
    'profile/index': () => <Text>Profile index</Text>,
    'profile/[id]': () => <Text>Profile one</Text>,
  });

  function Banner() {
    const path = usePathname();
    return (
      <Text>
        {path === '/' && 'Home banner'}
        {path === '/profile/one' && <ProfileBanner />}
      </Text>
    );
  }

  function ProfileBanner() {
    return use(banner.promise);
  }

  await act(() => router.setTransitionMode('never'));

  try {
    await act(() => router.push('/profile/one', { withAnchor: true, inTransition: true }));
    expect(screen.getByText('Home banner')).toBeVisible();

    await act(async () => layout.resolve());
    expect(screen.getByText('Loading banner')).toBeVisible();
  } finally {
    await act(() => {
      layout.resolve();
      banner.resolve('Profile banner');
    });
  }

  expect(screen.getByText('Profile one')).toBeVisible();
  expect(screen.getByText('Profile banner')).toBeVisible();
});

it('changes only the calling hook root when two roots overlap', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const oldDetails = Promise.withResolvers<string>();
  const newDetails = Promise.withResolvers<string>();
  let oldRouter!: ReturnType<typeof useRouter>;
  let newRouter!: ReturnType<typeof useRouter>;

  const oldRoot = await renderRouter({
    _layout: {
      default: function Layout() {
        return (
          <>
            <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
            <Stack />
          </>
        );
      },
      SuspenseFallback: () => <Text>Loading old details</Text>,
    },
    index: function OldHome() {
      const screenRouter = useRouter();
      useEffect(() => {
        oldRouter = screenRouter;
      }, [screenRouter]);

      return <Text>Old Home</Text>;
    },
    details: function OldDetails() {
      return <Text>{use(oldDetails.promise)}</Text>;
    },
  });
  const newRoot = await renderRouter({
    _layout: {
      default: function Layout() {
        return (
          <>
            <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
            <Stack />
          </>
        );
      },
      SuspenseFallback: () => <Text>Loading new details</Text>,
    },
    index: function NewHome() {
      const screenRouter = useRouter();
      useEffect(() => {
        newRouter = screenRouter;
      }, [screenRouter]);

      return <Text>New Home</Text>;
    },
    details: function NewDetails() {
      return <Text>{use(newDetails.promise)}</Text>;
    },
  });

  expect(warn).toHaveBeenCalledWith(
    'Your app mounted a second time while the first instance was still running. This can happen during an Android Activity relaunch when a configuration change is not listed in `android:configChanges`. Expo Router keeps working, but the app state may reset.'
  );
  expect(oldRoot.getByText('Old Home')).toBeVisible();
  expect(newRoot.getByText('New Home')).toBeVisible();
  await act(() => oldRouter.setTransitionMode('always'));

  const openingNewDetails = reactAct(() => newRouter.push('/details'));
  try {
    expect(newRoot.getByText('Loading new details')).toBeVisible();
    expect(newRoot.getByTestId('pending')).toHaveTextContent('false');
    expect(oldRoot.getByText('Old Home')).toBeVisible();
  } finally {
    await act(() => newDetails.resolve('New details'));
    await openingNewDetails;
  }
  expect(newRoot.getByText('New details')).toBeVisible();

  const openingOldDetails = reactAct(() => oldRouter.push('/details'));
  try {
    expect(oldRoot.getByText('Old Home')).toBeVisible();
    expect(oldRoot.getByTestId('pending')).toHaveTextContent('true');
    expect(oldRoot.queryByText('Loading old details', { includeHiddenElements: true })).toBeNull();
    expect(newRoot.getByText('New details')).toBeVisible();
  } finally {
    await act(() => oldDetails.resolve('Old details'));
    await openingOldDetails;
  }

  expect(oldRoot.getByText('Old details')).toBeVisible();
  expect(oldRoot.getByTestId('pending')).toHaveTextContent('false');
  await act(() => oldRouter.back());
  expect(oldRoot.getByText('Old Home')).toBeVisible();
  expect(newRoot.getByText('New details')).toBeVisible();
});

it('applies a mode change made while another transition is pending', async () => {
  const first = Promise.withResolvers<string>();
  const second = Promise.withResolvers<string>();

  await renderRouter({
    _layout: function Layout() {
      return (
        <>
          <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
          <Suspense fallback={<Text>Loading banner</Text>}>
            <Banner />
          </Suspense>
          <Stack />
        </>
      );
    },
    index: function Home() {
      const screenRouter = useRouter();
      return (
        <Button
          title="Disable transitions"
          onPress={() => screenRouter.setTransitionMode('never')}
        />
      );
    },
    first: () => <Text>First</Text>,
    second: () => <Text>Second</Text>,
  });

  function Banner() {
    const path = usePathname();
    return (
      <Text>
        {path === '/' && 'Home banner'}
        {path === '/first' && <FirstBanner />}
        {path === '/second' && <SecondBanner />}
      </Text>
    );
  }

  function FirstBanner() {
    return use(first.promise);
  }

  function SecondBanner() {
    return use(second.promise);
  }

  await act(() => router.setTransitionMode('always'));

  try {
    await act(() => router.push('/first'));
    expect(screen.getByText('Home banner')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('true');

    await fireEvent.press(screen.getByRole('button', { name: /^disable transitions$/i }));
    expect(screen.getByText('Home banner')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('true');
    expect(screen.queryByText('Loading banner', { includeHiddenElements: true })).toBeNull();

    await act(() => first.resolve('First banner'));
    expect(screen.getByText('First')).toBeVisible();
    expect(screen.getByText('First banner')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('false');

    await act(() => router.push('/second', { inTransition: true }));
    expect(screen.getByText('Loading banner')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('false');
    expect(screen.queryByText('First')).toBeNull();

    await act(() => second.resolve('Second banner'));
    expect(screen.getByText('Second')).toBeVisible();
    expect(screen.getByText('Second banner')).toBeVisible();
    await act(() => router.back());
    expect(screen.getByText('First')).toBeVisible();
    expect(screen.getByText('First banner')).toBeVisible();
  } finally {
    await act(() => {
      first.resolve('First banner');
      second.resolve('Second banner');
    });
  }
});

it('exposes the same three modes and void return on both entry points', () => {
  expectTypeOf<NavigationTransitionMode>().toEqualTypeOf<'always' | 'never' | 'preload-only'>();
  expectTypeOf<typeof router.setTransitionMode>().toEqualTypeOf<
    (mode: 'always' | 'never' | 'preload-only') => void
  >();
  expectTypeOf<ReturnType<typeof useRouter>['setTransitionMode']>().toEqualTypeOf<
    (mode: 'always' | 'never' | 'preload-only') => void
  >();
});

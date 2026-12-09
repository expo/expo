import { act, cleanup, fireEvent, screen } from '@testing-library/react-native';
import { useEffect, useState, type PropsWithChildren } from 'react';
import { Button, Text } from 'react-native';

import {
  extendRouterActions,
  ExpoRoot,
  Navigator,
  router,
  RouterActionHandling,
  Slot,
  StackRouter,
  usePreventRemove,
  useRouter,
} from '../../exports';
import Stack from '../../layouts/Stack';
import Tabs from '../../layouts/Tabs';
import { StackActions } from '../../react-navigation/native';
import { getMockContext, renderRouter } from '../../testing-library';

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

// Runs first: the render warning is shown once per process.
it('reads and preserves stack history from screen event handlers without warning', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const { canGoBack } = useRouter();
      const [draft, setDraft] = useState('Empty home draft');
      const [answer, setAnswer] = useState('Unread');
      return (
        <>
          <Text>{draft}</Text>
          <Text>Home Back: {answer}</Text>
          <Button
            title="Save draft"
            accessibilityLabel="Save draft"
            onPress={() => setDraft('Saved home draft')}
          />
          <Button
            title="Read Home Back"
            accessibilityLabel="Read Home Back"
            onPress={() => setAnswer(String(canGoBack()))}
          />
        </>
      );
    },
    detail: function Detail() {
      const { canGoBack } = useRouter();
      const [answer, setAnswer] = useState('Unread');
      const [reads, setReads] = useState(0);
      return (
        <>
          <Text>Detail Back: {answer}</Text>
          <Text>Reads: {reads}</Text>
          <Button
            title="Read Detail Back"
            accessibilityLabel="Read Detail Back"
            onPress={() => {
              setAnswer(String(canGoBack()));
              setReads((count) => count + 1);
            }}
          />
        </>
      );
    },
  });

  await fireEvent.press(screen.getByLabelText('Save draft'));
  await fireEvent.press(screen.getByLabelText('Read Home Back'));
  expect(screen.getByText('Home Back: false')).toBeVisible();

  await act(() => router.push('/detail'));
  expect(screen.getByText('Saved home draft', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.getByText('Detail Back: Unread')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Read Detail Back'));
  expect(screen.getByText('Detail Back: true')).toBeVisible();
  expect(screen.getByText('Reads: 1')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Read Detail Back'));
  expect(screen.getByText('Detail Back: true')).toBeVisible();
  expect(screen.getByText('Reads: 2')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Saved home draft')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Read Home Back'));
  expect(screen.getByText('Home Back: false')).toBeVisible();
  expect(warn).not.toHaveBeenCalled();
});

it('binds the singleton after first render and clears Back capability on unmount', async () => {
  expect(() => router.canGoBack()).toThrow(
    new Error('The imperative router is unavailable before the first render has finished.')
  );

  const retainRouter = jest.fn<void, [ReturnType<typeof useRouter>]>();
  const root = await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    detail: function Detail() {
      const detailRouter = useRouter();
      return (
        <Button
          title="Retain router"
          accessibilityLabel="Retain router"
          onPress={() => retainRouter(detailRouter)}
        />
      );
    },
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);

  await act(() => router.push('/detail'));
  await fireEvent.press(screen.getByLabelText('Retain router'));
  const retained = retainRouter.mock.lastCall?.[0];

  expect(retained?.canGoBack()).toBe(true);
  expect(router.canGoBack()).toBe(true);

  await root.unmount();

  expect(retained?.canGoBack()).toBe(false);
  expect(() => router.canGoBack()).toThrow(
    new Error('The imperative router is unavailable before the first render has finished.')
  );
});

it('returns false while the root layout waits to mount its navigator', async () => {
  await renderRouter({
    _layout: function Layout() {
      const [ready, setReady] = useState(false);
      return (
        <>
          {!ready && (
            <>
              <Text>Loading</Text>
              <Button
                title="Mount navigator"
                accessibilityLabel="Mount navigator"
                onPress={() => setReady(true)}
              />
            </>
          )}
          {ready && <Stack />}
        </>
      );
    },
    index: () => <Text>Home</Text>,
    detail: () => <Text>Detail</Text>,
  });

  expect(screen.getByText('Loading')).toBeVisible();
  expect(screen).toHavePathname('/');
  expect(router.canGoBack()).toBe(false);

  await fireEvent.press(screen.getByLabelText('Mount navigator'));
  expect(screen.getByText('Home')).toBeVisible();

  await act(() => router.push('/detail'));
  expect(screen.getByText('Detail')).toBeVisible();
  expect(router.canGoBack()).toBe(true);
});

it('returns false when a detail URL is the only stack entry', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text>Home</Text>,
      detail: () => <Text>Detail</Text>,
    },
    { initialUrl: '/detail' }
  );

  expect(screen.getByText('Detail')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('reads older visits when the first tab is focused', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs backBehavior="history">
        <Tabs.Screen name="index" />
        <Tabs.Screen name="second" />
      </Tabs>
    ),
    index: function First() {
      const { canGoBack } = useRouter();
      const [answer, setAnswer] = useState('Unread');
      return (
        <>
          <Text>First tab</Text>
          <Text>First Back: {answer}</Text>
          <Button
            title="Read First Back"
            accessibilityLabel="Read First Back"
            onPress={() => setAnswer(String(canGoBack()))}
          />
        </>
      );
    },
    second: () => <Text>Second tab</Text>,
  });

  expect(screen.getByText('First tab')).toBeVisible();
  expect(router.canGoBack()).toBe(false);

  await act(() => router.navigate('/second'));
  expect(screen.getByText('Second tab')).toBeVisible();
  await act(() => router.navigate('/'));
  expect(screen.getByText('First tab')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Read First Back'));
  expect(screen.getByText('First Back: true')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Second tab')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('reads the replacement root after the old root unmounts', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  const oldRoot = await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Old Home</Text>,
  });
  const newRoot = await renderRouter(
    {
      _layout: {
        unstable_settings: { initialRouteName: 'index' },
        default: () => <Stack />,
      },
      index: () => <Text>New Home</Text>,
      detail: () => <Text>New Detail</Text>,
    },
    { initialUrl: '/detail' }
  );
  await oldRoot.unmount();

  expect(newRoot.getByText('New Detail')).toBeVisible();
  expect(router.canGoBack()).toBe(true);

  await act(() => router.back());
  expect(newRoot.getByText('New Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it.skip("reads the screen's owning root when two roots overlap", async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  const newContext = getMockContext({
    _layout: () => <Stack />,
    index: () => <Text>New Home</Text>,
  });

  await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text>Old Home</Text>,
      detail: function Detail() {
        const { canGoBack, back } = useRouter();
        const [answer, setAnswer] = useState('Unread');
        return (
          <>
            <Text testID="old-detail-answer">{`Old Detail Back: ${answer}`}</Text>
            <Button
              title="Read Old Back"
              accessibilityLabel="Read Old Back"
              onPress={() => setAnswer(String(canGoBack()))}
            />
            <Button title="Old Back" accessibilityLabel="Old Back" onPress={() => back()} />
          </>
        );
      },
    },
    {
      // Testing Library can fire events only in the most recently rendered container.
      wrapper: function OverlappingRoots({ children }: PropsWithChildren) {
        const [showNewRoot, setShowNewRoot] = useState(false);
        return (
          <>
            {children}
            <Button
              title="Mount new root"
              accessibilityLabel="Mount new root"
              onPress={() => setShowNewRoot(true)}
            />
            {showNewRoot && <ExpoRoot context={newContext} location="/" />}
          </>
        );
      },
    }
  );
  await act(() => router.push('/detail'));
  expect(screen.getByText('Old Detail Back: Unread')).toBeVisible();
  expect(router.canGoBack()).toBe(true);

  await fireEvent.press(screen.getByLabelText('Mount new root'));
  expect(screen.getByText('New Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);

  await fireEvent.press(screen.getByLabelText('Read Old Back'));
  expect(screen.getByTestId('old-detail-answer')).toBeVisible();
  expect(screen.getByTestId('old-detail-answer')).toHaveTextContent('Old Detail Back: true');
  expect(router.canGoBack()).toBe(false);

  await fireEvent.press(screen.getByLabelText('Old Back'));
  expect(screen.getByText('Old Home')).toBeVisible();
  expect(screen.getByText('New Home')).toBeVisible();
});

it('reads the focused child stack from a layout handler', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text>Home</Text>,
      'nested/_layout': function NestedLayout() {
        const { back, canGoBack } = useRouter();
        const [answer, setAnswer] = useState('Unread');
        return (
          <>
            <Text>Layout Back: {answer}</Text>
            <Button
              title="Read Layout Back"
              accessibilityLabel="Read Layout Back"
              onPress={() => setAnswer(String(canGoBack()))}
            />
            <Button title="Layout Back" accessibilityLabel="Layout Back" onPress={() => back()} />
            <Stack />
          </>
        );
      },
      'nested/index': () => <Text>Nested Home</Text>,
      'nested/detail': () => <Text>Nested Detail</Text>,
    },
    { initialUrl: '/nested' }
  );

  expect(screen.getByText('Nested Home')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Read Layout Back'));
  expect(screen.getByText('Layout Back: false')).toBeVisible();

  await act(() => router.push('/nested/detail'));
  expect(screen.getByText('Nested Detail')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Read Layout Back'));
  expect(screen.getByText('Layout Back: true')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Layout Back'));
  expect(screen.getByText('Nested Home')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Read Layout Back'));
  expect(screen.getByText('Layout Back: false')).toBeVisible();
});

// TODO: `canGoBack` and `canDismiss` read the current history in a mount effect.
it.skip("reads pushed history in the pushed screen's mount effect", async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    detail: function Detail() {
      const { canGoBack } = useRouter();
      const [readOnMount] = useState(() => canGoBack);
      const [answer, setAnswer] = useState('Unread');

      useEffect(() => {
        setAnswer(String(readOnMount()));
      }, [readOnMount]);

      return (
        <>
          <Text>Detail</Text>
          <Text testID="mount-answer">Mount Back: {answer}</Text>
        </>
      );
    },
  });

  await act(() => router.push('/detail'));

  expect(screen.getByText('Detail')).toBeVisible();
  expect(router.canGoBack()).toBe(true);
  expect(screen.getByTestId('mount-answer')).toHaveTextContent('Mount Back: true');
});

it('reports a Back action handled by a custom router on its only screen', async () => {
  const ConfirmRouter = extendRouterActions(
    StackRouter,
    (state, action, { baseRouter, routeNames, routeGetIdList }) => {
      switch (action.type) {
        case 'GO_BACK':
          switch (state.routes[state.index]?.name) {
            case 'confirm':
              return baseRouter.getStateForAction(state, StackActions.replace('edit'), {
                routeNames,
                routeGetIdList,
              });
          }
      }

      return RouterActionHandling.Delegate;
    }
  );

  await renderRouter(
    {
      _layout: () => (
        <Navigator router={ConfirmRouter}>
          <Slot />
        </Navigator>
      ),
      confirm: () => <Text>Confirm</Text>,
      edit: () => <Text>Edit</Text>,
    },
    { initialUrl: '/confirm' }
  );

  expect(screen.getByText('Confirm')).toBeVisible();
  expect(router.canGoBack()).toBe(true);

  await act(() => router.back());
  expect(screen.getByText('Edit')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('reports a Back target while the current screen prevents removal', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    edit: function Edit() {
      const { canGoBack } = useRouter();
      const [dirty, setDirty] = useState(true);
      const [prompt, setPrompt] = useState('');
      const [answer, setAnswer] = useState('Unread');
      usePreventRemove(dirty, () => setPrompt('Discard changes?'));

      return (
        <>
          <Text>Edit</Text>
          <Text>{prompt}</Text>
          <Text>Edit Back: {answer}</Text>
          <Button
            title="Read Edit Back"
            accessibilityLabel="Read Edit Back"
            onPress={() => setAnswer(String(canGoBack()))}
          />
          <Button title="Save" accessibilityLabel="Save" onPress={() => setDirty(false)} />
        </>
      );
    },
  });

  await act(() => router.push('/edit'));
  await fireEvent.press(screen.getByLabelText('Read Edit Back'));
  expect(screen.getByText('Edit Back: true')).toBeVisible();
  expect(screen.getByText('Edit')).toBeVisible();
  expect(screen.queryByText('Discard changes?')).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Discard changes?')).toBeVisible();
  expect(screen.getByText('Edit')).toBeVisible();
  expect(router.canGoBack()).toBe(true);

  await fireEvent.press(screen.getByLabelText('Save'));
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('counts two consecutive visits with the same URL', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      card: function Card() {
        const [draft, setDraft] = useState('Empty card draft');
        return (
          <>
            <Text>{draft}</Text>
            <Button
              title="Save card draft"
              accessibilityLabel="Save card draft"
              onPress={() => setDraft('Saved card draft')}
            />
          </>
        );
      },
    },
    { initialUrl: '/card' }
  );

  expect(screen.getByText('Empty card draft')).toBeVisible();
  expect(screen).toHavePathname('/card');
  expect(router.canGoBack()).toBe(false);

  await fireEvent.press(screen.getByLabelText('Save card draft'));
  await act(() => router.push('/card'));
  expect(screen.getByText('Empty card draft')).toBeVisible();
  expect(screen.getByText('Saved card draft', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen).toHavePathname('/card');
  expect(router.canGoBack()).toBe(true);

  await act(() => router.back());
  expect(screen.getByText('Saved card draft')).toBeVisible();
  expect(screen).toHavePathname('/card');
  expect(router.canGoBack()).toBe(false);
});

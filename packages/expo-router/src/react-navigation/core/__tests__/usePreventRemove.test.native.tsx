import { act, fireEvent, screen } from '@testing-library/react-native';
import { createContext, use, useEffect, useState } from 'react';
import { Button, Text, TextInput } from 'react-native';

import {
  router,
  useLocalSearchParams,
  useNavigation,
  usePreventRemove,
  useRouter,
} from '../../../exports';
import { Stack } from '../../../layouts/Stack';
import { renderRouter } from '../../../testing-library';
import { CommonActions, StackActions } from '../../routers';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('keeps the draft when the user cancels removal', async () => {
  const onBlocked = jest.fn();
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    edit: function Edit() {
      const router = useRouter();
      const [draft, setDraft] = useState('');
      const [dirty, setDirty] = useState(false);
      const [showPrompt, setShowPrompt] = useState(false);
      usePreventRemove(dirty, () => {
        onBlocked();
        setShowPrompt(true);
      });

      return (
        <>
          <TextInput
            accessibilityLabel="Draft"
            value={draft}
            onChangeText={(text) => {
              setDraft(text);
              setDirty(true);
            }}
          />
          <Button accessibilityLabel="Back" title="Back" onPress={() => router.back()} />
          <Button accessibilityLabel="Save" title="Save" onPress={() => setDirty(false)} />
          {showPrompt && (
            <>
              <Text>Discard your draft?</Text>
              <Button
                accessibilityLabel="Keep editing"
                title="Keep editing"
                onPress={() => setShowPrompt(false)}
              />
            </>
          )}
        </>
      );
    },
  });

  await act(() => router.push('/edit'));
  await fireEvent.changeText(screen.getByLabelText('Draft'), 'Remember the tickets');
  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));

  expect(screen.getByText('Discard your draft?')).toBeVisible();
  expect(screen.getByDisplayValue('Remember the tickets')).toBeVisible();
  expect(onBlocked).toHaveBeenCalledTimes(1);

  await fireEvent.press(screen.getByRole('button', { name: 'Keep editing' }));
  expect(screen.queryByText('Discard your draft?')).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('Discard your draft?')).toBeVisible();
  expect(screen.getByDisplayValue('Remember the tickets')).toBeVisible();
  expect(onBlocked).toHaveBeenCalledTimes(2);

  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('Home')).toBeVisible();
  expect(onBlocked).toHaveBeenCalledTimes(2);
});

it('uses flag changes on the open screen to block and then allow removal', async () => {
  const onBlocked = jest.fn();
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    edit: function Edit() {
      const [dirty, setDirty] = useState(false);
      usePreventRemove(dirty, onBlocked);
      return (
        <>
          <Text>Edit</Text>
          <Button
            accessibilityLabel="Make dirty"
            title="Make dirty"
            onPress={() => setDirty(true)}
          />
          <Button accessibilityLabel="Save" title="Save" onPress={() => setDirty(false)} />
        </>
      );
    },
  });

  await act(() => router.push('/edit'));
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(onBlocked).not.toHaveBeenCalled();

  await act(() => router.push('/edit'));
  expect(screen.getByText('Edit')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Make dirty' }));
  await act(() => router.back());

  expect(screen.getByText('Edit')).toBeVisible();
  expect(onBlocked).toHaveBeenCalledTimes(1);

  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(onBlocked).toHaveBeenCalledTimes(1);
});

it('uses the latest callback while protection stays active', async () => {
  const onBlocked = jest.fn();
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    edit: function Edit() {
      const [title, setTitle] = useState('Personal');
      const [prompt, setPrompt] = useState('');
      usePreventRemove(true, () => {
        onBlocked();
        setPrompt(`Discard ${title}?`);
      });

      return (
        <>
          <TextInput accessibilityLabel="Title" value={title} onChangeText={setTitle} />
          <Text>{prompt}</Text>
          <Button
            accessibilityLabel="Keep editing"
            title="Keep editing"
            onPress={() => setPrompt('')}
          />
        </>
      );
    },
  });

  await act(() => router.push('/edit'));
  await act(() => router.back());
  expect(screen.getByText('Discard Personal?')).toBeVisible();
  expect(onBlocked).toHaveBeenCalledTimes(1);

  await fireEvent.press(screen.getByRole('button', { name: 'Keep editing' }));
  await fireEvent.changeText(screen.getByLabelText('Title'), 'Work');
  await act(() => router.back());
  expect(screen.getByText('Discard Work?')).toBeVisible();
  expect(onBlocked).toHaveBeenCalledTimes(2);
});

it('repeats the blocked replacement with its destination and params after another attempt', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const onBlocked = jest.fn();
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    edit: function Edit() {
      const navigation = useNavigation();
      const [dirty, setDirty] = useState(true);
      const [firstRetry, setFirstRetry] = useState<() => void>();
      usePreventRemove(dirty, ({ data, repeat }) => {
        onBlocked(data.action);
        setFirstRetry((previousRetry) => previousRetry ?? repeat);
      });

      return (
        <>
          <Text>Edit</Text>
          <Button
            accessibilityLabel="View profile"
            title="View profile"
            onPress={() =>
              navigation.dispatch(StackActions.replace('profile', { tab: 'activity' }))
            }
          />
          {firstRetry && (
            <Button
              accessibilityLabel="Discard"
              title="Discard"
              onPress={() => {
                setDirty(false);
                firstRetry();
              }}
            />
          )}
        </>
      );
    },
    profile: function Profile() {
      const { tab } = useLocalSearchParams<{ tab: string }>();
      return <Text>{`Profile: ${tab}`}</Text>;
    },
  });

  await act(() => router.push('/edit'));
  await fireEvent.press(screen.getByRole('button', { name: 'View profile' }));

  expect(screen.getByText('Edit')).toBeVisible();
  expect(onBlocked).toHaveBeenCalledTimes(1);
  expect(onBlocked.mock.lastCall?.[0]).toStrictEqual({
    type: 'REPLACE',
    payload: { name: 'profile', params: { tab: 'activity' } },
    source: 'edit:0-1',
  });

  await act(() => router.back());
  expect(screen.getByText('Edit')).toBeVisible();
  expect(onBlocked).toHaveBeenCalledTimes(2);

  await fireEvent.press(screen.getByRole('button', { name: 'Discard' }));
  expect(screen.getByText('Profile: activity')).toBeVisible();
  expect(onBlocked).toHaveBeenCalledTimes(2);
  expect(warn).not.toHaveBeenCalled();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('releases protection before a synchronous replacement in the same press', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    profile: () => <Text>Profile</Text>,
    edit: function Edit() {
      const navigation = useNavigation();
      const [dirty, setDirty] = useState(true);
      const disablePrevention = usePreventRemove(dirty);
      return (
        <>
          <Text>Edit</Text>
          <Button
            accessibilityLabel="Save and stay"
            title="Save and stay"
            onPress={() => {
              setDirty(false);
              disablePrevention();
            }}
          />
          <Button
            accessibilityLabel="Make dirty"
            title="Make dirty"
            onPress={() => setDirty(true)}
          />
          <Button
            accessibilityLabel="Leave for profile"
            title="Leave for profile"
            onPress={() => {
              setDirty(false);
              disablePrevention();
              navigation.dispatchSync(StackActions.replace('profile'));
            }}
          />
        </>
      );
    },
  });

  await act(() => router.push('/edit'));
  await act(() => router.back());
  expect(screen.getByText('Edit')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Save and stay' }));
  expect(screen.getByText('Edit')).toBeVisible();
  expect(warn).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByRole('button', { name: 'Make dirty' }));
  await act(() => router.back());
  expect(screen.getByText('Edit')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Leave for profile' }));
  expect(screen.getByText('Profile')).toBeVisible();
  expect(warn).not.toHaveBeenCalled();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('uses the guide’s router.replace flow, which runs after the flag clears', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    profile: () => <Text>Profile</Text>,
    edit: function Edit() {
      const router = useRouter();
      const [dirty, setDirty] = useState(true);
      const disablePrevention = usePreventRemove(dirty);
      return (
        <>
          <Text>Edit</Text>
          <Button
            accessibilityLabel="Leave without saving"
            title="Leave without saving"
            onPress={() => {
              setDirty(false);
              disablePrevention();
              router.replace('/profile');
            }}
          />
        </>
      );
    },
  });

  await act(() => router.push('/edit'));
  await act(() => router.back());
  expect(screen.getByText('Edit')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Leave without saving' }));
  expect(screen.getByText('Profile')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('cleans up a guard when its owner unmounts while the route stays open', async () => {
  const onBlocked = jest.fn();
  function Guard() {
    usePreventRemove(true, onBlocked);
    return <Text>Guard active</Text>;
  }

  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    edit: function Edit() {
      const [showGuard, setShowGuard] = useState(true);
      return (
        <>
          <Text>Edit</Text>
          {showGuard && <Guard />}
          <Button
            accessibilityLabel="Hide guard"
            title="Hide guard"
            onPress={() => setShowGuard(false)}
          />
          <Button
            accessibilityLabel="Show guard"
            title="Show guard"
            onPress={() => setShowGuard(true)}
          />
        </>
      );
    },
  });

  await act(() => router.push('/edit'));
  await act(() => router.back());
  expect(screen.getByText('Edit')).toBeVisible();
  expect(onBlocked).toHaveBeenCalledTimes(1);

  await fireEvent.press(screen.getByRole('button', { name: 'Hide guard' }));
  expect(screen.queryByText('Guard active')).toBeNull();
  expect(screen.getByText('Edit')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Show guard' }));
  expect(screen.getByText('Guard active')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Edit')).toBeVisible();
  expect(onBlocked).toHaveBeenCalledTimes(2);

  await fireEvent.press(screen.getByRole('button', { name: 'Hide guard' }));
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(onBlocked).toHaveBeenCalledTimes(2);
});

it('warns when disabled with a true flag and rearms when the flag changes', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const onBlocked = jest.fn();
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    edit: function Edit() {
      const [dirty, setDirty] = useState(true);
      const [draft, setDraft] = useState('Initial draft');
      const disablePrevention = usePreventRemove(dirty, onBlocked);
      return (
        <>
          <Text>{draft}</Text>
          <Button accessibilityLabel="Disable" title="Disable" onPress={disablePrevention} />
          <Button accessibilityLabel="Save" title="Save" onPress={() => setDirty(false)} />
          <Button
            accessibilityLabel="Make dirty"
            title="Make dirty"
            onPress={() => setDirty(true)}
          />
          <Button
            accessibilityLabel="Rename draft"
            title="Rename draft"
            onPress={() => setDraft('Renamed draft')}
          />
        </>
      );
    },
  });

  await act(() => router.push('/edit'));
  await fireEvent.press(screen.getByRole('button', { name: 'Disable' }));
  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledWith(
    '`repeat` or `disablePrevention` from `usePreventRemove` was called, but `preventRemove` is ' +
      'still `true`. The screen is no longer protected, but the hook will not re-enable ' +
      'prevention until `preventRemove` changes. Set `preventRemove` to `false` in the same ' +
      'handler to keep the prop and the prevention state in sync.'
  );
  expect(screen.getByText('Initial draft')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Make dirty' }));
  await act(() => router.back());
  expect(screen.getByText('Initial draft')).toBeVisible();
  expect(onBlocked).toHaveBeenCalledTimes(1);

  await fireEvent.press(screen.getByRole('button', { name: 'Disable' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Rename draft' }));
  expect(screen.getByText('Renamed draft')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('warns when repeating with a true flag and releases that guard', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const onFirstBlocked = jest.fn();
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    edit: function Edit() {
      const [secondDirty, setSecondDirty] = useState(true);
      const [retry, setRetry] = useState<() => void>();
      usePreventRemove(true, ({ repeat }) => {
        onFirstBlocked();
        setRetry(() => repeat);
      });
      usePreventRemove(secondDirty);
      return (
        <>
          <Text>Edit</Text>
          {retry && <Button accessibilityLabel="Retry first" title="Retry first" onPress={retry} />}
          <Button
            accessibilityLabel="Save second draft"
            title="Save second draft"
            onPress={() => setSecondDirty(false)}
          />
        </>
      );
    },
  });

  await act(() => router.push('/edit'));
  await act(() => router.back());
  expect(screen.getByText('Edit')).toBeVisible();
  expect(onFirstBlocked).toHaveBeenCalledTimes(1);

  await fireEvent.press(screen.getByRole('button', { name: 'Retry first' }));
  expect(screen.getByText('Edit')).toBeVisible();
  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledWith(
    '`repeat` or `disablePrevention` from `usePreventRemove` was called, but `preventRemove` is ' +
      'still `true`. The screen is no longer protected, but the hook will not re-enable ' +
      'prevention until `preventRemove` changes. Set `preventRemove` to `false` in the same ' +
      'handler to keep the prop and the prevention state in sync.'
  );

  await fireEvent.press(screen.getByRole('button', { name: 'Save second draft' }));
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('keeps the second guard active when the first guard on the same screen releases', async () => {
  const onFirstBlocked = jest.fn();
  const onSecondBlocked = jest.fn();

  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    edit: function Edit() {
      const [firstDirty, setFirstDirty] = useState(true);
      const [secondDirty, setSecondDirty] = useState(true);
      const disableFirst = usePreventRemove(firstDirty, onFirstBlocked);
      usePreventRemove(secondDirty, onSecondBlocked);
      return (
        <>
          <Text>Edit</Text>
          <Button
            accessibilityLabel="Save first draft"
            title="Save first draft"
            onPress={() => {
              setFirstDirty(false);
              disableFirst();
            }}
          />
          <Button
            accessibilityLabel="Save second draft"
            title="Save second draft"
            onPress={() => setSecondDirty(false)}
          />
        </>
      );
    },
  });

  await act(() => router.push('/edit'));
  await act(() => router.back());
  expect(screen.getByText('Edit')).toBeVisible();
  expect(onFirstBlocked).toHaveBeenCalledTimes(1);
  expect(onSecondBlocked).toHaveBeenCalledTimes(1);

  await fireEvent.press(screen.getByRole('button', { name: 'Save first draft' }));
  await act(() => router.back());
  expect(screen.getByText('Edit')).toBeVisible();
  expect(onFirstBlocked).toHaveBeenCalledTimes(1);
  expect(onSecondBlocked).toHaveBeenCalledTimes(2);

  await fireEvent.press(screen.getByRole('button', { name: 'Save second draft' }));
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(onSecondBlocked).toHaveBeenCalledTimes(2);
});

it('vetoes removal of a layout containing a guarded grandchild', async () => {
  const onBlocked = jest.fn();
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    'section/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
    'section/form/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
    'section/form/index': function Form() {
      const [draft, setDraft] = useState('');
      const [dirty, setDirty] = useState(false);
      usePreventRemove(dirty, onBlocked);
      return (
        <>
          <TextInput
            accessibilityLabel="Form draft"
            value={draft}
            onChangeText={(text) => {
              setDraft(text);
              setDirty(true);
            }}
          />
          <Button accessibilityLabel="Save" title="Save" onPress={() => setDirty(false)} />
        </>
      );
    },
    review: () => <Text>Review</Text>,
  });

  await act(() => router.push('/section/form'));
  await fireEvent.changeText(screen.getByLabelText('Form draft'), 'Delivery instructions');
  await act(() => router.push('/review'));
  expect(screen.getByText('Review')).toBeVisible();

  await act(() => router.dismissTo('/'));
  expect(screen.getByText('Review')).toBeVisible();
  expect(
    screen.getByDisplayValue('Delivery instructions', { includeHiddenElements: true })
  ).not.toBeVisible();
  expect(onBlocked).toHaveBeenCalledTimes(1);

  await act(() => router.back());
  expect(screen.getByDisplayValue('Delivery instructions')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('preserves every visit until both covered editors release their guards', async () => {
  const DirtyDrafts = createContext({ first: true, second: true });
  const onFirstBlocked = jest.fn();
  const onSecondBlocked = jest.fn();
  await renderRouter({
    _layout: function Layout() {
      const [first, setFirst] = useState(true);
      const [second, setSecond] = useState(true);
      return (
        <DirtyDrafts value={{ first, second }}>
          <Button
            accessibilityLabel="Save first draft"
            title="Save first draft"
            onPress={() => setFirst(false)}
          />
          <Button
            accessibilityLabel="Save second draft"
            title="Save second draft"
            onPress={() => setSecond(false)}
          />
          <Stack screenOptions={{ headerShown: false }} />
        </DirtyDrafts>
      );
    },
    index: () => <Text>Home</Text>,
    first: function First() {
      const [draft, setDraft] = useState('');
      usePreventRemove(use(DirtyDrafts).first, onFirstBlocked);
      return <TextInput accessibilityLabel="First draft" value={draft} onChangeText={setDraft} />;
    },
    second: function Second() {
      const [draft, setDraft] = useState('');
      usePreventRemove(use(DirtyDrafts).second, onSecondBlocked);
      return <TextInput accessibilityLabel="Second draft" value={draft} onChangeText={setDraft} />;
    },
    review: () => <Text>Review</Text>,
  });

  await act(() => router.push('/first'));
  await fireEvent.changeText(screen.getByLabelText('First draft'), 'Chapter one');
  await act(() => router.push('/second'));
  await fireEvent.changeText(screen.getByLabelText('Second draft'), 'Chapter two');
  await act(() => router.push('/review'));

  await act(() => router.dismissTo('/'));
  expect(screen.getByText('Review')).toBeVisible();
  expect(
    screen.getByDisplayValue('Chapter one', { includeHiddenElements: true })
  ).not.toBeVisible();
  expect(
    screen.getByDisplayValue('Chapter two', { includeHiddenElements: true })
  ).not.toBeVisible();
  expect(onFirstBlocked).toHaveBeenCalledTimes(1);
  expect(onSecondBlocked).toHaveBeenCalledTimes(1);

  await fireEvent.press(screen.getByRole('button', { name: 'Save second draft' }));
  await act(() => router.dismissTo('/'));
  expect(screen.getByText('Review')).toBeVisible();
  expect(
    screen.getByDisplayValue('Chapter two', { includeHiddenElements: true })
  ).not.toBeVisible();
  expect(onFirstBlocked).toHaveBeenCalledTimes(2);
  expect(onSecondBlocked).toHaveBeenCalledTimes(1);

  await fireEvent.press(screen.getByRole('button', { name: 'Save first draft' }));
  await act(() => router.dismissTo('/'));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByLabelText('First draft', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByLabelText('Second draft', { includeHiddenElements: true })).toBeNull();
});

it('vetoes a targeted reset that would remove a guarded child', async () => {
  const onBlocked = jest.fn();
  let resetToHome!: () => void;

  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: function Home() {
      const navigation = useNavigation();
      useEffect(() => {
        resetToHome = () => {
          const state = navigation.getState()!;
          navigation.dispatch({
            ...CommonActions.reset({ ...state, index: 0, routes: [state.routes[0]!] }),
            target: state.key,
          });
        };
      }, [navigation]);
      return <Text>Home</Text>;
    },
    'section/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
    'section/index': function Edit() {
      const [dirty, setDirty] = useState(true);
      usePreventRemove(dirty, onBlocked);
      return (
        <>
          <Text>Edit</Text>
          <Button accessibilityLabel="Save" title="Save" onPress={() => setDirty(false)} />
        </>
      );
    },
  });

  await act(() => router.push('/section'));
  expect(screen.getByText('Edit')).toBeVisible();
  await act(resetToHome);
  expect(screen.getByText('Edit')).toBeVisible();
  expect(onBlocked).toHaveBeenCalledTimes(1);

  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await act(resetToHome);
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('Edit', { includeHiddenElements: true })).toBeNull();
  expect(onBlocked).toHaveBeenCalledTimes(1);
});

it('ignores a preloaded guard by default and arms it when the screen opens', async () => {
  const onBlocked = jest.fn();
  const onEditMount = jest.fn();
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    'section/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
    'section/index': () => <Text>Section</Text>,
    'section/edit': function Edit() {
      const [dirty, setDirty] = useState(true);
      usePreventRemove(dirty, onBlocked);
      useEffect(() => {
        onEditMount();
      }, []);
      return (
        <>
          <Text>Edit</Text>
          <Button accessibilityLabel="Save" title="Save" onPress={() => setDirty(false)} />
        </>
      );
    },
  });

  await act(() => router.push('/section'));
  await act(() => router.prefetch('/section/edit'));
  expect(screen.getByText('Section')).toBeVisible();
  expect(screen.getByText('Edit', { includeHiddenElements: true })).not.toBeVisible();
  expect(onEditMount).toHaveBeenCalledTimes(1);

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('Edit', { includeHiddenElements: true })).toBeNull();
  expect(onBlocked).not.toHaveBeenCalled();

  await act(() => router.push('/section'));
  await act(() => router.prefetch('/section/edit'));
  expect(screen.getByText('Edit', { includeHiddenElements: true })).not.toBeVisible();
  expect(onEditMount).toHaveBeenCalledTimes(2);
  await act(() => router.push('/section/edit'));
  expect(screen.getByText('Edit')).toBeVisible();
  expect(onEditMount).toHaveBeenCalledTimes(2);

  await act(() => router.back());
  expect(screen.getByText('Edit')).toBeVisible();
  expect(onBlocked).toHaveBeenCalledTimes(1);

  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await act(() => router.back());
  expect(screen.getByText('Section')).toBeVisible();
  expect(onBlocked).toHaveBeenCalledTimes(1);
});

it.skip('protects an opted-in preloaded screen when a targeted reset would remove it', async () => {
  const ProtectPreload = createContext(false);
  const onBlocked = jest.fn();
  const onEditMount = jest.fn();
  await renderRouter({
    _layout: function Layout() {
      const [protectPreload, setProtectPreload] = useState(false);
      return (
        <ProtectPreload value={protectPreload}>
          <Button
            accessibilityLabel="Protect next preload"
            title="Protect next preload"
            onPress={() => setProtectPreload(true)}
          />
          <Stack screenOptions={{ headerShown: false }} />
        </ProtectPreload>
      );
    },
    index: function Home() {
      const navigation = useNavigation();
      return (
        <>
          <Text>Home</Text>
          <Button
            accessibilityLabel="Reset to Home"
            title="Reset to Home"
            onPress={() => {
              const state = navigation.getState()!;
              navigation.dispatch({
                ...CommonActions.reset({ ...state, index: 0, routes: [state.routes[0]!] }),
                target: state.key,
              });
            }}
          />
        </>
      );
    },
    edit: function Edit() {
      usePreventRemove(use(ProtectPreload), onBlocked, { preventInPreloadedRoutes: true });
      useEffect(() => {
        onEditMount();
      }, []);
      return <Text>Edit</Text>;
    },
  });

  await act(() => router.prefetch('/edit'));
  expect(screen.getByText('Edit', { includeHiddenElements: true })).not.toBeVisible();
  expect(onEditMount).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByRole('button', { name: 'Reset to Home' }));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('Edit', { includeHiddenElements: true })).toBeNull();
  expect(onBlocked).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByRole('button', { name: 'Protect next preload' }));
  await act(() => router.prefetch('/edit'));
  expect(screen.getByText('Edit', { includeHiddenElements: true })).not.toBeVisible();
  expect(onEditMount).toHaveBeenCalledTimes(2);

  await fireEvent.press(screen.getByRole('button', { name: 'Reset to Home' }));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Edit', { includeHiddenElements: true })).not.toBeVisible();
  expect(onBlocked).toHaveBeenCalledTimes(1);

  await act(() => router.push('/edit'));
  expect(screen.getByText('Edit')).toBeVisible();
  expect(onEditMount).toHaveBeenCalledTimes(2);
});

it('an opted-in preloaded child blocks removal of its parent', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    'section/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
    'section/index': () => <Text>Section</Text>,
    'section/edit': function Edit() {
      const [dirty, setDirty] = useState(true);
      usePreventRemove(dirty, undefined, { preventInPreloadedRoutes: true });
      return (
        <>
          <Text>Edit</Text>
          <Button accessibilityLabel="Save" title="Save" onPress={() => setDirty(false)} />
        </>
      );
    },
  });

  await act(() => router.push('/section'));
  await act(() => router.prefetch('/section/edit'));
  expect(screen.getByText('Edit', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Section')).toBeVisible();
  expect(screen.getByText('Edit', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.push('/section/edit'));
  expect(screen.getByText('Edit')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await act(() => router.back());
  expect(screen.getByText('Section')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it.skip('notifies an opted-in preloaded child when it blocks removal of its parent', async () => {
  const onBlocked = jest.fn();
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    'section/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
    'section/index': () => <Text>Section</Text>,
    'section/edit': function Edit() {
      usePreventRemove(true, onBlocked, { preventInPreloadedRoutes: true });
      return <Text>Edit</Text>;
    },
  });

  await act(() => router.push('/section'));
  await act(() => router.prefetch('/section/edit'));

  await act(() => router.back());
  expect(onBlocked).toHaveBeenCalledTimes(1);
});

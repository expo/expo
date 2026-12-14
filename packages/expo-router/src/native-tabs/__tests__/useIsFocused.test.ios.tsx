import { act, screen } from '@testing-library/react-native';
import { Text, type ViewProps } from 'react-native';

import { router, useIsFocused } from '../../exports';
import { renderRouter } from '../../testing-library';
import { NativeTabs } from '../NativeTabs';

jest.mock('react-native-screens', () => {
  const { View }: typeof import('react-native') = jest.requireActual('react-native');
  const actualModule: typeof import('react-native-screens') =
    jest.requireActual('react-native-screens');

  return {
    ...actualModule,
    Tabs: {
      ...actualModule.Tabs,
      Host: ({ children }: ViewProps) => <View>{children}</View>,
      // Keep every tab mounted while marking inactive screens as hidden to queries.
      Screen: ({ children, pointerEvents }: ViewProps) => (
        <View accessibilityElementsHidden={pointerEvents === 'none'}>{children}</View>
      ),
    },
  };
});

afterEach(() => {
  jest.useRealTimers();
});

it('renders deferred native tab content only while the tab is focused', async () => {
  await renderRouter({
    _layout: () => (
      <NativeTabs>
        <NativeTabs.Trigger name="index" />
        <NativeTabs.Trigger name="search" />
      </NativeTabs>
    ),
    index: () => <Text>Home</Text>,
    search: function Search() {
      const focused = useIsFocused();

      return (
        <>
          {!focused && <Text>Loading search</Text>}
          {focused && <Text>Search results</Text>}
        </>
      );
    },
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Loading search', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.queryByText('Search results', { includeHiddenElements: true })).toBeNull();

  await act(() => router.push('/search'));

  expect(screen.getByText('Search results')).toBeVisible();
  expect(screen.queryByText('Loading search', { includeHiddenElements: true })).toBeNull();

  await act(() => router.push('/'));

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Loading search', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.queryByText('Search results', { includeHiddenElements: true })).toBeNull();
});

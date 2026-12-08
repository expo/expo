import { act, screen, within } from '@testing-library/react-native';
import { Text } from 'react-native';

import { useLocalSearchParams } from '../../hooks';
import { router } from '../../imperative-api';
import { renderRouter } from '../../testing-library';
import { ListDetail } from '../index';

// The native view reports its destination when it is ready, and after each navigation.
let mockReportsOnMount = true;
let mockReportDestination: (destination: { pane: 'list' | 'detail' }) => void = () => {};
const mockNavigateTo = jest.fn(async () => mockReportDestination({ pane: 'detail' }));
const mockNavigateBack = jest.fn(async () => {
  mockReportDestination({ pane: 'list' });
  return true;
});

beforeEach(() => {
  mockReportsOnMount = true;
});

jest.mock('../../optional-libraries/expo-ui', () => ({
  requireExpoUI: jest.fn(() => ({
    expoUI: jest.requireMock('@expo/ui/jetpack-compose'),
    modifiers: {},
  })),
}));

jest.mock('@expo/ui/jetpack-compose', () => {
  const { useEffect, useImperativeHandle }: typeof import('react') = jest.requireActual('react');
  const { View }: typeof import('react-native') = jest.requireActual('react-native');
  const ListDetailPaneScaffold = Object.assign(
    jest.fn(({ ref, children, initialDestinationHistory, onCurrentDestinationChange }) => {
      mockReportDestination = onCurrentDestinationChange;
      useEffect(() => {
        if (mockReportsOnMount) {
          onCurrentDestinationChange(initialDestinationHistory?.at(-1) ?? { pane: 'list' });
        }
      }, []);
      useImperativeHandle(
        ref,
        () => ({
          navigateTo: mockNavigateTo,
          navigateBack: mockNavigateBack,
        }),
        []
      );
      return <View>{children}</View>;
    }),
    {
      ListPane: ({ children }: { children: React.ReactNode }) => (
        <View testID="list-pane">{children}</View>
      ),
      DetailPane: ({ children }: { children: React.ReactNode }) => (
        <View testID="detail-pane">{children}</View>
      ),
    }
  );
  return {
    Host: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
    RNHostView: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
    ListDetailPaneScaffold,
  };
});

const { ListDetailPaneScaffold } = jest.requireMock(
  '@expo/ui/jetpack-compose'
) as typeof import('@expo/ui/jetpack-compose');

function Detail() {
  return <Text testID="detail">{useLocalSearchParams().id}</Text>;
}

it('renders the list and a deep-linked detail in their panes, with both in the first history', async () => {
  await renderRouter(
    {
      _layout: () => <ListDetail />,
      index: () => <Text testID="list">List</Text>,
      '[id]': Detail,
    },
    { initialUrl: '/42' }
  );

  expect(within(screen.getByTestId('list-pane')).getByTestId('list')).toBeVisible();
  expect(within(screen.getByTestId('detail-pane')).getByTestId('detail')).toHaveTextContent('42');
  // The first render of the scaffold receives the first history.
  expect(jest.mocked(ListDetailPaneScaffold).mock.calls[0]![0].initialDestinationHistory).toEqual([
    { pane: 'list' },
    { pane: 'detail' },
  ]);
  // The first history already shows the detail, and the native view cannot take calls during mount.
  expect(mockNavigateTo).not.toHaveBeenCalled();
});

it('starts with only the list in the first history and an empty detail pane', async () => {
  await renderRouter({
    _layout: () => <ListDetail />,
    index: () => <Text testID="list">List</Text>,
    '[id]': Detail,
  });

  expect(within(screen.getByTestId('list-pane')).getByTestId('list')).toBeVisible();
  expect(screen.queryByTestId('detail')).toBeNull();
  // The first render of the scaffold receives the first history.
  expect(
    jest.mocked(ListDetailPaneScaffold).mock.calls[0]![0].initialDestinationHistory
  ).toBeUndefined();
  expect(mockNavigateBack).not.toHaveBeenCalled();
});

it('moves the panes to the detail when a detail is selected, and back to the list on Back', async () => {
  await renderRouter({
    _layout: () => <ListDetail />,
    index: () => <Text testID="list">List</Text>,
    '[id]': Detail,
  });

  await act(() => router.push('/1'));

  expect(mockNavigateTo).toHaveBeenCalledTimes(1);
  expect(mockNavigateTo).toHaveBeenCalledWith('detail');
  expect(mockNavigateBack).not.toHaveBeenCalled();

  await act(() => router.push('/2'));

  // Another detail changes only the content of the detail pane.
  expect(mockNavigateTo).toHaveBeenCalledTimes(1);
  expect(within(screen.getByTestId('detail-pane')).getByTestId('detail')).toHaveTextContent('2');

  await act(() => router.back());

  expect(mockNavigateBack).toHaveBeenCalledTimes(1);
  expect(mockNavigateBack).toHaveBeenCalledWith('popUntilCurrentDestinationChange');
  expect(screen.queryByTestId('detail')).toBeNull();
});

it('waits until the native view is ready before it moves the panes', async () => {
  mockReportsOnMount = false;
  await renderRouter({
    _layout: () => <ListDetail />,
    index: () => <Text testID="list">List</Text>,
    '[id]': Detail,
  });

  await act(() => router.push('/1'));

  expect(within(screen.getByTestId('detail-pane')).getByTestId('detail')).toHaveTextContent('1');
  expect(mockNavigateTo).not.toHaveBeenCalled();

  await act(() => mockReportDestination({ pane: 'list' }));

  expect(mockNavigateTo).toHaveBeenCalledTimes(1);
  expect(mockNavigateTo).toHaveBeenCalledWith('detail');
});

it('keeps the list visible next to a detail when Activity is enabled', async () => {
  await renderRouter({
    _layout: () => <ListDetail activityEnabled />,
    index: () => <Text testID="list">List</Text>,
    '[id]': Detail,
  });

  await act(() => router.push('/1'));

  expect(within(screen.getByTestId('list-pane')).getByTestId('list')).toBeVisible();
});

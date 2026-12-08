import { act, screen, within } from '@testing-library/react-native';
import { Text } from 'react-native';

import { useLocalSearchParams } from '../../hooks';
import { router } from '../../imperative-api';
import { renderRouter } from '../../testing-library';
import { SupportingPane } from '../index';

// The native view reports its destination when it is ready, and after each navigation.
let mockReportDestination: (destination: { pane: 'main' | 'supporting' }) => void = () => {};
const mockNavigateTo = jest.fn(async () => mockReportDestination({ pane: 'supporting' }));
const mockNavigateBack = jest.fn(async () => {
  mockReportDestination({ pane: 'main' });
  return true;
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
  const SupportingPaneScaffold = Object.assign(
    jest.fn(({ ref, children, initialDestinationHistory, onCurrentDestinationChange }) => {
      mockReportDestination = onCurrentDestinationChange;
      useEffect(() => {
        onCurrentDestinationChange(initialDestinationHistory?.at(-1) ?? { pane: 'main' });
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
      MainPane: ({ children }: { children: React.ReactNode }) => (
        <View testID="main-pane">{children}</View>
      ),
      SupportingPane: ({ children }: { children: React.ReactNode }) => (
        <View testID="supporting-pane">{children}</View>
      ),
    }
  );
  return {
    Host: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
    RNHostView: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
    SupportingPaneScaffold,
  };
});

const { SupportingPaneScaffold } = jest.requireMock<typeof import('@expo/ui/jetpack-compose')>(
  '@expo/ui/jetpack-compose'
);

function Supporting() {
  return <Text testID="supporting">{useLocalSearchParams().id}</Text>;
}

it('renders the main route and a deep-linked supporting route in their panes, with both in the first history', async () => {
  await renderRouter(
    {
      _layout: () => <SupportingPane />,
      index: () => <Text testID="main">Main</Text>,
      '[id]': Supporting,
    },
    { initialUrl: '/42' }
  );

  expect(within(screen.getByTestId('main-pane')).getByTestId('main')).toBeVisible();
  expect(within(screen.getByTestId('supporting-pane')).getByTestId('supporting')).toHaveTextContent(
    '42'
  );
  // The first render of the scaffold receives the first history.
  expect(jest.mocked(SupportingPaneScaffold).mock.calls[0]![0].initialDestinationHistory).toEqual([
    { pane: 'main' },
    { pane: 'supporting' },
  ]);
  expect(mockNavigateTo).not.toHaveBeenCalled();
});

it('starts with only the main route in the first history and an empty supporting pane', async () => {
  await renderRouter({
    _layout: () => <SupportingPane />,
    index: () => <Text testID="main">Main</Text>,
    '[id]': Supporting,
  });

  expect(within(screen.getByTestId('main-pane')).getByTestId('main')).toBeVisible();
  expect(screen.queryByTestId('supporting')).toBeNull();
  // The first render of the scaffold receives the first history.
  expect(
    jest.mocked(SupportingPaneScaffold).mock.calls[0]![0].initialDestinationHistory
  ).toBeUndefined();
  expect(mockNavigateBack).not.toHaveBeenCalled();
});

it('asks the scaffold to show one pane on a narrow window, so the main route shows alone', async () => {
  await renderRouter({
    _layout: () => <SupportingPane />,
    index: () => <Text testID="main">Main</Text>,
    '[id]': Supporting,
  });

  expect(jest.mocked(SupportingPaneScaffold).mock.calls[0]![0].supportingPaneAdaptStrategy).toBe(
    'hide'
  );
});

it('moves the native destination to the supporting pane when a supporting route opens, and back to the main pane on Back', async () => {
  await renderRouter({
    _layout: () => <SupportingPane />,
    index: () => <Text testID="main">Main</Text>,
    '[id]': Supporting,
  });

  await act(() => router.push('/1'));

  expect(mockNavigateTo).toHaveBeenCalledTimes(1);
  expect(mockNavigateTo).toHaveBeenCalledWith('supporting');
  expect(mockNavigateBack).not.toHaveBeenCalled();

  await act(() => router.push('/2'));

  // Another supporting route changes only the content of the supporting pane.
  expect(mockNavigateTo).toHaveBeenCalledTimes(1);
  expect(within(screen.getByTestId('supporting-pane')).getByTestId('supporting')).toHaveTextContent(
    '2'
  );

  await act(() => router.back());

  expect(mockNavigateBack).toHaveBeenCalledTimes(1);
  expect(mockNavigateBack).toHaveBeenCalledWith('popUntilCurrentDestinationChange');
  expect(screen.queryByTestId('supporting')).toBeNull();
});

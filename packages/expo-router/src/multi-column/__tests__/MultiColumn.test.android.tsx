import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createRef, useEffect } from 'react';
import { BackHandler, Text } from 'react-native';

import { MultiColumn } from '../MultiColumn';
import type { MultiColumnRef } from '../types';

const mockDrawer = { open: jest.fn(), close: jest.fn() };
const mockListDetail = { navigateTo: jest.fn(), navigateBack: jest.fn() };

jest.mock('../../optional-libraries/expo-ui', () => ({
  requireExpoUI: () => ({
    expoUI: jest.requireMock('@expo/ui/jetpack-compose'),
    modifiers: {},
  }),
}));

jest.mock('@expo/ui/jetpack-compose', () => {
  const { useImperativeHandle }: typeof import('react') = jest.requireActual('react');
  const { View }: typeof import('react-native') = jest.requireActual('react-native');
  const ModalNavigationDrawer = ({ ref, ...props }: any) => {
    useImperativeHandle(ref, () => mockDrawer);
    return <View testID="ModalNavigationDrawer" {...props} />;
  };
  ModalNavigationDrawer.DrawerContent = (props: any) => <View testID="DrawerContent" {...props} />;
  ModalNavigationDrawer.Content = (props: any) => <View testID="Content" {...props} />;
  const ListDetailPaneScaffold = ({ ref, ...props }: any) => {
    useImperativeHandle(ref, () => mockListDetail);
    return <View testID="ListDetailPaneScaffold" {...props} />;
  };
  ListDetailPaneScaffold.ListPane = (props: any) => <View testID="ListPane" {...props} />;
  ListDetailPaneScaffold.DetailPane = (props: any) => <View testID="DetailPane" {...props} />;
  return {
    Host: (props: any) => <View testID="Host" {...props} />,
    ModalDrawerSheet: (props: any) => <View testID="ModalDrawerSheet" {...props} />,
    RNHostView: (props: any) => <View testID="RNHostView" {...props} />,
    ModalNavigationDrawer,
    ListDetailPaneScaffold,
  };
});

describe('MultiColumn on Android', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders secondary content directly when it is the only column', async () => {
    await render(<MultiColumn secondary={<Text>Secondary</Text>} />);

    expect(screen.getByText('Secondary')).toBeVisible();
    expect(screen.queryByTestId('Host')).toBeNull();
  });

  it('renders the primary column in a modal drawer sheet', async () => {
    await render(<MultiColumn primary={<Text>Primary</Text>} secondary={<Text>Secondary</Text>} />);

    expect(screen.getByTestId('ModalDrawerSheet')).toHaveTextContent('Primary');
    expect(screen.getByTestId('Content')).toHaveTextContent('Secondary');
  });

  it('renders the supplementary column as the list pane and the secondary column as the detail pane', async () => {
    await render(
      <MultiColumn
        primary={<Text>Primary</Text>}
        supplementary={<Text>Supplementary</Text>}
        secondary={<Text>Secondary</Text>}
      />
    );

    expect(screen.getByTestId('ListPane')).toHaveTextContent('Supplementary');
    expect(screen.getByTestId('DetailPane')).toHaveTextContent('Secondary');
  });

  it('keeps the column content mounted when the drawer opens and closes', async () => {
    const onMount = jest.fn();
    function Secondary() {
      useEffect(onMount, []);
      return <Text>Secondary</Text>;
    }
    await render(
      <MultiColumn
        primary={<Text>Primary</Text>}
        supplementary={<Text>Supplementary</Text>}
        secondary={<Secondary />}
      />
    );

    await fireEvent(screen.getByTestId('ModalNavigationDrawer'), 'currentValueChange', 'open');
    await fireEvent(screen.getByTestId('ModalNavigationDrawer'), 'currentValueChange', 'closed');

    expect(onMount).toHaveBeenCalledTimes(1);
  });

  it('opens and closes the drawer when the primary column is shown and hidden', async () => {
    const ref = createRef<MultiColumnRef>();
    await render(
      <MultiColumn ref={ref} primary={<Text>Primary</Text>} secondary={<Text>Secondary</Text>} />
    );

    ref.current!.show('primary');
    expect(mockDrawer.open).toHaveBeenCalledTimes(1);

    ref.current!.hide('primary');
    expect(mockDrawer.close).toHaveBeenCalledTimes(1);
  });

  it('does not open the drawer when no primary column is configured', async () => {
    const ref = createRef<MultiColumnRef>();
    await render(<MultiColumn ref={ref} secondary={<Text>Secondary</Text>} />);

    ref.current!.show('primary');

    expect(mockDrawer.open).not.toHaveBeenCalled();
  });

  it('closes the drawer and navigates to the detail pane when the secondary column is shown', async () => {
    const ref = createRef<MultiColumnRef>();
    await render(
      <MultiColumn
        ref={ref}
        primary={<Text>Primary</Text>}
        supplementary={<Text>Supplementary</Text>}
        secondary={<Text>Secondary</Text>}
      />
    );
    await fireEvent(screen.getByTestId('ListDetailPaneScaffold'), 'currentDestinationChange', {
      pane: 'list',
    });

    ref.current!.show('secondary');

    expect(mockDrawer.close).toHaveBeenCalledTimes(1);
    expect(mockListDetail.navigateTo).toHaveBeenCalledWith('detail');
  });

  it('navigates to the list pane when the secondary column is hidden', async () => {
    const ref = createRef<MultiColumnRef>();
    await render(
      <MultiColumn
        ref={ref}
        primary={<Text>Primary</Text>}
        supplementary={<Text>Supplementary</Text>}
        secondary={<Text>Secondary</Text>}
      />
    );
    await fireEvent(screen.getByTestId('ListDetailPaneScaffold'), 'currentDestinationChange', {
      pane: 'detail',
    });

    ref.current!.hide('secondary');

    expect(mockListDetail.navigateTo).toHaveBeenCalledWith('list');
  });

  it('does not navigate when the shown column is already the current pane', async () => {
    const ref = createRef<MultiColumnRef>();
    await render(
      <MultiColumn
        ref={ref}
        primary={<Text>Primary</Text>}
        supplementary={<Text>Supplementary</Text>}
        secondary={<Text>Secondary</Text>}
      />
    );
    await fireEvent(screen.getByTestId('ListDetailPaneScaffold'), 'currentDestinationChange', {
      pane: 'list',
    });

    ref.current!.show('supplementary');

    expect(mockListDetail.navigateTo).not.toHaveBeenCalled();
  });

  it('reports the primary column as foreground while the drawer is open', async () => {
    const onForegroundColumnChange = jest.fn();
    await render(
      <MultiColumn
        primary={<Text>Primary</Text>}
        supplementary={<Text>Supplementary</Text>}
        secondary={<Text>Secondary</Text>}
        onForegroundColumnChange={onForegroundColumnChange}
      />
    );

    await fireEvent(screen.getByTestId('ModalNavigationDrawer'), 'currentValueChange', 'open');
    expect(onForegroundColumnChange).toHaveBeenCalledWith('primary');

    await fireEvent(screen.getByTestId('ModalNavigationDrawer'), 'currentValueChange', 'closed');
    expect(onForegroundColumnChange).toHaveBeenLastCalledWith('supplementary');
    expect(onForegroundColumnChange.mock.calls).toEqual([
      ['supplementary'],
      ['primary'],
      ['supplementary'],
    ]);
  });

  it('reports the column of the current pane as foreground', async () => {
    const onForegroundColumnChange = jest.fn();
    await render(
      <MultiColumn
        primary={<Text>Primary</Text>}
        supplementary={<Text>Supplementary</Text>}
        secondary={<Text>Secondary</Text>}
        onForegroundColumnChange={onForegroundColumnChange}
      />
    );

    await fireEvent(screen.getByTestId('ListDetailPaneScaffold'), 'currentDestinationChange', {
      pane: 'detail',
    });

    expect(onForegroundColumnChange.mock.calls).toEqual([['supplementary'], ['secondary']]);
  });

  it('does not report a pane change while the drawer is open', async () => {
    const onForegroundColumnChange = jest.fn();
    await render(
      <MultiColumn
        primary={<Text>Primary</Text>}
        supplementary={<Text>Supplementary</Text>}
        secondary={<Text>Secondary</Text>}
        onForegroundColumnChange={onForegroundColumnChange}
      />
    );
    await fireEvent(screen.getByTestId('ModalNavigationDrawer'), 'currentValueChange', 'open');

    await fireEvent(screen.getByTestId('ListDetailPaneScaffold'), 'currentDestinationChange', {
      pane: 'detail',
    });

    expect(onForegroundColumnChange.mock.calls).toEqual([['supplementary'], ['primary']]);
  });

  it('reports the detail pane when drawer close and pane change arrive together', async () => {
    const onForegroundColumnChange = jest.fn();
    await render(
      <MultiColumn
        primary={<Text>Primary</Text>}
        supplementary={<Text>Supplementary</Text>}
        secondary={<Text>Secondary</Text>}
        onForegroundColumnChange={onForegroundColumnChange}
      />
    );
    const drawer = screen.getByTestId('ModalNavigationDrawer');
    const scaffold = screen.getByTestId('ListDetailPaneScaffold');
    await fireEvent(drawer, 'currentValueChange', 'open');

    await act(() => {
      drawer.props.onCurrentValueChange('closed');
      scaffold.props.onCurrentDestinationChange({ pane: 'detail' });
    });

    expect(onForegroundColumnChange.mock.calls).toEqual([
      ['supplementary'],
      ['primary'],
      ['secondary'],
    ]);
  });

  it('honors a pane request while the previous request is still in flight', async () => {
    const ref = createRef<MultiColumnRef>();
    await render(
      <MultiColumn
        ref={ref}
        primary={<Text>Primary</Text>}
        supplementary={<Text>Supplementary</Text>}
        secondary={<Text>Secondary</Text>}
      />
    );

    ref.current!.show('secondary');
    ref.current!.show('supplementary');

    expect(mockListDetail.navigateTo.mock.calls).toEqual([['detail'], ['list']]);
  });

  it('consumes React Native Back while the drawer is open and removes the listener on close', async () => {
    const remove = jest.fn();
    const addEventListener = jest
      .spyOn(BackHandler, 'addEventListener')
      .mockReturnValue({ remove });
    await render(<MultiColumn primary={<Text>Primary</Text>} secondary={<Text>Secondary</Text>} />);
    const drawer = screen.getByTestId('ModalNavigationDrawer');
    expect(addEventListener).not.toHaveBeenCalled();

    await fireEvent(drawer, 'currentValueChange', 'open');
    expect(addEventListener).toHaveBeenCalledWith('hardwareBackPress', expect.any(Function));
    expect(addEventListener.mock.calls[0]![1]({ type: 'hardwareBackPress', timeStamp: 0 })).toBe(
      true
    );
    expect(mockDrawer.close).toHaveBeenCalledTimes(1);

    await fireEvent(drawer, 'currentValueChange', 'closed');
    expect(remove).toHaveBeenCalledTimes(1);
  });
});

import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createRef, useEffect, type Ref } from 'react';
import { Text } from 'react-native';

import { MultiColumn } from '../MultiColumn';
import type { MultiColumnRef } from '../types';

const mockHostCommands = { show: jest.fn(), hide: jest.fn() };
let mockIsScreens5 = true;

jest.mock('../../optional-libraries/react-native-screens', () => {
  const { useImperativeHandle } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    get isScreens5() {
      return mockIsScreens5;
    },
    StackV5: { Host: View },
    Split: {
      Host: jest.fn(({ ref, ...props }: { ref?: Ref<unknown> }) => {
        useImperativeHandle(ref, () => mockHostCommands, []);
        return <View testID="Split.Host" {...props} />;
      }),
      Column: jest.fn((props: object) => <View testID="Split.Column" {...props} />),
    },
  };
});

let mountCount = 0;
function Content({ testID }: { testID: string }) {
  useEffect(() => {
    mountCount += 1;
  }, []);
  return <Text testID={testID}>{testID}</Text>;
}

beforeEach(() => {
  mockIsScreens5 = true;
  mountCount = 0;
});

afterEach(() => {
  jest.clearAllMocks();
  jest.restoreAllMocks();
});

it('renders only the secondary content without a Split.Host', async () => {
  await render(<MultiColumn secondary={<Content testID="secondary" />} />);

  expect(screen.queryByTestId('Split.Host')).toBeNull();
  expect(screen.getByTestId('secondary')).toBeVisible();
});

it('renders the primary and the secondary content as direct children of two columns', async () => {
  const primary = <Content testID="primary" />;
  const secondary = <Content testID="secondary" />;
  await render(<MultiColumn primary={primary} secondary={secondary} />);

  const columns = screen.getAllByTestId('Split.Column');
  expect(columns).toHaveLength(2);
  expect(columns[0]!.props.children).toBe(primary);
  expect(columns[1]!.props.children).toBe(secondary);
});

it('renders the primary, the supplementary and the secondary content as direct children of three columns', async () => {
  const primary = <Content testID="primary" />;
  const supplementary = <Content testID="supplementary" />;
  const secondary = <Content testID="secondary" />;
  await render(
    <MultiColumn primary={primary} supplementary={supplementary} secondary={secondary} />
  );

  const columns = screen.getAllByTestId('Split.Column');
  expect(columns).toHaveLength(3);
  expect(columns[0]!.props.children).toBe(primary);
  expect(columns[1]!.props.children).toBe(supplementary);
  expect(columns[2]!.props.children).toBe(secondary);
});

it('throws when the supplementary column has no primary column', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});

  await expect(
    render(<MultiColumn supplementary={<Content testID="supplementary" />} secondary={null} />)
  ).rejects.toThrow(
    'MultiColumn received a supplementary column without a primary column. The supplementary column is shown between the primary and the secondary column. Pass the primary prop, or move the content to primary.'
  );
});

it('throws when react-native-screens 5 is not installed', async () => {
  mockIsScreens5 = false;
  jest.spyOn(console, 'error').mockImplementation(() => {});

  await expect(
    render(
      <MultiColumn primary={<Text>Primary</Text>} secondary={<Content testID="secondary" />} />
    )
  ).rejects.toThrow(
    'MultiColumn requires react-native-screens 5 on iOS. The installed version does not have the Split component. Install react-native-screens 5.0.0-beta.2 or newer.'
  );
});

it('reports the column that the collapsed layout shows', async () => {
  const onForegroundColumnChange = jest.fn();
  await render(
    <MultiColumn
      primary={<Content testID="primary" />}
      secondary={<Content testID="secondary" />}
      onForegroundColumnChange={onForegroundColumnChange}
    />
  );
  const [primary, secondary] = screen.getAllByTestId('Split.Column');

  await fireEvent(screen.getByTestId('Split.Host'), 'collapse');
  await fireEvent(secondary!, 'willAppear');
  await fireEvent(secondary!, 'didAppear');

  expect(onForegroundColumnChange).toHaveBeenCalledTimes(1);
  expect(onForegroundColumnChange).toHaveBeenLastCalledWith('secondary');

  await fireEvent(secondary!, 'willDisappear');
  await fireEvent(primary!, 'willAppear');
  await fireEvent(primary!, 'didAppear');

  // The secondary column has not finished its transition yet.
  expect(onForegroundColumnChange).toHaveBeenCalledTimes(1);

  await fireEvent(secondary!, 'didDisappear');

  expect(onForegroundColumnChange).toHaveBeenCalledTimes(2);
  expect(onForegroundColumnChange).toHaveBeenLastCalledWith('primary');
});

it('does not report a column while the layout is expanded', async () => {
  const onForegroundColumnChange = jest.fn();
  await render(
    <MultiColumn
      primary={<Content testID="primary" />}
      secondary={<Content testID="secondary" />}
      onForegroundColumnChange={onForegroundColumnChange}
    />
  );
  const [primary] = screen.getAllByTestId('Split.Column');

  await fireEvent(primary!, 'willAppear');
  await fireEvent(primary!, 'didAppear');

  expect(onForegroundColumnChange).not.toHaveBeenCalled();
});

it('reports the last column to appear when UIKit keeps the sidebar on the collapsed stack', async () => {
  const onForegroundColumnChange = jest.fn();
  const ref = createRef<MultiColumnRef>();
  await render(
    <MultiColumn
      ref={ref}
      primary={<Text>Primary</Text>}
      secondary={<Text>Secondary</Text>}
      onForegroundColumnChange={onForegroundColumnChange}
    />
  );
  const [primary, secondary] = screen.getAllByTestId('Split.Column');

  await fireEvent(secondary!, 'willAppear');
  await fireEvent(primary!, 'willAppear');
  await fireEvent(screen.getByTestId('Split.Host'), 'collapse');
  await fireEvent(secondary!, 'didAppear');
  await fireEvent(primary!, 'didAppear');
  await fireEvent(secondary!, 'didDisappear');

  await act(() => ref.current!.hide('primary'));
  expect(mockHostCommands.show).toHaveBeenCalledWith('secondary');

  await fireEvent(secondary!, 'didAppear');
  expect(onForegroundColumnChange.mock.calls).toEqual([['secondary'], ['primary'], ['secondary']]);
});

it('does not report a column when a full-screen modal hides the collapsed layout', async () => {
  const onForegroundColumnChange = jest.fn();
  await render(
    <MultiColumn
      primary={<Content testID="primary" />}
      secondary={<Content testID="secondary" />}
      onForegroundColumnChange={onForegroundColumnChange}
    />
  );
  const [, secondary] = screen.getAllByTestId('Split.Column');
  await fireEvent(screen.getByTestId('Split.Host'), 'collapse');
  await fireEvent(secondary!, 'didAppear');

  await fireEvent(secondary!, 'willDisappear');
  await fireEvent(secondary!, 'didDisappear');
  await fireEvent(secondary!, 'willAppear');
  await fireEvent(secondary!, 'didAppear');

  expect(onForegroundColumnChange).toHaveBeenCalledTimes(1);
  expect(onForegroundColumnChange).toHaveBeenLastCalledWith('secondary');
});

it('reports the collapsed column again after the layout expands and collapses', async () => {
  const onForegroundColumnChange = jest.fn();
  await render(
    <MultiColumn
      primary={<Content testID="primary" />}
      secondary={<Content testID="secondary" />}
      onForegroundColumnChange={onForegroundColumnChange}
    />
  );
  const host = screen.getByTestId('Split.Host');
  const [primary, secondary] = screen.getAllByTestId('Split.Column');
  await fireEvent(host, 'collapse');
  await fireEvent(secondary!, 'didAppear');

  await fireEvent(host, 'displayModeWillChange', {
    nativeEvent: { currentDisplayMode: 'secondaryOnly', nextDisplayMode: 'oneBesideSecondary' },
  });
  await fireEvent(primary!, 'didAppear');
  await fireEvent(host, 'expand');
  await fireEvent(primary!, 'didDisappear');
  await fireEvent(host, 'collapse');

  expect(onForegroundColumnChange).toHaveBeenCalledTimes(2);
  expect(onForegroundColumnChange).toHaveBeenLastCalledWith('secondary');
});

it('shows and hides a column with the native commands', async () => {
  const ref = createRef<MultiColumnRef>();
  await render(
    <MultiColumn
      ref={ref}
      primary={<Content testID="primary" />}
      secondary={<Content testID="secondary" />}
    />
  );

  await act(() => ref.current!.show('primary'));

  expect(mockHostCommands.show).toHaveBeenCalledWith('primary');

  await act(() => ref.current!.hide('primary'));

  expect(mockHostCommands.hide).toHaveBeenCalledWith('primary');
});

it('shows the same column again after the first command', async () => {
  const ref = createRef<MultiColumnRef>();
  await render(
    <MultiColumn
      ref={ref}
      primary={<Content testID="primary" />}
      secondary={<Content testID="secondary" />}
    />
  );

  await act(() => ref.current!.show('primary'));
  await act(() => ref.current!.show('primary'));

  expect(mockHostCommands.show).toHaveBeenCalledTimes(2);
});

it('runs a command after the column transition finishes', async () => {
  const ref = createRef<MultiColumnRef>();
  await render(
    <MultiColumn
      ref={ref}
      primary={<Content testID="primary" />}
      secondary={<Content testID="secondary" />}
    />
  );
  const [, secondary] = screen.getAllByTestId('Split.Column');
  await fireEvent(secondary!, 'willAppear');

  await act(() => ref.current!.show('primary'));

  expect(mockHostCommands.show).not.toHaveBeenCalled();

  await fireEvent(secondary!, 'didAppear');

  expect(mockHostCommands.show).toHaveBeenCalledWith('primary');
});

it('warns when the secondary column is hidden', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const ref = createRef<MultiColumnRef>();
  await render(
    <MultiColumn
      ref={ref}
      primary={<Content testID="primary" />}
      secondary={<Content testID="secondary" />}
    />
  );

  await act(() => ref.current!.hide('secondary'));

  expect(mockHostCommands.hide).not.toHaveBeenCalled();
  expect(warn).toHaveBeenCalledWith(
    'MultiColumn cannot hide the "secondary" column, because iOS always shows the main content. Show another column instead.'
  );
});

it('warns when a two-column layout shows the supplementary column', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const ref = createRef<MultiColumnRef>();
  await render(
    <MultiColumn
      ref={ref}
      primary={<Content testID="primary" />}
      secondary={<Content testID="secondary" />}
    />
  );

  await act(() => ref.current!.show('supplementary'));

  expect(mockHostCommands.show).not.toHaveBeenCalled();
  expect(warn).toHaveBeenCalledWith(
    'MultiColumn cannot change the "supplementary" column, because it has only these columns: "primary", "secondary". Use one of these columns, or pass the supplementary prop.'
  );
});

it('warns when a single-column layout shows the primary column', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const ref = createRef<MultiColumnRef>();
  await render(<MultiColumn ref={ref} secondary={<Content testID="secondary" />} />);

  await act(() => ref.current!.show('primary'));

  expect(warn).toHaveBeenCalledWith(
    'MultiColumn cannot change the "primary" column, because it has only these columns: "secondary". Use one of these columns, or pass the primary prop.'
  );
});

it('keeps the column content mounted when the layout collapses, expands, and shows a column', async () => {
  const ref = createRef<MultiColumnRef>();
  const onForegroundColumnChange = jest.fn();
  await render(
    <MultiColumn
      ref={ref}
      primary={<Content testID="primary" />}
      supplementary={<Content testID="supplementary" />}
      secondary={<Content testID="secondary" />}
      onForegroundColumnChange={onForegroundColumnChange}
    />
  );
  const host = screen.getByTestId('Split.Host');
  const [primary, , secondary] = screen.getAllByTestId('Split.Column');

  await fireEvent(host, 'collapse');
  await fireEvent(secondary!, 'didAppear');
  await act(() => ref.current!.show('primary'));
  await fireEvent(primary!, 'didAppear');
  await fireEvent(secondary!, 'didDisappear');
  await fireEvent(host, 'expand');

  expect(onForegroundColumnChange).toHaveBeenLastCalledWith('primary');
  expect(mountCount).toBe(3);
});

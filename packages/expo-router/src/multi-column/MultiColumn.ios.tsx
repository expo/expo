import {
  isValidElement,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useReducer,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';

import { ExperimentalStack } from '../layouts/experimental-stack';
import { DirectStackHostContext } from '../layouts/experimental-stack/DirectStackHostContext';
import { isScreens5, Split, StackV5 } from '../optional-libraries/react-native-screens';
import { hasColumnContent, validateColumns } from './types';
import type { MultiColumnName, MultiColumnProps, MultiColumnRef } from './types';

// The commands of `Split.Host` in react-native-screens 5. The installed types can be version 4, which has no `hide`.
type SplitHostCommands = {
  show(column: MultiColumnName): void;
  hide(column: Exclude<MultiColumnName, 'secondary'>): void;
};

type Command = { type: 'show' | 'hide'; column: MultiColumnName };

type ColumnState = {
  isCollapsed: boolean;
  isFinishingCollapse: boolean;
  visible: readonly MultiColumnName[];
  // Columns that started to appear or disappear and did not finish.
  transitioning: readonly MultiColumnName[];
  // The column that the compact layout shows. It is `undefined` while the layout is expanded.
  foreground: MultiColumnName | undefined;
  // UIKit ignores a command during a column transition, so the last command waits until the transition finishes.
  command: Command | undefined;
};

type ColumnAction =
  | { type: 'collapse' | 'expand' | 'command-done' }
  | { type: 'command'; command: Command }
  | { type: 'transition-start' | 'appear' | 'disappear'; column: MultiColumnName };

const TWO_COLUMNS: readonly MultiColumnName[] = ['primary', 'secondary'];
const THREE_COLUMNS: readonly MultiColumnName[] = ['primary', 'supplementary', 'secondary'];

const INITIAL_STATE: ColumnState = {
  isCollapsed: false,
  isFinishingCollapse: false,
  visible: [],
  transitioning: [],
  foreground: undefined,
  command: undefined,
};

export function MultiColumn({
  primary,
  supplementary,
  secondary,
  onForegroundColumnChange,
  ref,
}: MultiColumnProps) {
  const hasPrimary = hasColumnContent(primary);
  const hasSupplementary = hasColumnContent(supplementary);
  validateColumns(hasPrimary, hasSupplementary);

  if (!hasPrimary) {
    return (
      <SingleColumn ref={ref} onForegroundColumnChange={onForegroundColumnChange}>
        {secondary}
      </SingleColumn>
    );
  }
  if (!isScreens5) {
    throw new Error(
      'MultiColumn requires react-native-screens 5 on iOS. The installed version does not have the Split component. Install react-native-screens 5.0.0-beta.2 or newer.'
    );
  }
  const columnNames = hasSupplementary ? THREE_COLUMNS : TWO_COLUMNS;
  // Native cannot change the number of columns, so a new number of columns mounts a new host.
  return (
    <MultiColumnHost
      key={columnNames.length}
      columnNames={columnNames}
      columns={{ primary, supplementary, secondary }}
      onForegroundColumnChange={onForegroundColumnChange}
      ref={ref}
    />
  );
}

function SingleColumn({
  children,
  onForegroundColumnChange,
  ref,
}: Pick<MultiColumnProps, 'onForegroundColumnChange' | 'ref'> & { children: ReactNode }) {
  const reportForeground = useEffectEvent(() => onForegroundColumnChange?.('secondary'));
  useEffect(() => {
    reportForeground();
  }, []);
  useImperativeHandle(
    ref,
    (): MultiColumnRef => ({
      show: (column) => {
        if (column !== 'secondary') {
          warnMissingColumn(column, ['secondary']);
        }
      },
      hide: (column) => {
        if (column === 'secondary') {
          warnHideSecondary();
        } else {
          warnMissingColumn(column, ['secondary']);
        }
      },
    }),
    []
  );
  return children;
}

interface MultiColumnHostProps extends Pick<MultiColumnProps, 'onForegroundColumnChange' | 'ref'> {
  columnNames: readonly MultiColumnName[];
  columns: Record<MultiColumnName, ReactNode>;
}

function MultiColumnHost({
  columnNames,
  columns,
  onForegroundColumnChange,
  ref,
}: MultiColumnHostProps) {
  const [host, setHost] = useState<SplitHostCommands | null>(null);
  const [state, dispatch] = useReducer(reduceColumns, INITIAL_STATE);

  useImperativeHandle(
    ref,
    (): MultiColumnRef => ({
      show: (column) => {
        if (columnNames.includes(column)) {
          dispatch({ type: 'command', command: { type: 'show', column } });
        } else {
          warnMissingColumn(column, columnNames);
        }
      },
      hide: (column) => {
        if (column === 'secondary') {
          warnHideSecondary();
        } else if (columnNames.includes(column)) {
          dispatch({ type: 'command', command: { type: 'hide', column } });
        } else {
          warnMissingColumn(column, columnNames);
        }
      },
    }),
    [columnNames]
  );

  const { command, foreground, isCollapsed } = state;
  const isTransitioning = state.transitioning.length > 0;
  useLayoutEffect(() => {
    if (!command || !host || isTransitioning) {
      return;
    }
    if (command.type === 'show') {
      host.show(command.column);
    } else if (isCollapsed && foreground === command.column) {
      // UIKit keeps the sidebar on the collapsed navigation stack when `hide` is called.
      host.show('secondary');
    } else if (command.column !== 'secondary') {
      host.hide(command.column);
    }
    dispatch({ type: 'command-done' });
  }, [command, foreground, host, isCollapsed, isTransitioning]);

  const reportForeground = useEffectEvent((column: MultiColumnName) => {
    onForegroundColumnChange?.(column);
  });
  useEffect(() => {
    if (state.foreground) {
      reportForeground(state.foreground);
    }
  }, [state.foreground]);

  // Split.Column integrates a `Stack.Host` only when the host is its direct child, so the content has no wrapper.
  return (
    <DirectStackHostContext value>
      <Split.Host
        // `isScreens5` guarantees that the host has the version 5 commands. The setter keeps the ref stable.
        ref={setHost as ComponentProps<typeof Split.Host>['ref']}
        topColumnForCollapsing="secondary"
        onCollapse={() => dispatch({ type: 'collapse' })}
        onDisplayModeWillChange={({ nativeEvent: { nextDisplayMode } }) => {
          if (nextDisplayMode !== 'automatic' && nextDisplayMode !== 'secondaryOnly') {
            dispatch({ type: 'expand' });
          }
        }}
        onExpand={() => dispatch({ type: 'expand' })}>
        {columnNames.map((column) => {
          const content = columns[column];
          const isDirectStack =
            isValidElement(content) &&
            (content.type === ExperimentalStack || content.type === StackV5.Host);
          return (
            <Split.Column
              key={column}
              // Nested v5 stacks must keep their own controller. This prop is available in screens 5.
              {...{ disableStackIntegration: !isDirectStack }}
              onWillAppear={() => dispatch({ type: 'transition-start', column })}
              onWillDisappear={() => dispatch({ type: 'transition-start', column })}
              onDidAppear={() => dispatch({ type: 'appear', column })}
              onDidDisappear={() => dispatch({ type: 'disappear', column })}>
              {content}
            </Split.Column>
          );
        })}
      </Split.Host>
    </DirectStackHostContext>
  );
}

function reduceColumns(state: ColumnState, action: ColumnAction): ColumnState {
  switch (action.type) {
    case 'collapse':
      // The host chooses secondary. Appearance events already in progress can finish out of order.
      return {
        ...state,
        isCollapsed: true,
        isFinishingCollapse: state.transitioning.length > 0,
        foreground: 'secondary',
      };
    case 'expand':
      return { ...state, isCollapsed: false, isFinishingCollapse: false, foreground: undefined };
    case 'command':
      return { ...state, command: action.command };
    case 'command-done':
      return { ...state, command: undefined };
    case 'transition-start':
      return {
        ...state,
        transitioning: [...without(state.transitioning, action.column), action.column],
      };
    case 'appear':
      return settle({
        ...state,
        visible: [...without(state.visible, action.column), action.column],
        transitioning: without(state.transitioning, action.column),
      });
    case 'disappear':
      return settle({
        ...state,
        visible: without(state.visible, action.column),
        transitioning: without(state.transitioning, action.column),
      });
  }
}

function settle(state: ColumnState): ColumnState {
  if (!state.isCollapsed || state.transitioning.length > 0) {
    return state;
  }
  if (state.isFinishingCollapse) {
    return { ...state, isFinishingCollapse: false };
  }
  // UIKit can keep a sidebar in the collapsed navigation stack without sending a disappearance event.
  const foreground = state.visible.at(-1);
  return foreground ? { ...state, foreground } : state;
}

function without(columns: readonly MultiColumnName[], column: MultiColumnName) {
  return columns.filter((name) => name !== column);
}

function warnMissingColumn(column: MultiColumnName, columnNames: readonly MultiColumnName[]) {
  if (process.env.NODE_ENV !== 'production') {
    console.warn(
      `MultiColumn cannot change the "${column}" column, because it has only these columns: ${columnNames.map((name) => `"${name}"`).join(', ')}. Use one of these columns, or pass the ${column} prop.`
    );
  }
}

function warnHideSecondary() {
  if (process.env.NODE_ENV !== 'production') {
    console.warn(
      'MultiColumn cannot hide the "secondary" column, because iOS always shows the main content. Show another column instead.'
    );
  }
}

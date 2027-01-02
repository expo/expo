'use client';
import * as React from 'react';
import { StyleSheet, View, type ColorValue } from 'react-native';
import type { NavigatorDescriptor } from 'standard-navigation';

import { StackV5 as ScreensStackV5 } from '../../optional-libraries/react-native-screens';
import { useTheme } from '../../react-navigation/native';
import { useDismissedRouteError } from '../../react-navigation/native-stack/utils/useDismissedRouteError';
import { DirectStackHostContext } from './DirectStackHostContext';
import type {
  ExperimentalStackNavigationOptions,
  ExperimentalStackViewEmit,
  ExperimentalStackViewState,
} from './types';

const SUPPORTED_OPTION_KEYS = new Set<keyof ExperimentalStackNavigationOptions>([
  'title',
  'headerShown',
  'headerTransparent',
  'headerBackVisible',
]);

// `screenOptionsFactory` in `useScreens.tsx` adds `hidden: true` to guarded and internal
// routes for every navigator, but only Tabs use it. Remove this when that TODO is resolved.
const IGNORED_INTERNAL_OPTION_KEYS = new Set(['hidden']);

type Props = {
  state: ExperimentalStackViewState;
  emit: ExperimentalStackViewEmit;
  isPreloaded: (key: string) => boolean;
  isRemovalPrevented: (key: string) => boolean;
  pop: (count: number, sourceRouteKey: string) => void;
  descriptors: Record<string, NavigatorDescriptor<ExperimentalStackNavigationOptions>>;
};

export function ExperimentalStackView({
  state,
  emit,
  pop,
  descriptors,
  isPreloaded,
  isRemovalPrevented,
}: Props) {
  const { colors } = useTheme();
  const { setNextDismissedKey } = useDismissedRouteError(state, isPreloaded);
  const isDirectHost = React.use(DirectStackHostContext);

  const host = (
    // Stacks nested in the screens are not direct children of the parent native view.
    <DirectStackHostContext value={false}>
      <ScreensStackV5.Host>
        {state.routes.map((route) => {
          const descriptor = descriptors[route.key]!;
          const routeIsPreloaded = isPreloaded(route.key);
          const routeIsRemovalPrevented = isRemovalPrevented(route.key);
          const options = descriptor.options;

          return (
            <ScreenView
              key={route.key}
              routeKey={route.key}
              routeName={route.name}
              descriptor={descriptor}
              options={options}
              backgroundColor={colors.background}
              isPreloaded={routeIsPreloaded}
              preventNativeDismiss={routeIsRemovalPrevented}
              onWillAppear={() => {
                emit({
                  type: 'transitionStart',
                  data: { closing: false },
                  target: route.key,
                });
              }}
              onWillDisappear={() => {
                emit({
                  type: 'transitionStart',
                  data: { closing: true },
                  target: route.key,
                });
              }}
              onDidAppear={() => {
                emit({
                  type: 'transitionEnd',
                  data: { closing: false },
                  target: route.key,
                });
              }}
              onDidDisappear={() => {
                emit({
                  type: 'transitionEnd',
                  data: { closing: true },
                  target: route.key,
                });
              }}
              onNativeDismiss={() => {
                // Native dismissal (e.g. swipe-to-dismiss). JS state still has the route —
                // catch up by dispatching pop and arming useDismissedRouteError so a stale
                // `usePreventRemove` surfaces an actionable console.error.
                pop(1, route.key);
                setNextDismissedKey(route.key);
              }}
              onNativeDismissPrevented={() => {
                if (routeIsRemovalPrevented) {
                  // A real pop runs child-first prevention checks and notifies the nested route
                  // that owns the guard; emitting directly here would only reach this route.
                  pop(1, route.key);
                } else {
                  console.warn(
                    `ExperimentalStack received \`onNativeDismissPrevented\` for route '${route.name}' without an active removal guard. The dismiss action was ignored because prevention context and native state are out of sync.`
                  );
                }
                emit({
                  type: 'gestureCancel',
                  data: undefined,
                  target: route.key,
                });
              }}
            />
          );
        })}
      </ScreensStackV5.Host>
    </DirectStackHostContext>
  );

  // A native parent such as `Split.Column` integrates the host only when it is its direct child.
  // The wrapper gives the theme background when no screen covers the host, for example during root swaps.
  if (isDirectHost) {
    return host;
  }
  return <View style={[styles.container, { backgroundColor: colors.background }]}>{host}</View>;
}

type ScreenViewProps = {
  routeKey: string;
  routeName: string;
  descriptor: NavigatorDescriptor<ExperimentalStackNavigationOptions>;
  options: ExperimentalStackNavigationOptions;
  backgroundColor: ColorValue;
  isPreloaded: boolean;
  preventNativeDismiss: boolean;
  onWillAppear: () => void;
  onWillDisappear: () => void;
  onDidAppear: () => void;
  onDidDisappear: () => void;
  onNativeDismiss: (screenKey: string) => void;
  onNativeDismissPrevented: () => void;
};

function ScreenView({
  routeKey,
  routeName,
  descriptor,
  options,
  backgroundColor,
  isPreloaded,
  preventNativeDismiss,
  ...lifecycle
}: ScreenViewProps) {
  useUnsupportedOptionsWarning(options, routeName);

  const headerConfigProps = {
    title: options.title,
    hidden: options.headerShown === undefined ? undefined : !options.headerShown,
    transparent: options.headerTransparent,
    backButtonHidden:
      options.headerBackVisible === undefined ? undefined : !options.headerBackVisible,
  };

  return (
    <ScreensStackV5.Screen
      activityMode={isPreloaded ? 'detached' : 'attached'}
      screenKey={routeKey}
      preventNativeDismiss={preventNativeDismiss}
      {...lifecycle}>
      <View style={[styles.scene, { backgroundColor }]}>{descriptor.render()}</View>
      <ScreensStackV5.HeaderConfig {...headerConfigProps} />
    </ScreensStackV5.Screen>
  );
}

// Composition components like <Stack.Screen.Title> and <Stack.Header> emit benign
// extras such as `headerTitleStyle: {}`, `headerLargeTitle: undefined`, or
// `headerStyle: { backgroundColor: undefined }` even when the user supplied no
// value. Treat any plain object whose enumerable values are all themselves no-op
// as no-op too, so the unsupported-option warning fires only on values that would
// actually have an effect under <Stack />.
function isNoOpOptionValue(value: unknown): boolean {
  if (value === undefined) return true;
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  for (const key in record) {
    if (!isNoOpOptionValue(record[key])) return false;
  }
  return true;
}

function useUnsupportedOptionsWarning(
  options: ExperimentalStackNavigationOptions,
  routeName: string
) {
  const warnedRef = React.useRef(false);
  React.useEffect(() => {
    if (!__DEV__ || warnedRef.current) return;
    const optionsRecord = options as Record<string, unknown>;
    const unsupported = Object.keys(options).filter(
      (key) =>
        !SUPPORTED_OPTION_KEYS.has(key as keyof ExperimentalStackNavigationOptions) &&
        !IGNORED_INTERNAL_OPTION_KEYS.has(key) &&
        !isNoOpOptionValue(optionsRecord[key])
    );
    if (unsupported.length === 0) return;
    warnedRef.current = true;
    console.warn(
      `ExperimentalStack: ignoring unsupported screenOption${unsupported.length > 1 ? 's' : ''} ${unsupported
        .map((key) => `'${key}'`)
        .join(', ')} on route '${routeName}'. ` +
        `The new react-native-screens experimental Stack only supports 'title', 'headerShown', 'headerTransparent', and 'headerBackVisible'. ` +
        `Custom headers, presentation, animation, sheets, and status bar options are not yet available — keep using <Stack /> for those screens.`
    );
  }, [options, routeName]);
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scene: {
    flex: 1,
  },
});

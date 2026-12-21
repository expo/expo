'use client';
import * as React from 'react';
import { StyleSheet, View, type ColorValue } from 'react-native';
import type { NavigatorDescriptor } from 'standard-navigation';

import { useRouteNode } from '../../Route';
import { StackV5 as ScreensStackV5 } from '../../optional-libraries/react-native-screens';
import { useTheme } from '../../react-navigation/native';
import { useDismissedRouteError } from '../../react-navigation/native-stack/utils/useDismissedRouteError';
import { useBlockedReplacements } from '../blockedRoutes';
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

type ScreenEntry = {
  routeKey: string;
  routeName: string;
  options: ExperimentalStackNavigationOptions;
  backgroundColor: ColorValue;
  isPreloaded: boolean;
  preventNativeDismiss: boolean;
  renderedElement: React.ReactNode;
  isDismissing: boolean;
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
  const routeNode = useRouteNode();
  const blockedReplacements = useBlockedReplacements(routeNode?.contextKey);

  const [dismissingScreens, setDismissingScreens] = React.useState<ScreenEntry[]>([]);
  const prevAttachedRef = React.useRef<ScreenEntry[]>([]);
  const nativelyDismissedKeysRef = React.useRef(new Set<string>());
  const completedDismissKeysRef = React.useRef(new Set<string>());

  const activeRouteKeys = new Set(state.routes.map((route) => route.key));
  const dismissingKeys = new Set(dismissingScreens.map((entry) => entry.routeKey));
  const isRouteBlocked = (routeName: string) => !!blockedReplacements?.has(routeName);
  const hasSurvivingAttachedRoute = prevAttachedRef.current.some(
    (entry) => activeRouteKeys.has(entry.routeKey) && !isRouteBlocked(entry.routeName)
  );

  // Retain trailing attached routes popped from JS (not natively dismissed, not blocked by
  // `<Protected>`, and not a full root replacement) with `activityMode="detached"` until
  // StackV5 finishes the exit transition and fires `onDismiss`.
  const newlyDismissing: ScreenEntry[] = [];
  if (hasSurvivingAttachedRoute) {
    for (let i = prevAttachedRef.current.length - 1; i >= 0; i--) {
      const prevEntry = prevAttachedRef.current[i]!;
      if (activeRouteKeys.has(prevEntry.routeKey)) {
        break;
      }
      if (
        !isRouteBlocked(prevEntry.routeName) &&
        !nativelyDismissedKeysRef.current.has(prevEntry.routeKey) &&
        !dismissingKeys.has(prevEntry.routeKey) &&
        !completedDismissKeysRef.current.has(prevEntry.routeKey)
      ) {
        newlyDismissing.unshift({ ...prevEntry, isDismissing: true });
      }
    }
  }

  const activeEntries: ScreenEntry[] = state.routes.map((route) => {
    const descriptor = descriptors[route.key]!;
    return {
      routeKey: route.key,
      routeName: route.name,
      options: descriptor.options,
      backgroundColor: colors.background,
      isPreloaded: isPreloaded(route.key),
      preventNativeDismiss: isRemovalPrevented(route.key),
      renderedElement: descriptor.render(),
      isDismissing: false,
    };
  });

  const retainedDismissing = hasSurvivingAttachedRoute
    ? dismissingScreens.filter(
        (entry) =>
          !activeRouteKeys.has(entry.routeKey) &&
          !isRouteBlocked(entry.routeName) &&
          !completedDismissKeysRef.current.has(entry.routeKey)
      )
    : [];
  const allDismissing = [...retainedDismissing, ...newlyDismissing];
  const renderedScreens = [...activeEntries, ...allDismissing];

  React.useLayoutEffect(() => {
    prevAttachedRef.current = activeEntries.filter((entry) => !entry.isPreloaded);
    for (const key of Array.from(nativelyDismissedKeysRef.current)) {
      if (!activeRouteKeys.has(key)) {
        nativelyDismissedKeysRef.current.delete(key);
      }
    }
    const shouldPrune = retainedDismissing.length !== dismissingScreens.length;
    if (shouldPrune || newlyDismissing.length > 0) {
      setDismissingScreens((prev) => {
        const next = hasSurvivingAttachedRoute
          ? prev.filter(
              (entry) =>
                !activeRouteKeys.has(entry.routeKey) &&
                !isRouteBlocked(entry.routeName) &&
                !completedDismissKeysRef.current.has(entry.routeKey)
            )
          : [];
        const existing = new Set(next.map((entry) => entry.routeKey));
        const toAdd = newlyDismissing.filter(
          (entry) =>
            !existing.has(entry.routeKey) && !completedDismissKeysRef.current.has(entry.routeKey)
        );
        if (next.length === prev.length && toAdd.length === 0) return prev;
        return [...next, ...toAdd];
      });
    }
    if (completedDismissKeysRef.current.size > 0) {
      const retainedKeys = new Set(allDismissing.map((entry) => entry.routeKey));
      for (const key of Array.from(completedDismissKeysRef.current)) {
        if (!retainedKeys.has(key)) {
          completedDismissKeysRef.current.delete(key);
        }
      }
    }
  });

  const handleDismiss = React.useCallback((screenKey: string) => {
    completedDismissKeysRef.current.add(screenKey);
    setDismissingScreens((prev) => {
      if (!prev.some((entry) => entry.routeKey === screenKey)) {
        return prev;
      }
      return prev.filter((entry) => entry.routeKey !== screenKey);
    });
  }, []);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScreensStackV5.Host>
        {renderedScreens.map((entry) => (
          <ScreenView
            key={entry.routeKey}
            routeKey={entry.routeKey}
            routeName={entry.routeName}
            renderedElement={entry.renderedElement}
            options={entry.options}
            backgroundColor={entry.backgroundColor}
            isPreloaded={entry.isDismissing || entry.isPreloaded}
            preventNativeDismiss={entry.isDismissing ? false : entry.preventNativeDismiss}
            onDismiss={handleDismiss}
            onWillAppear={() => {
              emit({
                type: 'transitionStart',
                data: { closing: false },
                target: entry.routeKey,
              });
            }}
            onWillDisappear={() => {
              emit({
                type: 'transitionStart',
                data: { closing: true },
                target: entry.routeKey,
              });
            }}
            onDidAppear={() => {
              emit({
                type: 'transitionEnd',
                data: { closing: false },
                target: entry.routeKey,
              });
            }}
            onDidDisappear={() => {
              emit({
                type: 'transitionEnd',
                data: { closing: true },
                target: entry.routeKey,
              });
            }}
            onNativeDismiss={() => {
              // Native dismissal (e.g. swipe-to-dismiss). JS state still has the route —
              // catch up by dispatching pop and arming useDismissedRouteError so a stale
              // `usePreventRemove` surfaces an actionable console.error.
              nativelyDismissedKeysRef.current.add(entry.routeKey);
              pop(1, entry.routeKey);
              setNextDismissedKey(entry.routeKey);
            }}
            onNativeDismissPrevented={() => {
              if (entry.preventNativeDismiss) {
                // A real pop runs child-first prevention checks and notifies the nested route
                // that owns the guard; emitting directly here would only reach this route.
                pop(1, entry.routeKey);
              } else {
                console.warn(
                  `ExperimentalStack received \`onNativeDismissPrevented\` for route '${entry.routeName}' without an active removal guard. The dismiss action was ignored because prevention context and native state are out of sync.`
                );
              }
              emit({
                type: 'gestureCancel',
                data: undefined,
                target: entry.routeKey,
              });
            }}
          />
        ))}
      </ScreensStackV5.Host>
    </View>
  );
}

type ScreenViewProps = {
  routeKey: string;
  routeName: string;
  renderedElement: React.ReactNode;
  options: ExperimentalStackNavigationOptions;
  backgroundColor: ColorValue;
  isPreloaded: boolean;
  preventNativeDismiss: boolean;
  onWillAppear: () => void;
  onWillDisappear: () => void;
  onDidAppear: () => void;
  onDidDisappear: () => void;
  onDismiss: (screenKey: string) => void;
  onNativeDismiss: (screenKey: string) => void;
  onNativeDismissPrevented: () => void;
};

function ScreenView({
  routeKey,
  routeName,
  renderedElement,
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
      <View style={[styles.scene, { backgroundColor }]}>{renderedElement}</View>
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

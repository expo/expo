'use client';
import * as React from 'react';

import { useNavigation } from './useNavigation';

/**
 * Memoized callback containing the effect, should optionally return a cleanup function.
 */
export type EffectCallback = () => undefined | void | (() => void);

/**
 * Hook to run an effect whenever a route is **focused**. Similar to
 * [`React.useEffect`](https://react.dev/reference/react/useEffect), but the effect re-runs
 * each time the screen comes into focus, and the optional cleanup function runs when the
 * screen loses focus — not on unmount. This makes it the right primitive for refetching
 * data, restarting subscriptions, or resetting transient screen state every time a user
 * returns to the route.
 *
 * The passed callback should be wrapped in [`React.useCallback`](https://react.dev/reference/react/useCallback)
 * to avoid running the effect too often.
 *
 * @example
 * ```tsx
 * import { useFocusEffect } from 'expo-router';
 * import { useCallback } from 'react';
 *
 * export default function Route() {
 *   useFocusEffect(
 *     // Callback should be wrapped in `React.useCallback` to avoid running the effect too often.
 *     useCallback(() => {
 *       // Invoked whenever the route is focused.
 *       console.log("Hello, I'm focused!");
 *
 *       // Return function is invoked whenever the route gets out of focus.
 *       return () => {
 *         console.log('This route is now unfocused.');
 *       };
 *     }, []),
 *    );
 *
 *  return </>;
 * }
 *```
 *
 * @param effect Memoized callback containing the effect, should optionally return a cleanup function.
 * @param do_not_pass_a_second_prop
 */
export function useFocusEffect(effect: EffectCallback, do_not_pass_a_second_prop?: never) {
  const navigation = useNavigation();
  const [, setError] = React.useState<unknown>();

  if (do_not_pass_a_second_prop !== undefined) {
    const message =
      "You passed a second argument to 'useFocusEffect', but it only accepts one argument. " +
      "If you want to pass a dependency array, you can use 'React.useCallback':\n\n" +
      'useFocusEffect(\n' +
      '  React.useCallback(() => {\n' +
      '    // Your code here\n' +
      '  }, [depA, depB])\n' +
      ');\n\n' +
      'See usage guide: https://docs.expo.dev/router/reference/focus-handling/#pass-dependencies-to-usefocuseffect';

    console.error(message);
  }

  React.useEffect(() => {
    let isFocused = false;
    let cleanup: undefined | void | (() => void);

    const callback = () => {
      const destroy = effect();

      if (destroy === undefined || typeof destroy === 'function') {
        return destroy;
      }

      if (process.env.NODE_ENV !== 'production') {
        let message =
          'An effect function must not return anything besides a function, which is used for clean-up.';

        if (destroy === null) {
          message +=
            " You returned 'null'. If your effect does not require clean-up, return 'undefined' (or nothing).";
        } else if (typeof (destroy as any).then === 'function') {
          message +=
            "\n\nIt looks like you wrote 'useFocusEffect(async () => ...)' or returned a Promise. " +
            'Instead, write the async function inside your effect ' +
            'and call it immediately:\n\n' +
            'useFocusEffect(\n' +
            '  React.useCallback(() => {\n' +
            '    async function fetchData() {\n' +
            '      // You can await here\n' +
            '      const response = await MyAPI.getData(someId);\n' +
            '      // ...\n' +
            '    }\n\n' +
            '    fetchData();\n' +
            '  }, [someId])\n' +
            ');\n\n' +
            'See usage guide: https://docs.expo.dev/router/reference/focus-handling/';
        } else {
          message += ` You returned '${JSON.stringify(destroy)}'.`;
        }

        console.error(message);
      }
    };

    let isCancelled = false;
    let unsubscribeFocus: undefined | (() => void);
    let unsubscribeBlur: undefined | (() => void);

    const onFocus = () => {
      if (isFocused) {
        return;
      }

      isFocused = true;
      cleanup = callback();
      // The callback can synchronously unmount the screen.
      if (isCancelled) {
        cleanup?.();
      }
    };

    const onBlur = () => {
      cleanup?.();
      cleanup = undefined;
      isFocused = false;
    };

    // Let the router finish binding and Strict Mode cancel the first setup before we navigate.
    Promise.resolve().then(() => {
      if (isCancelled) {
        return;
      }

      try {
        if (navigation.isFocused()) {
          onFocus();
        }
        if (!isCancelled) {
          unsubscribeFocus = navigation.addListener('focus', onFocus);
          unsubscribeBlur = navigation.addListener('blur', onBlur);
        }
      } catch (error) {
        // Rethrow during render so the nearest error boundary catches it.
        setError(() => {
          throw error;
        });
      }
    });

    return () => {
      isCancelled = true;
      unsubscribeFocus?.();
      unsubscribeBlur?.();
      onBlur();
    };
  }, [effect, navigation]);
}

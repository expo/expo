import * as React from 'react';

/**
 * React hook which returns the latest callback without changing the reference.
 */
// TODO(@ubax): RN Migration - Consider replacing with useEffectEvent when it becomes stable
export default function useLatestCallback<T extends Function>(callback: T): T {
  const ref = React.useRef<T>(callback);

  const latestCallback = React.useRef(function latestCallback(this: unknown, ...args: unknown[]) {
    return ref.current.apply(this, args);
  } as unknown as T).current;

  // Publish the committed callback before consumers read it in their effects.
  React.useInsertionEffect(() => {
    ref.current = callback;
  }, [callback]);

  return latestCallback;
}

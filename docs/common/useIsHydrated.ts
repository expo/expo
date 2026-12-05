import { useSyncExternalStore } from 'react';

const subscribeToNothing = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

export function useIsHydrated() {
  return useSyncExternalStore(subscribeToNothing, getClientSnapshot, getServerSnapshot);
}

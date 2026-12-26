import { AppRegistry, DeviceEventEmitter } from 'react-native';

import ExpoDevMenu from './ExpoDevMenu';
import type { ExpoDevMenuItem } from './ExpoDevMenu.types';

/**
 * A method that opens development client menu when called.
 */
export function openMenu(): void {
  ExpoDevMenu?.openMenu();
}

/**
 * A method that hides development client menu when called.
 */
export function hideMenu(): void {
  ExpoDevMenu?.hideMenu();
}

/**
 * A method that closes development client menu when called.
 */
export function closeMenu(): void {
  ExpoDevMenu?.closeMenu();
}

/**
 * Sets whether the floating tools button is visible.
 */
export function setToolsButtonVisible(visible: boolean): void {
  ExpoDevMenu?.setToolsButtonVisible(visible);
}

let hasRegisteredCallbackListener = false;

function registerCallbackListener() {
  if (!hasRegisteredCallbackListener) {
    hasRegisteredCallbackListener = true;
    DeviceEventEmitter.addListener('registeredCallbackFired', (name: string) => {
      const handler = handlers.get(name);

      if (handler != null) {
        handler();
      }
    });
  }
}

if (ExpoDevMenu != null) {
  registerCallbackListener();
}

let handlers = new Map<string, () => void>();

/**
 * A method that allows to specify custom entries in the development client menu.
 * @param items
 */
export async function registerDevMenuItems(items: ExpoDevMenuItem[]): Promise<void> {
  handlers = new Map();
  const callbackNames: { name: string; shouldCollapse?: boolean }[] = [];

  items.forEach((item) => {
    handlers.set(item.name, item.callback);
    callbackNames.push({ name: item.name, shouldCollapse: item.shouldCollapse });
  });

  await ExpoDevMenu?.addDevMenuCallbacks(callbackNames);
}

function syncAvailableAppKeys() {
  if (ExpoDevMenu?.setAvailableAppKeys == null) {
    return;
  }

  // Filter out LogBox, which is registered but isn't really an app key
  const appKeys = AppRegistry.getAppKeys().filter((key) => key !== 'LogBox');
  ExpoDevMenu.setAvailableAppKeys(appKeys);
}

if (ExpoDevMenu != null) {
  setTimeout(syncAvailableAppKeys, 0);
  DeviceEventEmitter.addListener('componentSwitched', syncAvailableAppKeys);
}

export type { ExpoDevMenuItem } from './ExpoDevMenu.types';

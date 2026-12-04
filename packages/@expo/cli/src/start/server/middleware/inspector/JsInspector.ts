import type { CustomMessageHandlerConnection } from '@react-native/dev-middleware';
import chalk from 'chalk';

import { pageIsSupported } from '../../metro/debugging/pageIsSupported';
import { event } from '../../metro/inspectorEvents';

export interface MetroInspectorProxyApp {
  /** Unique device ID combined with the page ID */
  id: string;
  /** Information about the underlying CDP implementation, e.g. "React Native Bridgeless [C++ connection]" */
  title: string;
  /** The application ID that is currently running on the device, e.g. "dev.expo.bareexpo" */
  appId: string;
  /** The description of the runtime, e.g. "React Native Bridgeless [C++ connection]" */
  description: string;
  /** The CDP debugger type, which should always be "node" */
  type: 'node';
  /** The internal `devtools://..` URL for the debugger to connect to */
  devtoolsFrontendUrl: string;
  /** The websocket URL for the debugger to connect to */
  webSocketDebuggerUrl: string;
  /**
   * Human-readable device name
   * @since react-native@0.73
   */
  deviceName: string;
  /**
   * React Native specific information, like the unique device ID and native capabilities
   * @since react-native@0.74
   */
  reactNative?: {
    /** The unique device ID */
    logicalDeviceId: string;
    /** All supported native capabilities */
    capabilities: CustomMessageHandlerConnection['page']['capabilities'];
  };
}

/**
 * Launch the React Native DevTools by executing the `POST /open-debugger` request.
 * This endpoint is handled through `@react-native/dev-middleware`.
 */
export async function openJsInspector(metroBaseUrl: string, app: MetroInspectorProxyApp) {
  if (!app.reactNative?.logicalDeviceId) {
    event('open_missing_device_id', {});
    return false;
  }

  const url = new URL('/open-debugger', metroBaseUrl);
  url.searchParams.set('target', app.id);

  // Request to open the React Native DevTools, but limit it to 1s
  // This is a workaround as this endpoint might not respond on some devices
  const response = await fetch(url, {
    method: 'POST',
    signal: AbortSignal.timeout(1000),
  }).catch((error) => {
    // Only swallow timeout errors
    if (error.name === 'TimeoutError') {
      return null;
    }

    throw error;
  });

  if (!response) {
    event('open_no_response', {});
  } else if (response.ok === false) {
    event('open_failed', { status: response.status });
  }

  return response?.ok ?? true;
}

export async function queryInspectorAppAsync(
  metroServerOrigin: string,
  appId: string
): Promise<MetroInspectorProxyApp | null> {
  const apps = await queryAllInspectorAppsAsync(metroServerOrigin);
  return apps.find((app) => app.appId === appId) ?? null;
}

export async function queryAllInspectorAppsAsync(
  metroServerOrigin: string
): Promise<MetroInspectorProxyApp[]> {
  const resp = await fetch(`${metroServerOrigin}/json/list`);
  // The newest runtime will be at the end of the list,
  // reversing the result would save time from try-error.
  const apps: MetroInspectorProxyApp[] = (await resp.json()).reverse();
  return apps.filter((app) => pageIsSupported(app));
}

/**
 * Formats the menu of debug targets shown under the terminal logs, one per number key.
 * Apps on devices with the same name are told apart by their ID.
 */
export function formatInspectorAppMenu(apps: MetroInspectorProxyApp[]): string {
  const hasDuplicateNames = apps.some(
    (app, index) => index !== apps.findIndex((other) => app.deviceName === other.deviceName)
  );
  const choices = apps.map((app, index) => {
    const name = app.deviceName ?? 'Unknown device';
    const title = hasDuplicateNames ? chalk`${name}{dim  - ${app.id}}` : name;
    return `  ${chalk.inverse(` ${index + 1} `)} ${title}`;
  });
  return [
    chalk`Debug target {dim (Hermes only), press a number or Esc to cancel}`,
    ...choices,
  ].join('\n');
}

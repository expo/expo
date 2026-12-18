// Based on https://github.com/facebook/react-native/blob/9ab95dd2b5746e8323ad1d65591d5a4ec7718790/packages/react-native/Libraries/Utilities/HMRClient.js

import { Appearance, DevSettings, LogBox, processColor, TurboModuleRegistry } from 'react-native';
import type { TurboModule } from 'react-native';
import { NativeRedBox } from 'react-native/unstable-internals-do-not-use';

import getDevServer from '../utils/getDevServer';
import { getAgentBannerMessage } from './agentBanner';
import { HMRMetroBuildError } from './buildErrors';

interface NativeDevLoadingView extends TurboModule {
  showMessage(
    message: string,
    color: ReturnType<typeof processColor>,
    backgroundColor: ReturnType<typeof processColor>,
    dismissButton: boolean
  ): void;
  hide(): void;
}

function getDevLoadingView() {
  return TurboModuleRegistry.get<NativeDevLoadingView>('DevLoadingView');
}

// React Native 0.89 picks the colors of its previous banner design, so these are the colors of 0.90.
function getBannerColors(type: 'load' | 'refresh') {
  if (type === 'refresh') {
    return { color: '#ffffff', backgroundColor: '#1065af' };
  }
  return Appearance.getColorScheme() === 'dark'
    ? { color: '#242526', backgroundColor: '#fafafa' }
    : { color: '#ffffff', backgroundColor: '#404040' };
}

let isAgentBannerVisible = false;

export function showLoading(message: string, type: 'load' | 'refresh') {
  isAgentBannerVisible = false;
  const { color, backgroundColor } = getBannerColors(type);
  showBanner(message, color, backgroundColor);
}

function showBanner(message: string, color: string, backgroundColor: string) {
  getDevLoadingView()?.showMessage(
    message,
    processColor(color),
    processColor(backgroundColor),
    false
  );
}

export function hideLoading() {
  // Updates end while changes are held, such as the first update of a lazy bundle.
  if (isAgentBannerVisible) {
    return;
  }
  getDevLoadingView()?.hide();
}

export function showDisconnectedBanner() {
  const { isRunningInExpoGo } =
    require('../environment/ExpoGo') as typeof import('../environment/ExpoGo');
  // Expo Go on iOS shows these messages in a banner of its own, which has no way to dismiss one.
  if (process.env.EXPO_OS === 'ios' && isRunningInExpoGo()) {
    return;
  }
  isAgentBannerVisible = false;
  const { DevLoadingView } = require('react-native/unstable-internals-do-not-use');
  DevLoadingView.showMessage('Fast Refresh disconnected. Reload app to\u00A0reconnect.', 'error', {
    dismissButton: true,
  });
}

const AGENT_BANNER_TEXT_COLOR = '#ffffff';
const AGENT_BANNER_BACKGROUND_COLOR = '#6d28d9';

export function showAgentBanner(agent?: string) {
  isAgentBannerVisible = true;
  showBanner(getAgentBannerMessage(agent), AGENT_BANNER_TEXT_COLOR, AGENT_BANNER_BACKGROUND_COLOR);
}

export function hideAgentBanner() {
  // The dev server sends the resume command and Fast Refresh's `update-start` on separate sockets,
  // so the "Refreshing..." message can already be in place of the agent banner.
  if (isAgentBannerVisible) {
    isAgentBannerVisible = false;
    hideLoading();
  }
}

export function resetErrorOverlay() {
  dismissRedbox();
  LogBox.clearAllLogs();
}

export function reload() {
  DevSettings.reload('Bundle Splitting – Metro disconnected');
}

export function getFullBundlerUrl({
  serverScheme,
  serverHost,
  bundleEntry,
  platform,
}: {
  serverScheme: string;
  serverHost: string;
  bundleEntry: string;
  platform: string;
}): string {
  return (
    getDevServer().fullBundleUrl ??
    `${serverScheme}://${serverHost}/hot?bundleEntry=${bundleEntry}&platform=${platform}`
  );
}

export function getConnectionError(serverHost: string, e: Error): string {
  let error = `Cannot connect to Expo CLI.

Try the following to fix the issue:
- Ensure that Expo dev server is running and available on the same network`;

  if (process.env.EXPO_OS === 'android') {
    error += `
- Ensure that your device/emulator is connected to your machine and has USB debugging enabled - run 'adb devices' to see a list of connected devices
- If you're on a physical device connected to the same machine, run 'adb reverse tcp:8081 tcp:8081' to forward requests from your device`;
  }

  error += `

URL: ${serverHost}

Error: ${e.message}`;
  return error;
}

function dismissRedbox() {
  if (process.env.EXPO_OS === 'ios' && NativeRedBox != null && NativeRedBox.dismiss != null) {
    NativeRedBox.dismiss();
  } else {
    const { NativeExceptionsManager } = require('react-native/unstable-internals-do-not-use');
    NativeExceptionsManager &&
      NativeExceptionsManager.dismissRedbox &&
      NativeExceptionsManager.dismissRedbox();
  }
}

export function handleCompileError(cause: any) {
  if (cause === null) {
    return;
  }

  // Even if there is already a redbox, syntax errors are more important.
  // Otherwise you risk seeing a stale runtime error while a syntax error is more recent.
  dismissRedbox();

  // The error is passed thru LogBox APIs directly to the parsing function.
  // Won't log the error in devtools console
  // (using throw would mangle the error message and print with ANSI
  // because throw on native is processed as console.error)
  // @ts-expect-error Metro build errors are parsed by LogBox, not RN ExceptionData
  LogBox.addException(new HMRMetroBuildError(cause.message, cause.type, cause.cause));
}

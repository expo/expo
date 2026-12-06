// Based on https://github.com/facebook/react-native/blob/9ab95dd2b5746e8323ad1d65591d5a4ec7718790/packages/react-native/Libraries/Utilities/HMRClient.js

import { Appearance, DevSettings, LogBox, processColor, TurboModuleRegistry } from 'react-native';
import type { TurboModule } from 'react-native';
import { NativeRedBox } from 'react-native/unstable-internals-do-not-use';

import getDevServer from '../utils/getDevServer';
import { getAgentBannerMessage } from './agentBanner';
import { HMRMetroBuildError } from './buildErrors';

function getDevBanner() {
  const { isRunningInExpoGo } =
    require('../environment/ExpoGo') as typeof import('../environment/ExpoGo');
  if (isRunningInExpoGo()) {
    return null;
  }
  const { requireOptionalNativeModule } =
    require('expo-modules-core') as typeof import('expo-modules-core');
  return requireOptionalNativeModule('ExpoDevBanner');
}

function getDevBannerColors(type: 'load' | 'refresh') {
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
  const devBanner = getDevBanner();
  if (devBanner) {
    const { color, backgroundColor } = getDevBannerColors(type);
    devBanner.show(message, color, backgroundColor);
    return;
  }
  const { DevLoadingView } = require('react-native/unstable-internals-do-not-use');
  DevLoadingView.showMessage(message, type);
}

export function hideLoading() {
  // Updates end while changes are held, such as the first update of a lazy bundle.
  if (isAgentBannerVisible) {
    return;
  }
  const devBanner = getDevBanner();
  if (devBanner) {
    devBanner.hide();
    return;
  }
  const { DevLoadingView } = require('react-native/unstable-internals-do-not-use');
  DevLoadingView.hide();
}

const AGENT_BANNER_TEXT_COLOR = '#ffffff';
const AGENT_BANNER_BACKGROUND_COLOR = '#6d28d9';

interface NativeDevLoadingView extends TurboModule {
  showMessage(
    message: string,
    color: ReturnType<typeof processColor>,
    backgroundColor: ReturnType<typeof processColor>,
    dismissButton: boolean
  ): void;
}

export function showAgentBanner(agent?: string) {
  const message = getAgentBannerMessage(agent);
  const devBanner = getDevBanner();
  isAgentBannerVisible = true;
  if (devBanner) {
    devBanner.show(message, AGENT_BANNER_TEXT_COLOR, AGENT_BANNER_BACKGROUND_COLOR);
    return;
  }
  TurboModuleRegistry.get<NativeDevLoadingView>('DevLoadingView')?.showMessage(
    message,
    processColor(AGENT_BANNER_TEXT_COLOR),
    processColor(AGENT_BANNER_BACKGROUND_COLOR),
    false
  );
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

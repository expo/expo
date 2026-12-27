import * as devLoadingViewEmitter from '../devLoadingViewEmitter';
import { getFullBundlerUrl as getFullBundlerUrlHelper } from '../utils/getFullBundlerUrl';
import { getAgentBannerMessage } from './agentBanner';
import { HMRMetroBuildError } from './buildErrors';

export function getFullBundlerUrl(_: {
  serverScheme?: string;
  serverHost?: string;
  bundleEntry?: string;
  platform?: string;
}): string {
  return getFullBundlerUrlHelper();
}

let isAgentBannerVisible = false;

export function showLoading(message: string, _type: 'load' | 'refresh') {
  isAgentBannerVisible = false;
  // Ensure events are sent so custom Fast Refresh views are shown.
  devLoadingViewEmitter.emit('devLoadingView:showMessage', {
    message,
  });
}

export function hideLoading() {
  // Updates end while changes are held, such as the first update of a lazy bundle.
  if (isAgentBannerVisible) {
    return;
  }
  devLoadingViewEmitter.emit('devLoadingView:hide', {});
}

// The Fast Refresh indicator on web shows no text and has no way to dismiss it.
export function showDisconnectedBanner() {}

export function showAgentBanner(agent?: string) {
  showLoading(getAgentBannerMessage(agent), 'refresh');
  isAgentBannerVisible = true;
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
  // @ts-expect-error
  globalThis.__expo_dev_resetErrors?.();
}

export function reload() {
  // "Bundle Splitting – Metro disconnected"
  window.location.reload();
}

export function getConnectionError(serverHost: string, e: Error): string {
  return `
Cannot connect to Expo CLI.

Try the following to fix the issue:
- Ensure the Expo dev server is running and available on the same network as this device

URL: ${serverHost}

Error: ${e.message}
  `.trim();
}

export function handleCompileError(cause: any) {
  if (!cause) {
    return;
  }
  throw new HMRMetroBuildError(cause.message, cause.type, cause.cause);
}

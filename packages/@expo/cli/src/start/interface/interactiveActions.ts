import chalk from 'chalk';

import * as Log from '../../log';
import { env } from '../../utils/env';
import { learnMore } from '../../utils/link';
import { startProgramStatus } from '../../utils/programStatus';
import type { ExpoChoice } from '../../utils/prompts';
import { selectAsync } from '../../utils/prompts';
import { printQRCode } from '../../utils/qr';
import { getDependencyCheckMessage } from '../checkDependenciesOnStart';
import type { DevServerManager } from '../server/DevServerManager';
import type { DevToolsPlugin } from '../server/devtools/DevToolsPlugin';
import type { MetroInspectorProxyApp } from '../server/middleware/inspector/JsInspector';
import {
  formatInspectorAppMenu,
  openJsInspector,
  queryAllInspectorAppsAsync,
} from '../server/middleware/inspector/JsInspector';
import type { StartOptions } from './commandsTable';
import { BLT, printHelp, printItem, printUsage } from './commandsTable';
import { createDevToolsMenuItems } from './createDevToolsMenuItems';
import { event } from './events';

interface MoreToolMenuItem extends ExpoChoice<string> {
  action?: () => unknown;
}

export function getDevToolsPluginCliBannerItems(
  plugins: DevToolsPlugin[],
  defaultServerUrl: string
): { title: string; url: string }[] {
  return plugins
    .filter((plugin) => plugin.cliBanner && plugin.webpageEndpoint != null)
    .map((plugin) => ({
      title: plugin.bannerTitle,
      url: new URL(plugin.webpageEndpoint!, defaultServerUrl).toString(),
    }));
}

export async function printDevToolsPluginCliBannersAsync(
  devServerManager: DevServerManager
): Promise<number> {
  if (!devServerManager.getNativeDevServerPort()) {
    return 0;
  }

  try {
    const plugins = await devServerManager.devtoolsPluginManager.queryPluginsAsync();
    const bannerItems = getDevToolsPluginCliBannerItems(
      plugins,
      devServerManager.getDefaultDevServer().getUrlCreator().constructUrl({ scheme: 'http' })
    );

    for (const { title, url } of bannerItems) {
      Log.log(printItem(chalk`${title}: {underline ${url}}`));
    }

    return bannerItems.length;
  } catch (error: any) {
    event('banners-failed', { error: event.error(error as Error) });
    return 0;
  }
}

/** Wraps the DevServerManager and adds an interface for user actions. */
// Number keys 1 to 9 pick a debug target.
const MAX_DEBUG_TARGETS = 9;

export class DevServerManagerActions {
  private debugTargets: MetroInspectorProxyApp[] | null = null;
  private debugTargetsStatus: ReturnType<typeof startProgramStatus> | null = null;

  constructor(
    private devServerManager: DevServerManager,
    private options: Pick<StartOptions, 'devClient' | 'platforms'>
  ) {}

  async printDevServerInfoAsync(
    options: Pick<
      StartOptions,
      'devClient' | 'isWebSocketsEnabled' | 'platforms' | 'dependencyCheckRef'
    >
  ) {
    // Keep track of approximately how much space we have to print our usage guide
    let rows = process.stdout.rows || Infinity;

    // If native dev server is running, print its URL.
    if (this.devServerManager.getNativeDevServerPort()) {
      const devServer = this.devServerManager.getDefaultDevServer();
      try {
        const nativeRuntimeUrl = devServer.getNativeRuntimeUrl()!;
        const interstitialPageUrl = devServer.getRedirectUrl();

        // Print the URL to stdout for tests
        if (env.__EXPO_E2E_TEST) {
          console.info(
            `[__EXPO_E2E_TEST:server] ${JSON.stringify({ url: devServer.getDevServerUrl() })}`
          );
          rows--;
        }

        if (!env.EXPO_NO_QR_CODE) {
          const qr = printQRCode(interstitialPageUrl ?? nativeRuntimeUrl);
          rows -= qr.lines;
          qr.print();

          let qrMessage = '';
          if (!options.devClient) {
            qrMessage = `Scan the QR code above to open in ${chalk`{bold Expo Go}`}.`;
          } else {
            qrMessage = chalk`Scan the QR code above to open in a {bold development build}.`;
            qrMessage += ` (${learnMore('https://expo.fyi/start')})`;
          }
          rows--;
          Log.log(printItem(qrMessage, { dim: true }));
        }

        if (interstitialPageUrl) {
          rows--;
          Log.log(
            printItem(
              chalk`Choose an app to open your project at {underline ${interstitialPageUrl}}`
            )
          );
        }

        rows--;
        Log.log(printItem(chalk`Metro: {underline ${nativeRuntimeUrl}}`));
      } catch (error) {
        console.log('err', error);
        // @ts-ignore: If there is no development build scheme, then skip the QR code.
        if (error.code !== 'NO_DEV_CLIENT_SCHEME') {
          throw error;
        } else {
          const serverUrl = devServer.getDevServerUrl();
          Log.log(printItem(chalk`Metro: {underline ${serverUrl}}`));
          rows--;
          Log.log(printItem(`Linking is disabled because the client scheme cannot be resolved.`));
          rows--;
        }
      }
    }

    if (this.options.platforms?.includes('web')) {
      const webDevServer = this.devServerManager.getWebDevServer();
      const webUrl = webDevServer?.getDevServerUrl({ hostType: 'localhost' });
      if (webUrl) {
        Log.log(printItem(chalk`Web: {underline ${webUrl}}`));
        rows--;
      }
    }

    rows -= await printDevToolsPluginCliBannersAsync(this.devServerManager);

    const dependencyCheckLines = getDependencyCheckMessage(options.dependencyCheckRef?.result);
    rows -= dependencyCheckLines.length;

    printUsage(options, { verbose: false, rows });
    printHelp();
    Log.log();

    for (const line of dependencyCheckLines) {
      Log.log(line);
    }
  }

  async openJsInspectorAsync() {
    try {
      const metroServerOrigin = this.devServerManager.getDefaultDevServer().getJsInspectorBaseUrl();
      const apps = await queryAllInspectorAppsAsync(metroServerOrigin);
      if (!apps.length) {
        return Log.warn(
          chalk`{bold Debug:} No compatible apps connected, React Native DevTools can only be used with Hermes. ${learnMore(
            'https://docs.expo.dev/guides/using-hermes/'
          )}`
        );
      }

      if (apps.length === 1) {
        return await this.openDebugTargetAsync(metroServerOrigin, apps[0]!);
      }
      this.debugTargets = apps.slice(0, MAX_DEBUG_TARGETS);
      this.devServerManager
        .getDefaultDevServer()
        .setTerminalMenu(formatInspectorAppMenu(this.debugTargets));
      this.debugTargetsStatus ??= startProgramStatus({
        state: 'blocked',
        kind: 'question',
        msg: 'Select a debug target',
      });
    } catch (error: any) {
      // Handle aborting prompt
      if (error.code === 'ABORTED') return;

      Log.error('Failed to open React Native DevTools.');
      Log.exception(error);
    }
  }

  /** Opens the debugger for the target with the pressed number while the target menu shows. */
  async selectDebugTargetAsync(key: string): Promise<boolean> {
    const app = this.debugTargets?.[Number(key) - 1];
    if (!app) {
      return false;
    }
    this.dismissDebugTargets();
    const metroServerOrigin = this.devServerManager.getDefaultDevServer().getJsInspectorBaseUrl();
    await this.openDebugTargetAsync(metroServerOrigin, app);
    return true;
  }

  /** Removes the debug target menu, if it shows. */
  dismissDebugTargets(): boolean {
    if (!this.debugTargets) {
      return false;
    }
    this.debugTargets = null;
    this.debugTargetsStatus?.clear();
    this.debugTargetsStatus = null;
    this.devServerManager.getDefaultDevServer().setTerminalMenu(null);
    return true;
  }

  private async openDebugTargetAsync(metroServerOrigin: string, app: MetroInspectorProxyApp) {
    if (!(await openJsInspector(metroServerOrigin, app))) {
      Log.warn(
        chalk`{bold Debug:} Failed to open React Native DevTools, see debug logs for more info.`
      );
    }
  }

  reloadApp() {
    if (!env.EXPO_UNSTABLE_CDP_LOGS) {
      Log.log(`${BLT} Reloading apps`);
    }
    // Send reload requests over the dev servers
    this.devServerManager.broadcastMessage('reload');
  }

  async openMoreToolsAsync() {
    // Options match: Chrome > View > Developer
    try {
      const defaultMenuItems: MoreToolMenuItem[] = [
        { title: 'Inspect elements', value: 'toggleElementInspector' },
        { title: 'Toggle performance monitor', value: 'togglePerformanceMonitor' },
        { title: 'Toggle developer menu', value: 'toggleDevMenu' },
        { title: 'Reload app', value: 'reload' },
        // TODO: Maybe a "View Source" option to open code.
      ];

      const defaultServerUrl = this.devServerManager
        .getDefaultDevServer()
        .getUrlCreator()
        .constructUrl({ scheme: 'http' });

      const metroServerOrigin = this.devServerManager.getDefaultDevServer().getJsInspectorBaseUrl();
      const plugins = await this.devServerManager.devtoolsPluginManager.queryPluginsAsync();

      const menuItems = [
        ...defaultMenuItems,
        ...createDevToolsMenuItems(plugins, defaultServerUrl, metroServerOrigin),
      ];

      const value = await selectAsync(chalk`Dev tools {dim (native only)}`, menuItems);
      const menuItem = menuItems.find((item) => item.value === value);
      if (menuItem?.action) {
        event('run-menu-action', { action: menuItem.value });
        menuItem.action();
      } else if (menuItem?.value) {
        event('send-dev-command', { commandName: menuItem.value });
        this.devServerManager.broadcastMessage('sendDevCommand', { name: menuItem.value });
      }
    } catch (error: any) {
      event('action-failed', { error: event.error(error as Error) });
      // do nothing
    } finally {
      printHelp();
    }
  }

  toggleDevMenu() {
    Log.log(`${BLT} Toggling dev menu`);
    this.devServerManager.broadcastMessage('devMenu');
  }
}

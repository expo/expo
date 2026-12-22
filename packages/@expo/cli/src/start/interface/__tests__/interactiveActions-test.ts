import { isInteractive } from '../../../utils/interactive';
import type { DevServerManager } from '../../server/DevServerManager';
import { DevToolsPlugin } from '../../server/devtools/DevToolsPlugin';
import type { MetroInspectorProxyApp } from '../../server/middleware/inspector/JsInspector';
import {
  openJsInspector,
  queryAllInspectorAppsAsync,
} from '../../server/middleware/inspector/JsInspector';
import { DevServerManagerActions, getDevToolsPluginCliBannerItems } from '../interactiveActions';

jest.mock('../../../utils/interactive', () => ({
  ...jest.requireActual('../../../utils/interactive'),
  isInteractive: jest.fn(() => false),
}));

jest.mock('../../server/middleware/inspector/JsInspector', () => ({
  ...jest.requireActual('../../server/middleware/inspector/JsInspector'),
  openJsInspector: jest.fn(async () => true),
  queryAllInspectorAppsAsync: jest.fn(),
}));

const DEFAULT_SERVER_URL = 'http://localhost:8081';
const DEFAULT_PROJECT_ROOT = '/path/to/project';

describe(getDevToolsPluginCliBannerItems, () => {
  it('returns banner items for webpage plugins with bannerTitle only', () => {
    const visiblePlugin = new DevToolsPlugin(
      {
        packageName: 'visible-plugin',
        packageRoot: '/path/to/visible-plugin',
        webpageRoot: '/path/to/visible-plugin/web',
        bannerTitle: 'Visible Plugin',
      },
      DEFAULT_PROJECT_ROOT
    );
    const packageTitlePlugin = new DevToolsPlugin(
      {
        packageName: 'package-title-plugin',
        packageRoot: '/path/to/package-title-plugin',
        webpageRoot: '/path/to/package-title-plugin/web',
        bannerTitle: true,
      },
      DEFAULT_PROJECT_ROOT
    );
    const hiddenPlugin = new DevToolsPlugin(
      {
        packageName: 'hidden-plugin',
        packageRoot: '/path/to/hidden-plugin',
        webpageRoot: '/path/to/hidden-plugin/web',
      },
      DEFAULT_PROJECT_ROOT
    );
    const cliOnlyPlugin = new DevToolsPlugin(
      {
        packageName: 'cli-plugin',
        packageRoot: '/path/to/cli-plugin',
        bannerTitle: true,
        cliExtensions: {
          description: 'CLI only',
          entryPoint: 'index.js',
          commands: [{ name: 'run', title: 'Run', environments: ['cli'] }],
        },
      },
      DEFAULT_PROJECT_ROOT
    );

    expect(
      getDevToolsPluginCliBannerItems(
        [visiblePlugin, packageTitlePlugin, hiddenPlugin, cliOnlyPlugin],
        DEFAULT_SERVER_URL
      )
    ).toEqual([
      {
        title: 'Visible Plugin',
        url: 'http://localhost:8081/_expo/plugins/visible-plugin',
      },
      {
        title: 'package-title-plugin',
        url: 'http://localhost:8081/_expo/plugins/package-title-plugin',
      },
    ]);
  });
});

describe('open debugger', () => {
  const apps = [
    { id: 'a-1', deviceName: 'iPhone 18 Pro' },
    { id: 'b-1', deviceName: 'iPhone Duo' },
  ] as MetroInspectorProxyApp[];
  const devServer = {
    getJsInspectorBaseUrl: () => DEFAULT_SERVER_URL,
    setTerminalMenu: jest.fn(),
  };
  const devServerManager = {
    getDefaultDevServer: () => devServer,
  } as unknown as DevServerManager;

  function createActions() {
    return new DevServerManagerActions(devServerManager, {});
  }

  it('opens the debugger for the only app', async () => {
    jest.mocked(queryAllInspectorAppsAsync).mockResolvedValue([apps[0]!]);

    await createActions().openJsInspectorAsync();

    expect(openJsInspector).toHaveBeenCalledWith(DEFAULT_SERVER_URL, apps[0]);
    expect(devServer.setTerminalMenu).not.toHaveBeenCalled();
  });

  it('shows a menu under the logs, and opens the app for the pressed number', async () => {
    jest.mocked(queryAllInspectorAppsAsync).mockResolvedValue(apps);
    const actions = createActions();

    await actions.openJsInspectorAsync();

    expect(devServer.setTerminalMenu).toHaveBeenCalledWith(expect.stringContaining('iPhone Duo'));
    expect(openJsInspector).not.toHaveBeenCalled();
    expect(await actions.selectDebugTargetAsync('3')).toBe(false);
    expect(await actions.selectDebugTargetAsync('2')).toBe(true);
    expect(openJsInspector).toHaveBeenCalledWith(DEFAULT_SERVER_URL, apps[1]);
    expect(devServer.setTerminalMenu).toHaveBeenLastCalledWith(null);
    expect(await actions.selectDebugTargetAsync('1')).toBe(false);
  });

  it('removes the menu when dismissed', async () => {
    jest.mocked(queryAllInspectorAppsAsync).mockResolvedValue(apps);
    const actions = createActions();
    await actions.openJsInspectorAsync();

    expect(actions.dismissDebugTargets()).toBe(true);
    expect(devServer.setTerminalMenu).toHaveBeenLastCalledWith(null);
    expect(actions.dismissDebugTargets()).toBe(false);
    expect(await actions.selectDebugTargetAsync('1')).toBe(false);
  });

  it('reports blocked while the menu shows', async () => {
    jest.mocked(isInteractive).mockReturnValue(true);
    const write = jest.spyOn(process.stdout, 'write').mockReturnValue(true);
    jest.mocked(queryAllInspectorAppsAsync).mockResolvedValue(apps);
    const actions = createActions();

    await actions.openJsInspectorAsync();
    actions.dismissDebugTargets();

    expect(write.mock.calls.map(([data]) => String(data).replace(/:id=\d+/, ''))).toEqual([
      `\x1b]7501;state=blocked:app=expo:kind=question:msg=${Buffer.from('Select a debug target').toString('base64')}\x1b\\`,
      `\x1b]7501;state=clear\x1b\\`,
    ]);
    write.mockRestore();
    jest.mocked(isInteractive).mockReturnValue(false);
  });
});

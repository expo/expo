import nock from 'nock';
import { stripVTControlCharacters } from 'node:util';

import { pageIsSupported } from '../../../metro/debugging/pageIsSupported';
import type { MetroInspectorProxyApp } from '../JsInspector';
import {
  formatInspectorAppMenu,
  openJsInspector,
  queryAllInspectorAppsAsync,
  queryInspectorAppAsync,
} from '../JsInspector';
import { METRO_INSPECTOR_RESPONSE_FIXTURE } from './fixtures/metroInspectorResponse';

describe(openJsInspector, () => {
  it('executes POST /open-debugger with the given app information', async () => {
    const app = METRO_INSPECTOR_RESPONSE_FIXTURE[0]!;

    // The URL parameters that should be sent for the inspectable target
    const params = new URLSearchParams();
    params.set('target', app.id);

    const scope = nock('http://localhost:8081').post(`/open-debugger?${params}`).reply(200);
    await openJsInspector('http://localhost:8081', app);

    expect(scope.isDone()).toBe(true);
  });
});

describe(queryAllInspectorAppsAsync, () => {
  it('should return all available app entities', async () => {
    const scope = nock('http://localhost:8081')
      .get('/json/list')
      .reply(200, METRO_INSPECTOR_RESPONSE_FIXTURE);

    const entities = METRO_INSPECTOR_RESPONSE_FIXTURE.filter(pageIsSupported).reverse();

    const result = await queryAllInspectorAppsAsync('http://localhost:8081');

    expect(result.length).toBe(entities.length);
    for (let i = 0; i < result.length; ++i) {
      expect(result[i]!.webSocketDebuggerUrl).toBe(entities[i]!.webSocketDebuggerUrl);
    }

    expect(scope.isDone()).toBe(true);
  });

  it('should return all available app entities for react native 0.74+', async () => {
    const scope = nock('http://localhost:8081')
      .get('/json/list')
      .reply(200, METRO_INSPECTOR_RESPONSE_FIXTURE);

    const entities = METRO_INSPECTOR_RESPONSE_FIXTURE.filter((app) =>
      pageIsSupported(app)
    ).reverse();

    const result = await queryAllInspectorAppsAsync('http://localhost:8081');
    expect(result.length).toBe(entities.length);
    for (let i = 0; i < result.length; ++i) {
      expect(result[i]!.webSocketDebuggerUrl).toBe(entities[i]!.webSocketDebuggerUrl);
    }

    expect(scope.isDone()).toBe(true);
  });
});

describe(queryInspectorAppAsync, () => {
  it('should return specific app entity for given appId', async () => {
    const scope = nock('http://localhost:8081')
      .get('/json/list')
      .reply(200, METRO_INSPECTOR_RESPONSE_FIXTURE);

    const appId = 'io.expo.test.devclient';
    const result = await queryInspectorAppAsync('http://localhost:8081', appId);

    expect(result?.appId).toBe(appId);
    expect(scope.isDone()).toBe(true);
  });
});

describe(formatInspectorAppMenu, () => {
  function app(id: string, deviceName: string) {
    return { id, deviceName } as MetroInspectorProxyApp;
  }

  it('numbers each app by its device name', () => {
    const menu = formatInspectorAppMenu([app('a-1', 'iPhone 18 Pro'), app('b-1', 'iPhone Duo')]);

    expect(stripVTControlCharacters(menu).split('\n')).toEqual([
      'Debug target (Hermes only), press a number or Esc to cancel',
      '   1  iPhone 18 Pro',
      '   2  iPhone Duo',
    ]);
  });

  it('adds the app ID when two devices share a name', () => {
    const menu = formatInspectorAppMenu([app('a-1', 'iPhone'), app('b-1', 'iPhone')]);

    expect(stripVTControlCharacters(menu).split('\n').slice(1)).toEqual([
      '   1  iPhone - a-1',
      '   2  iPhone - b-1',
    ]);
  });
});

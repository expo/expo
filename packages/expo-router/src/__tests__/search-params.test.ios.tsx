import { navigationRef } from '../global-state/navigationRef';
import { renderRouter, testRouter } from '../testing-library';

describe('navigate', () => {
  it('handles dismissAll', async () => {
    // TODO: add popToTop to the router
    await renderRouter({
      index: () => null,
      '[page]': () => null,
    });

    await testRouter.navigate('/a');
    await testRouter.navigate('/b');
    await testRouter.navigate('/c');

    expect(navigationRef.getRootState()).toStrictEqual({
      index: 0,
      key: expect.any(String),
      routeNames: ['__root', '+not-found', '_sitemap'],
      routes: [
        {
          key: expect.any(String),
          name: '__root',
          state: {
            index: 3,
            key: expect.any(String),
            routeNames: ['index', '[page]'],
            routes: [
              {
                key: expect.any(String),
                name: 'index',
                path: '/',
              },
              {
                key: expect.any(String),
                name: '[page]',
                params: {
                  page: 'a',
                },
                path: '/a',
              },
              {
                key: expect.any(String),
                name: '[page]',
                params: {
                  page: 'b',
                },
                path: '/b',
              },
              {
                key: expect.any(String),
                name: '[page]',
                params: {
                  page: 'c',
                },
                path: '/c',
              },
            ],
            stale: false,
            routeKeySeq: expect.any(Number),
            type: 'stack',
          },
        },
      ],
      stale: false,
      routeKeySeq: expect.any(Number),
      type: 'stack',
    });

    await testRouter.dismissAll();

    expect(navigationRef.getRootState()).toStrictEqual({
      index: 0,
      key: expect.any(String),
      routeNames: ['__root', '+not-found', '_sitemap'],
      routes: [
        {
          key: expect.any(String),
          name: '__root',
          state: {
            index: 0,
            key: expect.any(String),
            routeNames: ['index', '[page]'],
            routes: [
              {
                key: expect.any(String),
                name: 'index',
                path: '/',
              },
            ],
            stale: false,
            routeKeySeq: expect.any(Number),
            type: 'stack',
          },
        },
      ],
      stale: false,
      routeKeySeq: expect.any(Number),
      type: 'stack',
    });

    expect(testRouter.canGoBack()).toBe(false);
  });
});

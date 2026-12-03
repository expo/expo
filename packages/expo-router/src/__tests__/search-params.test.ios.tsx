import { navigationRef } from '../global-state/navigationRef';
import { renderRouter, testRouter } from '../testing-library';

describe('navigate', () => {
  // Navigate ignores search params when routing.
  it('can handle navigation between routes', async () => {
    /*
     * This test is currently incorrect. See #27285
     */
    await renderRouter(
      {
        page: () => null,
      },
      {
        initialUrl: 'page',
      }
    );

    await testRouter.navigate('/page?a=true');
    await testRouter.navigate('/page?b=true');
    await testRouter.navigate('/page'); // We are still on page. This will search the search params but not navigate
    await testRouter.navigate('/page'); // Will not create new screen are we are already on page
    await testRouter.navigate('/page?c=true');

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
            routeNames: ['page'],
            routes: [
              {
                key: expect.any(String),
                name: 'page',
                params: {
                  c: 'true',
                },
                path: '/page?c=true',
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

    // There is nothing to go back, as we only re-rerendered the same route.
    expect(testRouter.canGoBack()).toBe(false);
  });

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

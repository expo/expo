import { defaultRouteInfo } from '../../global-state/getRouteInfoFromState';
import { resolveLoaderPath } from '../resolveLoaderPath';

describe(resolveLoaderPath, () => {
  it.each([
    { id: 'café', loaderPath: '/posts/caf%C3%A9' },
    { id: 'a/b', loaderPath: '/posts/a%2Fb' },
    { id: 'a?b', loaderPath: '/posts/a%3Fb' },
    { id: 'a%b', loaderPath: '/posts/a%25b' },
  ])('percent-encodes $id in a param', ({ id, loaderPath }) => {
    expect(resolveLoaderPath('/posts/[id]', { ...defaultRouteInfo, params: { id } })).toBe(
      loaderPath
    );
  });

  it.each([
    { id: 'user@example.com', loaderPath: '/posts/user@example.com' },
    { id: 'a:b', loaderPath: '/posts/a:b' },
  ])('keeps $id in a param', ({ id, loaderPath }) => {
    expect(resolveLoaderPath('/posts/[id]', { ...defaultRouteInfo, params: { id } })).toBe(
      loaderPath
    );
  });

  it('percent-encodes each segment of a catch-all param', () => {
    expect(
      resolveLoaderPath('/(group)/docs/[...slug]', {
        ...defaultRouteInfo,
        params: { slug: ['a', 'b c'] },
      })
    ).toBe('/(group)/docs/a/b%20c');
  });

  it('appends the search string after the encoded path', () => {
    expect(
      resolveLoaderPath('/posts/[id]', {
        ...defaultRouteInfo,
        params: { id: 'a/b' },
        searchParams: new URLSearchParams('q=1'),
      })
    ).toBe('/posts/a%2Fb?q=1');
  });
});

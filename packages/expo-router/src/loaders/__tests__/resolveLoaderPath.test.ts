import { defaultRouteInfo } from '../../global-state/getRouteInfoFromState';
import { resolveLoaderPath } from '../resolveLoaderPath';

describe(resolveLoaderPath, () => {
  it('percent-encodes a non-ASCII character in a param', () => {
    expect(resolveLoaderPath('/posts/[id]', { ...defaultRouteInfo, params: { id: 'café' } })).toBe(
      '/posts/caf%C3%A9'
    );
  });

  it('percent-encodes a slash in a param', () => {
    expect(resolveLoaderPath('/posts/[id]', { ...defaultRouteInfo, params: { id: 'a/b' } })).toBe(
      '/posts/a%2Fb'
    );
  });

  it('percent-encodes a question mark in a param', () => {
    expect(resolveLoaderPath('/posts/[id]', { ...defaultRouteInfo, params: { id: 'a?b' } })).toBe(
      '/posts/a%3Fb'
    );
  });

  it('percent-encodes a percent sign in a param', () => {
    expect(resolveLoaderPath('/posts/[id]', { ...defaultRouteInfo, params: { id: 'a%b' } })).toBe(
      '/posts/a%25b'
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

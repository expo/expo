import * as Linking from 'expo-linking';

import type { RedirectConfig } from '../getRoutesCore';
import {
  applyRedirects,
  convertRedirect,
  getRedirectSourceRegex,
  resolveRedirects,
} from '../getRoutesRedirects';

function redirect(source: string, destination: string): RedirectConfig {
  return { source, destination } as RedirectConfig;
}

describe(convertRedirect, () => {
  it('fills a dynamic param from the pathname and returns an absolute path', () => {
    expect(convertRedirect('/old/abc', redirect('old/[id]', 'new/[id]'))).toBe('/new/abc');
  });

  it('fills a three-segment source from the pathname', () => {
    expect(
      convertRedirect(
        '/browse/products/sku-1',
        redirect('browse/products/[productId]', 'products/[productId]')
      )
    ).toBe('/products/sku-1');
  });

  it('keeps a query string and hash on the absolute destination', () => {
    expect(convertRedirect('/old/abc?utm_source=x#details', redirect('old/[id]', 'new/[id]'))).toBe(
      '/new/abc?utm_source=x#details'
    );
  });

  it('aligns a source that still has a leading slash', () => {
    expect(convertRedirect('/old/abc', redirect('/old/[id]', '/new/[id]'))).toBe('/new/abc');
  });

  it('joins catch-all segments with slashes in a catch-all destination', () => {
    expect(
      convertRedirect(
        '/redirect/docs/router/intro',
        redirect('/redirect/docs/[...path]', '/guides/[...path]')
      )
    ).toBe('/guides/router/intro');
  });

  it('keeps only the first catch-all segment in a single-segment destination', () => {
    expect(
      convertRedirect('/files/folder/sub/file.txt', redirect('/files/[...p]', '/dirs/[p]'))
    ).toBe('/dirs/folder');
  });

  it('adds a source-only param to the query like the server', () => {
    expect(convertRedirect('/user/42', redirect('/user/[id]', '/profile'))).toBe('/profile?id=42');
  });

  it('adds a source-only catch-all param to the query like the server', () => {
    expect(convertRedirect('/old/a/b', redirect('/old/[...rest]', '/new'))).toBe('/new?rest=a%2Fb');
  });

  it('puts source-only params before the original query like the server and keeps the hash', () => {
    expect(convertRedirect('/user/42?id=7&x=1#top', redirect('/user/[id]', '/profile'))).toBe(
      '/profile?id=42&x=1#top'
    );
  });
});

describe(applyRedirects, () => {
  it('redirects the root path', () => {
    const root = redirect('/', '/home');

    expect(applyRedirects('/', [[getRedirectSourceRegex(root.source), root, false]])).toBe('/home');
  });

  it('consumes a full device URL that redirects externally', () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    try {
      expect(
        applyRedirects('myapp://away', [
          [
            getRedirectSourceRegex('/away'),
            { source: '/away', destination: '//example.com/help', destinationContextKey: '' },
            true,
          ],
        ])
      ).toBeNull();
      expect(openURL.mock.calls).toEqual([['https://example.com/help']]);
    } finally {
      openURL.mockRestore();
    }
  });

  it('throws an error for a redirect loop', () => {
    const a = redirect('/a', '/b');
    const b = redirect('/b', '/a');

    expect(() =>
      applyRedirects('/a', [
        [getRedirectSourceRegex(a.source), a, false],
        [getRedirectSourceRegex(b.source), b, false],
      ])
    ).toThrow(
      'Redirect loop: "/a" redirects back to itself through the redirects and rewrites. Change a "source" or "destination" in the "expo-router" config plugin options so that the redirects end on a route.'
    );
  });
});

describe(resolveRedirects, () => {
  it('resolves an external redirect chain without opening the URL', () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    try {
      expect(
        resolveRedirects('/old', [
          [
            getRedirectSourceRegex('/old'),
            { source: '/old', destination: '/away', destinationContextKey: './away.tsx' },
            false,
          ],
          [
            getRedirectSourceRegex('/away'),
            { source: '/away', destination: '//example.com/help', destinationContextKey: '' },
            true,
          ],
        ])
      ).toEqual({ externalHref: 'https://example.com/help' });
      expect(openURL).not.toHaveBeenCalled();
    } finally {
      openURL.mockRestore();
    }
  });
});

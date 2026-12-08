import { resolveHref, resolveHrefStringWithSegments } from '../href';

describe(resolveHref, () => {
  it(`passes strings back without resolution`, () => {
    [
      '/foobar',
      '/foo/[bar]',
      '/foo/[...bar]',
      '/(somn)/foobar',
      '/(somn)/other/(remove)/foobar',
      'Tot4lly Wr0n9',
    ].forEach((href) => {
      expect(resolveHref(href)).toBe(href);
    });
  });

  it(`adds dynamic query parameters`, () => {
    expect(resolveHref({ pathname: '/[some]', params: { some: 'value' } })).toBe('/value');
    expect(
      resolveHref({
        pathname: '/[some]/cool/[thing]',
        params: { some: 'value' },
      })
    ).toBe('/value/cool/[thing]');
    expect(
      resolveHref({
        pathname: '/[some]/cool/[thing]',
        params: { some: 'alpha', thing: 'beta' },
      })
    ).toBe('/alpha/cool/beta');
  });
  it(`allows nullish query parameters`, () => {
    expect(resolveHref({ pathname: '/alpha', params: { beta: null } })).toBe('/alpha');
    expect(
      resolveHref({
        pathname: '/alpha',
        params: { beta: undefined, three: '1' },
      })
    ).toBe('/alpha?three=1');
  });
  it(`adds query parameters`, () => {
    expect(resolveHref({ pathname: '/alpha', params: { beta: 'value' } })).toBe(
      '/alpha?beta=value'
    );
    expect(
      resolveHref({
        pathname: '/alpha',
        params: { beta: 'value', gamma: 'another' },
      })
    ).toBe('/alpha?beta=value&gamma=another');
    expect(
      resolveHref({
        pathname: '/alpha',
        params: {},
      })
    ).toBe('/alpha');
    expect(
      resolveHref({
        pathname: '/alpha/[beta]',
        params: { beta: 'some', gamma: 'another' },
      })
    ).toBe('/alpha/some?gamma=another');
  });
  it('encodes query parameters', () => {
    expect(resolveHref({ pathname: '/fake/path', params: { value: '++test++' } })).toBe(
      '/fake/path?value=%2B%2Btest%2B%2B'
    );
  });
});

describe(resolveHrefStringWithSegments, () => {
  it('encodes a leading slash within a catch-all item to keep the href on the same origin', () => {
    const resolved = resolveHrefStringWithSegments(
      './settings',
      { segments: ['[...rest]'], params: { rest: '/evil.example' } },
      { relativeToDirectory: true }
    );
    expect(resolved.startsWith('//')).toBe(false);
    expect(resolved).toBe('/%2Fevil.example/settings');
  });

  it('collapses leading slashes from comma-substituted catch-all params', () => {
    const resolved = resolveHrefStringWithSegments(
      './settings',
      { segments: ['[...rest]'], params: { rest: ',evil.example' } },
      { relativeToDirectory: true }
    );
    expect(resolved.startsWith('//')).toBe(false);
  });

  it('collapses leading slashes in a directly-supplied scheme-relative href', () => {
    expect(resolveHrefStringWithSegments('//evil.example/x')).toBe('/evil.example/x');
    expect(resolveHrefStringWithSegments('///evil.example/x')).toBe('/evil.example/x');
  });
});

import { Link } from '../Link';

it('preserves dynamic and catch-all placeholders in a string href', () => {
  expect(Link.resolveHref('/foo/[bar]/[...baz]')).toBe('/foo/[bar]/[...baz]');
});

it('preserves route groups in a string href', () => {
  expect(Link.resolveHref('/(app)/other/(settings)/guide')).toBe('/(app)/other/(settings)/guide');
});

it('preserves spaces and casing in an unvalidated string href', () => {
  expect(Link.resolveHref('Tot4lly Wr0n9')).toBe('Tot4lly Wr0n9');
});

it('preserves the query and fragment of a relative string href', () => {
  expect(Link.resolveHref('../settings?mode=a%2Bb#display')).toBe('../settings?mode=a%2Bb#display');
});

it('preserves an external URL string', () => {
  expect(Link.resolveHref('https://example.com/a/(file)?q=a%2Bb#part')).toBe(
    'https://example.com/a/(file)?q=a%2Bb#part'
  );
});

it('preserves the slashes in a scheme-relative URL string', () => {
  expect(Link.resolveHref('//cdn.example.com/assets//icons/')).toBe(
    '//cdn.example.com/assets//icons/'
  );
});

it('returns the pathname when params are omitted', () => {
  expect(Link.resolveHref({ pathname: '/alpha' })).toBe('/alpha');
});

it('returns the pathname when params are empty', () => {
  expect(Link.resolveHref({ pathname: '/alpha', params: {} })).toBe('/alpha');
});

it('preserves a path placeholder whose key is absent', () => {
  expect(Link.resolveHref({ pathname: '/[some]/cool/[thing]', params: { some: 'value' } })).toBe(
    '/value/cool/[thing]'
  );
});

it('substitutes multiple path params by name regardless of key order', () => {
  expect(
    Link.resolveHref({
      pathname: '/[some]/cool/[thing]',
      params: { thing: 'beta', some: 'alpha' },
    })
  ).toBe('/alpha/cool/beta');
});

it('encodes a scalar path param as one segment', () => {
  expect(Link.resolveHref({ pathname: '/users/[id]', params: { id: 'a/b?#%é' } })).toBe(
    '/users/a%2Fb%3F%23%25%C3%A9'
  );
});

it('encodes catch-all array items as separate segments and leaves the array reusable', () => {
  const parts = ['a/b', 2, 'c d'];
  const href = { pathname: '/docs/[...parts]', params: { parts } };

  expect(Link.resolveHref(href)).toBe('/docs/a%2Fb/2/c%20d');

  parts.push('en');

  expect(Link.resolveHref(href)).toBe('/docs/a%2Fb/2/c%20d/en');
});

it('encodes a catch-all string containing a slash and comma as one segment', () => {
  expect(Link.resolveHref({ pathname: '/docs/[...parts]', params: { parts: 'a/b,c' } })).toBe(
    '/docs/a%2Fb%2Cc'
  );
});

it('substitutes dynamic and catch-all params with a query key before or after them', () => {
  expect(
    Link.resolveHref({
      pathname: '/teams/[team]/[...path]',
      params: { view: 'tree', team: 'core', path: ['a/b', 2] },
    })
  ).toBe('/teams/core/a%2Fb/2?view=tree');
  expect(
    Link.resolveHref({
      pathname: '/teams/[team]/[...path]',
      params: { team: 'core', path: ['a/b', 2], view: 'tree' },
    })
  ).toBe('/teams/core/a%2Fb/2?view=tree');
});

it('substitutes a path param whose name contains a hyphen', () => {
  expect(Link.resolveHref({ pathname: '/users/[account-id]', params: { 'account-id': 7 } })).toBe(
    '/users/7'
  );
});

it('preserves a route group while substituting a path param', () => {
  expect(Link.resolveHref({ pathname: '/(work)/[id]', params: { id: '42' } })).toBe('/(work)/42');
});

it('preserves a relative pathname while substituting a path param', () => {
  expect(Link.resolveHref({ pathname: '../[section]', params: { section: 'settings' } })).toBe(
    '../settings'
  );
});

it('substitutes zero as a numeric path param', () => {
  expect(Link.resolveHref({ pathname: '/users/[id]', params: { id: 0 } })).toBe('/users/0');
});

it('substitutes an empty segment for an undefined dynamic path param', () => {
  expect(Link.resolveHref({ pathname: '/user/[id]', params: { id: undefined } })).toBe('/user/');
});

it('substitutes an empty segment for a null dynamic path param', () => {
  expect(Link.resolveHref({ pathname: '/user/[id]', params: { id: null } })).toBe('/user/');
});

it('substitutes an empty segment for an undefined catch-all path param', () => {
  expect(Link.resolveHref({ pathname: '/docs/[...rest]', params: { rest: undefined } })).toBe(
    '/docs/'
  );
});

it('substitutes an empty segment for a null catch-all path param', () => {
  expect(Link.resolveHref({ pathname: '/docs/[...rest]', params: { rest: null } })).toBe('/docs/');
});

it('omits a null query value and the empty query separator', () => {
  expect(Link.resolveHref({ pathname: '/alpha', params: { beta: null } })).toBe('/alpha');
});

it('omits an undefined query value and retains other entries', () => {
  expect(Link.resolveHref({ pathname: '/alpha', params: { beta: undefined, three: '1' } })).toBe(
    '/alpha?three=1'
  );
});

it('serializes multiple query fields in insertion order', () => {
  expect(
    Link.resolveHref({ pathname: '/alpha', params: { gamma: 'another', beta: 'value' } })
  ).toBe('/alpha?gamma=another&beta=value');
});

it('encodes spaces and delimiters while preserving parentheses in a query value', () => {
  expect(Link.resolveHref({ pathname: '/search', params: { q: 'a+b &(c)#?' } })).toBe(
    '/search?q=a%2Bb%20%26(c)%23%3F'
  );
});

it('serializes a query array as one comma-separated value', () => {
  expect(Link.resolveHref({ pathname: '/search', params: { tags: ['red blue', 2] } })).toBe(
    '/search?tags=red%20blue%2C2'
  );
});

it('preserves an empty string query value', () => {
  expect(Link.resolveHref({ pathname: '/search', params: { q: '' } })).toBe('/search?q=');
});

it('preserves zero as a numeric query value', () => {
  expect(Link.resolveHref({ pathname: '/search', params: { page: 0 } })).toBe('/search?page=0');
});

it('appends query params to an external object pathname', () => {
  expect(Link.resolveHref({ pathname: 'https://example.com/search', params: { q: 'a b' } })).toBe(
    'https://example.com/search?q=a%20b'
  );
});

it('keeps a consumed path param out of the query and available on reuse', () => {
  const params = { id: '42', tab: 'activity' };

  expect(Link.resolveHref({ pathname: '/users/[id]', params })).toBe('/users/42?tab=activity');
  expect(Link.resolveHref({ pathname: '/lookup', params })).toBe('/lookup?id=42&tab=activity');
});

it('encodes query parameter names', () => {
  expect(Link.resolveHref({ pathname: '/search', params: { 'tag&sort': 'books' } })).toBe(
    '/search?tag%26sort=books'
  );
});

it('substitutes empty segments for null and undefined catch-all array items', () => {
  expect(
    // @ts-expect-error Catch-all arrays can contain nullish items at runtime.
    Link.resolveHref({ pathname: '/docs/[...rest]', params: { rest: ['a', null, 'b', undefined] } })
  ).toBe('/docs/a//b/');
});

it('appends the fragment after the query parameters', () => {
  expect(Link.resolveHref({ pathname: '/guide', params: { '#': 'install', lang: 'en' } })).toBe(
    '/guide?lang=en#install'
  );
});

it('encodes the fragment value', () => {
  expect(Link.resolveHref({ pathname: '/guide', params: { '#': 'a%20b' } })).toBe('/guide#a%2520b');
});

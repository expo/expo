import { Link } from '../Link';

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

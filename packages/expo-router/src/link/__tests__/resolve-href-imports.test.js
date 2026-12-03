import { Link as PackageLink } from 'expo-router';
import Link from 'expo-router/link';

it('resolves string and object hrefs through the package root Link export', () => {
  expect(PackageLink.resolveHref('/guide')).toBe('/guide');
  expect(PackageLink.resolveHref({ pathname: '/users/[id]', params: { id: '42' } })).toBe(
    '/users/42'
  );
});

it('resolves string and object hrefs through the Link subpath default export', () => {
  expect(Link.resolveHref('/guide')).toBe('/guide');
  expect(Link.resolveHref({ pathname: '/users/[id]', params: { id: '42' } })).toBe('/users/42');
});

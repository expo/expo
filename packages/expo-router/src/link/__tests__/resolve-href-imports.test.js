import { Link as PackageLink } from 'expo-router';
import Link from 'expo-router/link';

it('resolves string and object hrefs through both public Link exports', () => {
  expect(PackageLink.resolveHref('/guide')).toBe('/guide');
  expect(PackageLink.resolveHref({ pathname: '/users/[id]', params: { id: '42' } })).toBe(
    '/users/42'
  );

  expect(Link.resolveHref('/guide')).toBe('/guide');
  expect(Link.resolveHref({ pathname: '/users/[id]', params: { id: '42' } })).toBe('/users/42');
});

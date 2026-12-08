import type { NavigationRoute } from '~/types/common';

import {
  containsActiveRoute,
  getBreadcrumbTrail,
  getCanonicalUrl,
  getLatestVersionPath,
  isReferencePath,
} from './routes';

describe(isReferencePath, () => {
  it('returns true for unversioned pathname', () => {
    expect(isReferencePath('/versions/unversioned')).toBe(true);
  });

  it('returns true for sdk pathname', () => {
    expect(isReferencePath('/versions/latest/sdk/notifications')).toBe(true);
  });

  it('returns true for react-native pathname', () => {
    expect(isReferencePath('/versions/v44.0.0/react-native/stylesheet/')).toBe(true);
  });

  it('returns false for non-versioned pathname', () => {
    expect(isReferencePath('/build-reference/how-tos/')).toBe(false);
  });
});

describe(getCanonicalUrl, () => {
  it('points a versioned page at its counterpart in latest', () => {
    expect(getCanonicalUrl('/versions/v55.0.0/sdk/media-library-next')).toBe(
      'https://docs.expo.dev/versions/latest/sdk/media-library-next/'
    );
  });

  it('points a page under more at itself', () => {
    expect(getCanonicalUrl('/more/expo-cli')).toBe('https://docs.expo.dev/more/expo-cli/');
  });

  it('points a technical spec at itself', () => {
    expect(getCanonicalUrl('/technical-specs/expo-sfv-0')).toBe(
      'https://docs.expo.dev/technical-specs/expo-sfv-0/'
    );
  });

  it('points a general page at itself', () => {
    expect(getCanonicalUrl('/build-reference/how-tos')).toBe(
      'https://docs.expo.dev/build-reference/how-tos/'
    );
  });

  it('points the home page at the site root', () => {
    expect(getCanonicalUrl('/')).toBe('https://docs.expo.dev');
  });
});

describe(getLatestVersionPath, () => {
  const latestRoutes: NavigationRoute[] = [
    {
      type: 'section',
      name: 'Expo SDK',
      href: '',
      children: [
        { type: 'page', name: 'Notifications', href: '/versions/latest/sdk/notifications' },
        {
          type: 'group',
          name: 'Expo UI',
          href: '',
          children: [
            {
              type: 'page',
              name: 'Jetpack Compose',
              href: '/versions/latest/sdk/ui/jetpack-compose',
              isIndex: true,
            },
            { type: 'page', name: 'Box', href: '/versions/latest/sdk/ui/jetpack-compose/box' },
          ],
        },
      ],
    },
  ];

  it('maps the pathname to latest when that page exists', () => {
    expect(getLatestVersionPath(latestRoutes, '/versions/unversioned/sdk/notifications')).toBe(
      '/versions/latest/sdk/notifications'
    );
  });

  it('returns undefined when the page is missing from latest', () => {
    expect(
      getLatestVersionPath(latestRoutes, '/versions/unversioned/sdk/ui/jetpack-compose/image')
    ).toBeUndefined();
  });

  it('does not match a section index for a missing child page', () => {
    expect(
      getLatestVersionPath(latestRoutes, '/versions/unversioned/sdk/ui/jetpack-compose/image/')
    ).toBeUndefined();
  });

  it('ignores a trailing slash on the pathname', () => {
    expect(
      getLatestVersionPath(latestRoutes, '/versions/unversioned/sdk/ui/jetpack-compose/box/')
    ).toBe('/versions/latest/sdk/ui/jetpack-compose/box');
  });

  it('skips null entries in route arrays', () => {
    const routes = [
      null,
      { type: 'page', name: 'Box', href: '/versions/latest/sdk/ui/jetpack-compose/box' },
    ] as unknown as NavigationRoute[];

    expect(getLatestVersionPath(routes, '/versions/unversioned/sdk/ui/jetpack-compose/box')).toBe(
      '/versions/latest/sdk/ui/jetpack-compose/box'
    );
  });
});

describe(getBreadcrumbTrail, () => {
  const mockRoutes: NavigationRoute[] = [
    {
      type: 'section',
      name: 'Develop',
      href: '',
      children: [
        { type: 'page', name: 'Tools', href: '/develop/tools' },
        {
          type: 'group',
          name: 'User interface',
          href: '',
          children: [
            { type: 'page', name: 'Fonts', href: '/develop/user-interface/fonts' },
            { type: 'page', name: 'Assets', href: '/develop/user-interface/assets' },
          ],
        },
      ],
    },
    {
      type: 'section',
      name: 'Deploy',
      href: '',
      children: [{ type: 'page', name: 'Build project', href: '/deploy/build-project' }],
    },
  ];

  it('returns empty array for pathname not in routes', () => {
    expect(getBreadcrumbTrail(mockRoutes, '/nonexistent')).toEqual([]);
  });

  it('returns 2-item trail for page directly under a section', () => {
    const trail = getBreadcrumbTrail(mockRoutes, '/develop/tools');

    expect(trail).toEqual([
      { name: 'Develop', url: 'https://docs.expo.dev/develop/tools/' },
      { name: 'Tools' },
    ]);
  });

  it('returns 3-item trail for page nested in a group', () => {
    const trail = getBreadcrumbTrail(mockRoutes, '/develop/user-interface/fonts');

    expect(trail).toEqual([
      { name: 'Develop', url: 'https://docs.expo.dev/develop/tools/' },
      { name: 'User interface', url: 'https://docs.expo.dev/develop/user-interface/fonts/' },
      { name: 'Fonts' },
    ]);
  });

  it('last item has no url', () => {
    const trail = getBreadcrumbTrail(mockRoutes, '/deploy/build-project');

    expect(trail.at(-1)).toEqual({ name: 'Build project' });
    expect(trail.at(-1)).not.toHaveProperty('url');
  });

  it('uses sidebarTitle over name when available', () => {
    const routes: NavigationRoute[] = [
      {
        type: 'section',
        name: 'Section',
        href: '',
        children: [
          {
            type: 'page',
            name: 'Long Page Name',
            sidebarTitle: 'Short',
            href: '/section/page',
          },
        ],
      },
    ];

    const trail = getBreadcrumbTrail(routes, '/section/page');
    expect(trail.at(-1)!.name).toBe('Short');
  });

  it('skips hidden nodes', () => {
    const routes: NavigationRoute[] = [
      {
        type: 'section',
        name: 'Section',
        href: '',
        children: [
          { type: 'page', name: 'Hidden', href: '/section/hidden', hidden: true },
          { type: 'page', name: 'Visible', href: '/section/visible' },
        ],
      },
    ];

    expect(getBreadcrumbTrail(routes, '/section/hidden')).toEqual([]);
    expect(getBreadcrumbTrail(routes, '/section/visible')).toHaveLength(2);
  });

  it('skips null entries in route arrays', () => {
    const routes = [
      null,
      {
        type: 'section',
        name: 'Section',
        href: '',
        children: [{ type: 'page', name: 'Page', href: '/section/page' }],
      },
    ] as unknown as NavigationRoute[];

    const trail = getBreadcrumbTrail(routes, '/section/page');
    expect(trail).toEqual([
      { name: 'Section', url: 'https://docs.expo.dev/section/page/' },
      { name: 'Page' },
    ]);
  });

  it('filters out empty-name ancestors', () => {
    const routes: NavigationRoute[] = [
      {
        type: 'section',
        name: '',
        href: '',
        children: [{ type: 'page', name: 'Overview', href: '/overview' }],
      },
    ];

    const trail = getBreadcrumbTrail(routes, '/overview');
    expect(trail).toEqual([{ name: 'Overview' }]);
  });

  it('uses the first page for sections without an index page', () => {
    const routes: NavigationRoute[] = [
      {
        type: 'section',
        name: 'App signing',
        href: '',
        children: [{ type: 'page', name: 'App credentials', href: '/app-signing/app-credentials' }],
      },
    ];

    const trail = getBreadcrumbTrail(routes, '/app-signing/app-credentials');
    expect(trail[0]).toEqual({
      name: 'App signing',
      url: 'https://docs.expo.dev/app-signing/app-credentials/',
    });
  });

  it('uses href directly for index page when deriving ancestor URL', () => {
    const routes: NavigationRoute[] = [
      {
        type: 'section',
        name: 'EAS',
        href: '',
        children: [
          {
            type: 'group',
            name: 'Environment variables',
            href: '',
            children: [
              {
                type: 'page',
                name: 'Overview',
                href: '/eas/environment-variables',
                isIndex: true,
              },
              { type: 'page', name: 'Manage', href: '/eas/environment-variables/manage' },
            ],
          },
        ],
      },
    ];

    const trail = getBreadcrumbTrail(routes, '/eas/environment-variables/manage');
    expect(trail[1]).toEqual({
      name: 'Environment variables',
      url: 'https://docs.expo.dev/eas/environment-variables/',
    });
  });
});

describe(containsActiveRoute, () => {
  const section: NavigationRoute = {
    type: 'section',
    name: 'Integrations',
    href: '',
    children: [
      { type: 'page', name: 'Overview', href: '/guides/integrations' },
      {
        type: 'group',
        name: 'Analytics and error reports',
        href: '',
        children: [
          {
            type: 'group',
            name: 'Using PostHog',
            href: '',
            children: [
              {
                type: 'group',
                name: 'Advanced',
                href: '',
                children: [
                  { type: 'page', name: 'Recipes', href: '/guides/using-posthog/recipes' },
                ],
              },
            ],
          },
        ],
      },
    ],
  };

  it('matches a direct child page and rejects unrelated paths', () => {
    expect(containsActiveRoute(section, '/guides/integrations/', '/guides/integrations')).toBe(
      true
    );
    expect(containsActiveRoute(section, '/router/introduction/', '/router/introduction')).toBe(
      false
    );
  });

  it('matches a page inside nested groups at any depth', () => {
    expect(
      containsActiveRoute(
        section,
        '/guides/using-posthog/recipes/',
        '/guides/using-posthog/recipes'
      )
    ).toBe(true);
  });

  it('matches versioned paths against latest routes', () => {
    const sdkSection: NavigationRoute = {
      type: 'section',
      name: 'Expo SDK',
      href: '',
      children: [{ type: 'page', name: 'Camera', href: '/versions/latest/sdk/camera' }],
    };

    expect(
      containsActiveRoute(
        sdkSection,
        '/versions/v57.0.0/sdk/camera/',
        '/versions/v57.0.0/sdk/camera'
      )
    ).toBe(true);
  });

  it('skips null entries in children', () => {
    const routeWithNull = {
      type: 'section',
      name: 'Section',
      href: '',
      children: [null, { type: 'page', name: 'Page', href: '/section/page' }],
    } as unknown as NavigationRoute;

    expect(containsActiveRoute(routeWithNull, '/section/page/', '/section/page')).toBe(true);
    expect(containsActiveRoute(routeWithNull, '/other/', '/other')).toBe(false);
  });
});

import {
  buildLocalePath,
  getJapaneseSectionTitle,
  getCanonicalPath,
  getJapaneseSidebarTitle,
  hasJapaneseTranslation,
  type SupportedLocale,
} from '~/common/i18n';
import * as Utilities from '~/common/utilities';
import { stripVersionFromPath } from '~/common/utilities';
import { PageApiVersionContextType } from '~/providers/page-api-version';
import navigation from '~/public/static/constants/navigation.json' with { type: 'json' };
import { NavigationRoute, NavigationRouteWithSection } from '~/types/common';

if (import.meta.webpackHot) {
  import.meta.webpackHot.decline('~/public/static/constants/navigation.json');
}

export const getRoutes = (
  path: string,
  version: PageApiVersionContextType['version']
): NavigationRoute[] => {
  if (isReferencePath(path)) {
    return (navigation.reference as Record<string, unknown>)[version] as NavigationRoute[];
  } else {
    return navigation[getPageSection(path)] as NavigationRoute[];
  }
};

export const isArchivePath = (path: string) => {
  return Utilities.pathStartsWith('archive', getCanonicalPath(path));
};

export const isInternalPath = (path: string) => {
  return Utilities.pathStartsWith('internal', getCanonicalPath(path));
};

export const isVersionedPath = (path: string) => {
  return Utilities.pathStartsWith('versions', getCanonicalPath(path));
};

export const isReferencePath = (path: string) => {
  const canonical = getCanonicalPath(path);
  return navigation.referenceDirectories.some(name => Utilities.pathStartsWith(name, canonical));
};

export const isHomePath = (path: string) => {
  const canonical = getCanonicalPath(path);
  return navigation.homeDirectories.some(name => Utilities.pathStartsWith(name, canonical));
};

export const isGeneralPath = (path: string) => {
  const canonical = getCanonicalPath(path);
  return navigation.generalDirectories.some(name => Utilities.pathStartsWith(name, canonical));
};

export const isFeaturePreviewPath = (path: string) => {
  const canonical = getCanonicalPath(path);
  return navigation.featurePreview.some(name => Utilities.pathStartsWith(name, canonical));
};

export const isPreviewPath = (path: string) => {
  const canonical = getCanonicalPath(path);
  return navigation.previewDirectories.some(name => Utilities.pathStartsWith(name, canonical));
};

export const isLearnPath = (path: string) => {
  const canonical = getCanonicalPath(path);
  return navigation.learnDirectories.some(name => Utilities.pathStartsWith(name, canonical));
};

export const isEasPath = (path: string) => {
  const canonical = getCanonicalPath(path);
  return navigation.easDirectories.some(name => Utilities.pathStartsWith(name, canonical));
};

export const getPageSection = (path: string) => {
  if (isReferencePath(path)) {
    return 'reference';
  } else if (isGeneralPath(path)) {
    return 'general';
  } else if (isFeaturePreviewPath(path)) {
    return 'featurePreview';
  } else if (isPreviewPath(path)) {
    return 'preview';
  } else if (isArchivePath(path)) {
    return 'archive';
  } else if (isLearnPath(path)) {
    return 'learn';
  } else if (isHomePath(path)) {
    return 'home';
  } else if (isEasPath(path)) {
    return 'eas';
  }

  return 'home';
};

export const getCanonicalUrl = (path: string) => {
  if (isVersionedPath(path)) {
    return `https://docs.expo.dev${Utilities.replaceVersionInUrl(path, 'latest')}/`;
  } else if (path !== `/`) {
    return `https://docs.expo.dev${path}/`;
  } else {
    return `https://docs.expo.dev`;
  }
};

function collectPageHrefs(routes: NavigationRoute[], acc: Set<string>) {
  for (const route of routes) {
    if (!route) {
      continue;
    }
    if (route.type === 'page' && route.href) {
      acc.add(route.href);
    }
    if (route.children) {
      collectPageHrefs(route.children, acc);
    }
  }
}

/**
 * Resolve the path shown in the banner on unversioned pages. Returns undefined when the page has no
 * counterpart in `latest`, which is the case for pages added after an SDK cut.
 */
export function getLatestVersionPath(routes: NavigationRoute[], pathname: string) {
  const path = pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  const latestPath = Utilities.replaceVersionInUrl(path, 'latest');
  const pages = new Set<string>();
  collectPageHrefs(routes, pages);

  return pages.has(latestPath) ? latestPath : undefined;
}

export const getMarkdownPath = (asPath: string) => {
  const path = asPath.split('?')[0].split('#')[0];
  if (path === '' || path === '/') {
    return '/index.md';
  }
  const stripped = path.endsWith('/') ? path.slice(0, -1) : path;
  return stripped + '.md';
};

export const isRouteActive = (
  info?: NavigationRoute | NavigationRouteWithSection,
  asPath?: string,
  pathname?: string
) => {
  // Special case for root url
  if (info?.name === 'Introduction') {
    if (asPath?.match(/\/versions\/[\w.]+\/$/) || asPath === '/versions/latest/') {
      return true;
    }
  }

  const linkUrl = stripVersionFromPath(info?.as ?? info?.href);
  return linkUrl === stripVersionFromPath(pathname) || linkUrl === stripVersionFromPath(asPath);
};

export const listsActivePage = (route: NavigationRoute, asPath?: string, pathname?: string) =>
  (route.children ?? []).some(
    child => child.type === 'page' && isRouteActive(child, asPath, pathname)
  );

export const containsActiveRoute = (
  route: NavigationRoute,
  asPath?: string,
  pathname?: string
): boolean =>
  listsActivePage(route, asPath, pathname) ||
  (route.children ?? []).some(child => containsActiveRoute(child, asPath, pathname));

const DOCS_ROOT = 'https://docs.expo.dev';

function getPageUrl(href: string) {
  return `${DOCS_ROOT}${href}/`;
}

function collectVisiblePages(nodes: NavigationRoute[] = [], pages: NavigationRoute[] = []) {
  for (const node of nodes) {
    if (!node || node.hidden) {
      continue;
    }
    if (node.type === 'page' && node.href) {
      pages.push(node);
    }
    collectVisiblePages(node.children, pages);
  }
  return pages;
}

function getAncestorUrl(node: NavigationRoute): string {
  const pages = collectVisiblePages(node.children);
  const page = pages.find(child => child.isIndex) ?? pages[0];
  return page ? getPageUrl(page.href) : DOCS_ROOT;
}

export function getBreadcrumbTrail(
  routes: NavigationRoute[],
  pathname: string
): { name: string; url?: string }[] {
  const trail: { name: string; node: NavigationRoute }[] = [];

  function search(nodes: NavigationRoute[] | NavigationRouteWithSection[]): boolean {
    for (const node of nodes) {
      if (!node || node.hidden) {
        continue;
      }

      if (node.type === 'page') {
        if (node.href === pathname) {
          trail.push({ name: node.sidebarTitle ?? node.name, node });
          return true;
        }
      } else if (node.children) {
        trail.push({ name: node.sidebarTitle ?? node.name, node });
        if (search(node.children)) {
          return true;
        }
        trail.pop();
      }
    }
    return false;
  }

  search(routes);

  return trail
    .filter(item => item.name !== '')
    .map((item, index, filtered) => {
      const isLast = index === filtered.length - 1;
      if (isLast) {
        return { name: item.name };
      }

      const url =
        item.node.type === 'page' ? getPageUrl(item.node.href) : getAncestorUrl(item.node);

      return { name: item.name, url };
    });
}

function isInternalHref(href?: string) {
  if (!href) {
    return false;
  }
  if (href.startsWith('http://') || href.startsWith('https://') || href.startsWith('//')) {
    return false;
  }
  return href.startsWith('/');
}

export function localizeRoutes<T extends NavigationRoute | NavigationRouteWithSection>(
  routes: T[],
  locale: SupportedLocale
): T[] {
  if (locale === 'en') {
    return routes;
  }
  return routes.map(route => localizeRoute(route, locale));
}

function localizeRoute<T extends NavigationRoute | NavigationRouteWithSection>(
  route: T,
  locale: SupportedLocale
): T {
  const next: T = { ...route };
  if (isInternalHref(next.href) && hasJapaneseTranslation(next.href)) {
    next.href = buildLocalePath(next.href, locale);
  }
  if (isInternalHref(next.as) && hasJapaneseTranslation(next.as as string)) {
    next.as = buildLocalePath(next.as as string, locale);
  }
  if (locale === 'ja' && next.type === 'page' && route.href) {
    const translatedTitle = getJapaneseSidebarTitle(route.href);
    if (translatedTitle) {
      next.name = translatedTitle;
      next.sidebarTitle = translatedTitle;
    }
  }
  if (locale === 'ja' && next.type !== 'page' && route.name) {
    const translatedSection = getJapaneseSectionTitle(route.name);
    if (translatedSection) {
      next.sidebarTitle = translatedSection;
    }
  }
  if (next.children) {
    next.children = next.children.map(child => localizeRoute(child, locale));
  }
  return next;
}

export function appendSectionToRoute(route?: NavigationRouteWithSection) {
  if (route?.children) {
    const sectionName = route.sidebarTitle ?? route.name;
    return route.children.map((entry: NavigationRouteWithSection) =>
      route.type !== 'page'
        ? Object.assign(entry, {
            section: route.section ? `${route.section} - ${sectionName}` : sectionName,
          })
        : route
    );
  }
  return route;
}

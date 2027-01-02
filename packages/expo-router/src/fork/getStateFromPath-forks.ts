import { matchGroupName, stripGroupSegmentsFromPath } from '../matchers';
import type { InitialState } from '../react-navigation/native';
import { escapeStringRegexp as escape } from '../utils/escapeStringRegexp';
import { parseUrlUsingCustomBase } from '../utils/url';
import type { InitialRouteConfig, Options, ParsedRoute, RouteConfig } from './getStateFromPath';

export type ExpoOptions = {
  previousSegments?: string[];
};

export type ExpoRouteConfig = {
  type: 'static' | 'dynamic' | 'layout';
  userReadableName: string;
  isIndex: boolean;
  isInitial?: boolean;
  hasChildren: boolean;
  expandedRouteNames: string[];
  parts: string[];
  staticPartCount: number;
};

/**
 * In Expo Router, the params are available at all levels of the routing config
 * @param routes
 * @returns
 */
export function populateParams(routes?: ParsedRoute[], params?: Record<string, any>) {
  if (!routes || !params || Object.keys(params).length === 0) return;

  for (const route of routes) {
    route.params = { ...params, ...route.params };
  }

  return routes;
}

export function safelyDecodeURIComponent(str: string) {
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

interface UrlWithReactNavigationConcessions {
  path: string;
  nonstandardPathname: string;
  hash: string;
  pathWithoutGroups: string;
}

export function getUrlWithReactNavigationConcessions(
  path: string,
  baseUrl: string | undefined = process.env.EXPO_BASE_URL
): UrlWithReactNavigationConcessions {
  const pathWithoutGroups = stripGroupSegmentsFromPath(stripBaseUrl(path, baseUrl));

  let pathname = '';
  let hash = '';
  try {
    const parsed = parseUrlUsingCustomBase(path);
    pathname = parsed.pathname;
    hash = parsed.hash;
  } catch {
    // Do nothing with invalid URLs.
  }

  const withoutBaseUrl = stripBaseUrl(pathname, baseUrl);
  return {
    path,
    // Make sure there is a trailing slash
    // The slashes are at the end, not the beginning
    nonstandardPathname: withoutBaseUrl.replace(/^\/+/g, '').replace(/\/+$/g, '') + '/',
    hash,
    pathWithoutGroups,
  };
}

export function createConfig(
  screen: string,
  pattern: string,
  routeNames: string[],
  config: Record<string, any> = {}
): Omit<ExpoRouteConfig, 'isInitial'> {
  const parts: string[] = [];
  let isDynamic = false;
  const isIndex = screen === 'index' || screen.endsWith('/index');
  let staticPartCount = 0;

  for (const part of pattern.split('/')) {
    if (part) {
      // If any part is dynamic, then the route is dynamic
      const isDynamicPart =
        part.startsWith(':') || part.startsWith('*') || part.includes('*not-found');

      isDynamic ||= isDynamicPart;

      if (!matchGroupName(part)) {
        parts.push(part);

        if (!isDynamicPart) {
          staticPartCount++;
        }
      }
    }
  }

  const hasChildren = config.screens ? !!Object.keys(config.screens)?.length : false;
  const type = hasChildren ? 'layout' : isDynamic ? 'dynamic' : 'static';

  if (isIndex) {
    parts.push('index');
    staticPartCount++;
  }

  return {
    type,
    isIndex,
    hasChildren,
    parts,
    staticPartCount,
    userReadableName: [...routeNames.slice(0, -1), config.path || screen].join('/'),
    // Don't include the __root route name
    expandedRouteNames: routeNames.slice(1).flatMap((name) => {
      return name.split('/');
    }),
  };
}

export function assertScreens(options?: Options<object>): asserts options is Options<object> {
  if (!options?.screens) {
    throw Error("You must pass a 'screens' object to 'getStateFromPath' to generate a path.");
  }
}

export function configRegExp(config: RouteConfig) {
  return config.pattern
    ? new RegExp(`^(${config.pattern.split('/').map(formatRegexPattern).join('')})$`)
    : undefined;
}

export function isDynamicPart(p: string) {
  return p.length > 1 && (p.startsWith(':') || p.startsWith('*'));
}

export function replacePart(p: string) {
  return p.replace(/^[:*]/, '').replace(/\?$/, '');
}

export function decodeWildcardParam(value: string) {
  const segments = value.split('/').filter(Boolean);
  try {
    return segments.map((segment) => decodeURIComponent(segment));
  } catch {
    return segments;
  }
}

export function getParamValue(p: string, value: string | undefined) {
  if (value === undefined) {
    return undefined;
  }
  if (p.startsWith('*')) {
    const values = decodeWildcardParam(value);
    return values.length === 0 && p.endsWith('?') ? undefined : values;
  }
  return safelyDecodeURIComponent(value);
}

function formatRegexPattern(it: string): string {
  // Allow spaces in file path names.
  it = it.replace(/ /g, '%20');

  if (it.startsWith(':')) {
    // TODO: Remove unused match group
    return `(([^/]+\\/)${it.endsWith('?') ? '?' : ''})`;
  } else if (it.startsWith('*')) {
    return `((.*\\/)${it.endsWith('?') ? '?' : ''})`;
  }

  // Strip groups from the matcher
  if (matchGroupName(it) != null) {
    // Groups are optional segments
    // this enables us to match `/bar` and `/(foo)/bar` for the same route
    // NOTE(EvanBacon): Ignore this match in the regex to avoid capturing the group
    return `(?:${escape(it)}\\/)?`;
  }

  return escape(it) + `\\/`;
}

export function spreadParamsAcrossAllStates(state: InitialState, params?: Record<string, any>) {
  while (state) {
    // TODO(@kitten): Investigate why this is read-only or whether this function cal is used / is this dead code?
    const route: any = state.routes[0]!;
    route.params = Object.assign({}, route.params, params);
  }
}

export function stripBaseUrl(
  path: string,
  baseUrl: string | undefined = process.env.EXPO_BASE_URL
) {
  if (process.env.NODE_ENV !== 'development') {
    const baseUrlWithoutTrailingSlashes = baseUrl?.replace(/\/+$/, '');
    if (baseUrlWithoutTrailingSlashes) {
      // For the base URL `/m`: /^\/?\/m(?=[/?#]|$)/
      const baseUrlRegexp = new RegExp(`^\\/?${escape(baseUrlWithoutTrailingSlashes)}(?=[/?#]|$)`);
      return path.replace(/^\/+/g, '/').replace(baseUrlRegexp, '');
    }
  }
  return path;
}

export function matchForEmptyPath(configs: RouteConfig[]) {
  // We need to add special handling of empty path so navigation to empty path also works
  // When handling empty path, we should only look at the root level config

  // NOTE(EvanBacon): We only care about matching leaf nodes.
  const leafNodes = configs
    .filter((config) => !config.hasChildren)
    .map((value) => {
      return {
        ...value,
        // Collapse all levels of group segments before testing.
        // This enables `app/(one)/(two)/index.js` to be matched.
        path: stripGroupSegmentsFromPath(value.path),
      };
    });

  const match =
    leafNodes.find(
      (config) =>
        // NOTE(EvanBacon): Test leaf node index routes that either don't have a regex or match an empty string.
        config.path === '' && (!config.regex || config.regex.test(''))
    ) ??
    leafNodes.find(
      (config) =>
        // NOTE(EvanBacon): Test leaf node dynamic routes that match an empty string.
        config.path.startsWith(':') && config.regex!.test('')
    ) ??
    // NOTE(EvanBacon): Test leaf node deep dynamic routes that match a slash.
    // This should be done last to enable dynamic routes having a higher priority.
    leafNodes.find((config) => config.path.startsWith('*') && config.regex!.test('/'));

  return match;
}

export function appendIsInitial(initialRoutes: InitialRouteConfig[]) {
  const resolvedInitialPatterns = initialRoutes.map((route) =>
    joinPaths(...route.parentScreens, route.initialRouteName)
  );

  return function (config: RouteConfig) {
    // TODO(EvanBacon): Probably a safer way to do this
    // Mark initial routes to give them potential priority over other routes that match.
    config.isInitial = resolvedInitialPatterns.includes(config.routeNames.join('/'));
    return config;
  };
}

const joinPaths = (...paths: string[]): string =>
  ([] as string[])
    .concat(...paths.map((p) => p.split('/')))
    .filter(Boolean)
    .join('/');

export function getRouteConfigSorter(previousSegments: string[] = []) {
  return function sortConfigs(a: RouteConfig, b: RouteConfig) {
    // Sort config so that:
    // - the most exhaustive ones are always at the beginning
    // - patterns with wildcard are always at the end

    // If 2 patterns are same, move the one with less route names up
    // This is an error state, so it's only useful for consistent error messages
    if (a.pattern === b.pattern) {
      return b.routeNames.join('>').localeCompare(a.routeNames.join('>'));
    }

    /*
     * If one of the patterns starts with the other, it is earlier in the config sorting.
     * However, configs are a mix of route configs and layout configs
     * e.g There will be a config for `/(group)`, but maybe there isn't a `/(group)/index.tsx`
     *
     * This is because you can navigate to a directory and its navigator will determine the route
     * These routes should be later in the config sorting, as their patterns are very open
     * and will prevent routes from being matched
     *
     * Therefore before we compare segment parts, we force these layout configs later in the sorting
     *
     * NOTE(marklawlor): Is this a feature we want? I'm unsure if this is a gimmick or a feature.
     */
    // Only layouts. A leaf such as `settings/wallets/:id` starts with the text
    // of `settings/wallet`, and applying this rule there makes the ordering
    // non-transitive across shared-route copies.
    if (b.hasChildren && a.pattern.startsWith(b.pattern) && !b.isIndex) {
      return -1;
    }

    if (a.hasChildren && b.pattern.startsWith(a.pattern) && !a.isIndex) {
      return 1;
    }

    /*
     * Static routes should always be higher than dynamic and layout routes.
     */
    if (a.type === 'static' && b.type !== 'static') {
      return -1;
    } else if (a.type !== 'static' && b.type === 'static') {
      return 1;
    }

    /*
     * If the routes have any static segments, the one the most static segments should be higher
     */
    if (a.staticPartCount !== b.staticPartCount) {
      return b.staticPartCount - a.staticPartCount;
    }

    /*
     * If both are static/dynamic or a layout file, then we check group similarity
     */
    const similarToPreviousA = previousSegments.filter((value, index) => {
      return value === a.expandedRouteNames[index] && value.startsWith('(') && value.endsWith(')');
    });

    const similarToPreviousB = previousSegments.filter((value, index) => {
      return value === b.expandedRouteNames[index] && value.startsWith('(') && value.endsWith(')');
    });

    if (
      (similarToPreviousA.length > 0 || similarToPreviousB.length > 0) &&
      similarToPreviousA.length !== similarToPreviousB.length
    ) {
      // One matches more than the other, so pick the one that matches more
      return similarToPreviousB.length - similarToPreviousA.length;
    }

    /*
     * If there is not difference in similarity, then each non-group segment is compared against each other
     */
    for (let i = 0; i < Math.max(a.parts.length, b.parts.length); i++) {
      const aParts = a.parts[i]!;
      const bParts = b.parts[i]!;
      // if b is longer, b get higher priority
      if (a.parts[i] == null) {
        return 1;
      }
      // if a is longer, a get higher priority
      if (b.parts[i] == null) {
        return -1;
      }

      const aWildCard = aParts.startsWith('*');
      const bWildCard = bParts.startsWith('*');
      // if both are wildcard we compare next component
      if (aWildCard && bWildCard) {
        const aNotFound = aParts.match(/^[*]not-found$/);
        const bNotFound = bParts.match(/^[*]not-found$/);

        if (aNotFound && bNotFound) {
          continue;
        } else if (aNotFound) {
          return 1;
        } else if (bNotFound) {
          return -1;
        }
        continue;
      }
      // if only a is wild card, b get higher priority
      if (aWildCard) {
        return 1;
      }
      // if only b is wild card, a get higher priority
      if (bWildCard) {
        return -1;
      }

      const aSlug = aParts.startsWith(':');
      const bSlug = bParts.startsWith(':');
      // if both are wildcard we compare next component
      if (aSlug && bSlug) {
        const aNotFound = aParts.match(/^[*]not-found$/);
        const bNotFound = bParts.match(/^[*]not-found$/);

        if (aNotFound && bNotFound) {
          continue;
        } else if (aNotFound) {
          return 1;
        } else if (bNotFound) {
          return -1;
        }

        continue;
      }
      // if only a is wild card, b get higher priority
      if (aSlug) {
        return 1;
      }
      // if only b is wild card, a get higher priority
      if (bSlug) {
        return -1;
      }
    }

    /*
     * Both configs are identical in specificity and segments count/type
     * Try and sort by initial instead.
     *
     * TODO: We don't differentiate between the default initialRoute and group specific default routes
     *
     * const unstable_settings = {
     *   "group": {
     *     initialRouteName: "article"
     *  }
     * }
     *
     * "article" will be ranked higher because its an initialRoute for a group - even if not your not currently in
     * that group. The current work around is to ways provide initialRouteName for all groups
     */
    if (a.isInitial && !b.isInitial) {
      return -1;
    } else if (!a.isInitial && b.isInitial) {
      return 1;
    }

    return b.parts.length - a.parts.length;
  };
}

function firstMatchUsesGroup(path: string, configs: RouteConfig[]) {
  for (const config of configs) {
    const match = config.regex?.exec(path);
    if (!match) {
      continue;
    }

    let lengthWithoutGroups = 0;
    let captureIndex = 2;
    for (const segment of config.pattern.split('/')) {
      if (segment.startsWith(':') || segment.startsWith('*')) {
        // Each dynamic segment has two captures. The first includes the trailing slash.
        lengthWithoutGroups += match[captureIndex]?.length ?? 0;
        captureIndex += 2;
      } else if (matchGroupName(segment) == null) {
        lengthWithoutGroups += segment.replace(/ /g, '%20').length + 1;
      }
    }

    return lengthWithoutGroups < path.length;
  }

  return false;
}

export function sortGroupedRouteCopies(path: string, configs: RouteConfig[]) {
  // A catch-all can also match an explicit group as a parameter in another copy.
  if (
    path.split('/').some((segment) => segment.startsWith('(') && segment.endsWith(')')) &&
    firstMatchUsesGroup(path, configs)
  ) {
    return;
  }

  const slotsByRoute = new Map<string, number[]>();

  configs.forEach((config, index) => {
    if (!config.pattern.includes('(')) {
      return;
    }

    const pattern = config.pattern
      .split('/')
      .map((part) => (!isDynamicPart(part) && matchGroupName(part) ? '' : part));
    if (!pattern.includes('')) {
      return;
    }

    const key = JSON.stringify([pattern, config.type, config.isIndex, config.isInitial]);
    const slots = slotsByRoute.get(key);
    if (slots) {
      slots.push(index);
    } else {
      slotsByRoute.set(key, [index]);
    }
  });

  // Reuse each route's slots to preserve its priority relative to unrelated matches.
  for (const slots of slotsByRoute.values()) {
    if (slots.length < 2) {
      continue;
    }

    const copies = slots.map((slot) => configs[slot]!);
    copies.sort((a, b) => (a.pattern < b.pattern ? -1 : a.pattern > b.pattern ? 1 : 0));
    slots.forEach((slot, index) => {
      configs[slot] = copies[index]!;
    });
  }
}

export function parseQueryParams(
  path: string,
  route: ParsedRoute,
  parseConfig?: Record<string, (value: string) => any>,
  hash?: string
) {
  const searchParams = parseUrlUsingCustomBase(path).searchParams;
  const params: Record<string, string | string[]> = Object.create(null);

  if (hash) {
    params['#'] = hash.slice(1);
  }

  for (const name of searchParams.keys()) {
    if (route.params?.[name]) {
      if (process.env.NODE_ENV !== 'production') {
        console.warn(
          `Route '/${route.name}' with param '${name}' was specified both in the path and as a param, removing from path`
        );
      }
    } else {
      const values = parseConfig?.hasOwnProperty(name)
        ? searchParams.getAll(name).map((value) => parseConfig[name]!(value))
        : searchParams.getAll(name);

      // searchParams.getAll returns an array.
      // if we only have a single value, and its not an array param, we need to extract the value
      params[name] = values.length === 1 ? values[0] : values;
    }
  }

  return Object.keys(params).length ? params : undefined;
}

export function cleanPath(path: string) {
  path = path
    .replace(/\/+/g, '/') // Replace multiple slash (//) with single ones
    .replace(/^\//, '') // Remove extra leading slash
    .replace(/[?#].*$/, ''); // Leave the query and fragment for the caller to handle

  // Make sure there is a trailing slash
  return path.endsWith('/') ? path : `${path}/`;
}

export function routePatternToRegex(pattern: string) {
  return new RegExp(
    `^(${pattern
      .split('/')
      .map((it) => {
        if (it.startsWith('(') && it.endsWith(')')) {
          return `${it}?`;
        } else if (it.startsWith(':')) {
          return `(([^/]+\\/)${it.endsWith('?') ? '?' : ''})`;
        }

        return `${it === '*' ? '.*' : escape(it)}\\/`;
      })
      .join('')})`
  );
}

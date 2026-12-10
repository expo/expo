import type { InitialRouteConfig, Options, ResultState, RouteConfig } from './getStateFromPath';
import { getRouteConfigSorter } from './getStateFromPath-forks';
import { getStateFromConfigResources } from './getStateFromPathCore';

export type CompiledPathConfig = {
  initialRoutes: InitialRouteConfig[];
  configs: (Omit<RouteConfig, 'regex' | 'parse'> & { regexSource?: string })[];
};

const resolvedPathConfigs = new WeakMap<CompiledPathConfig, RouteConfig[]>();

export function getStateFromCompiledPath<ParamList extends object>(
  path: string,
  options: Options<ParamList>,
  compiled: CompiledPathConfig,
  segments?: string[]
): ResultState | undefined {
  let normalized = resolvedPathConfigs.get(compiled);
  if (!normalized) {
    normalized = compiled.configs.map(({ regexSource, ...config }) => ({
      ...config,
      regex: regexSource ? new RegExp(regexSource) : undefined,
    }));
    resolvedPathConfigs.set(compiled, normalized);
  }

  // Group ordering is local to the request and the originating screen.
  const configs = segments?.length
    ? [...normalized].sort(getRouteConfigSorter(segments))
    : normalized;
  return getStateFromConfigResources(path, options, segments, {
    initialRoutes: compiled.initialRoutes,
    configs,
    configWithRegexes: segments === undefined ? [...configs] : configs,
  });
}

import { getNavigationConfig } from '../getLinkingConfig';
import { getRoutes } from '../getRoutes';
import { compileRouteGraph, hydrateRouteGraph } from '../internal/compiled-routing';
import { inMemoryContext } from '../testing-library/context-stubs';
import type { RequireContext } from '../types';

it('hydrates group routes from serialized metadata without enumerating or loading route files', () => {
  const component = () => null;
  const fixtures = inMemoryContext({
    '(one,two)/_layout': component,
    '(one,two)/item/[id]': { default: component },
    '+not-found': component,
  });
  const keys = jest.fn(fixtures.keys);
  const loadRoute = jest.fn(fixtures);
  // The mock implements the callable Metro context and its metadata.
  const context = Object.assign(loadRoute, {
    keys,
    resolve: (key: string) => key,
    id: 'test',
  }) as RequireContext;
  const graph = getRoutes(context, {
    platform: 'web',
    skipGenerated: true,
    ignoreEntryPoints: true,
    preserveRedirectAndRewrites: true,
  })!;
  const options = { sitemap: true, notFound: true };
  const compiled = JSON.parse(JSON.stringify(compileRouteGraph(graph, options)));
  const initialLinking = getNavigationConfig(graph, true, options);
  keys.mockClear();

  const hydrated = hydrateRouteGraph(compiled.root, context);

  expect(keys).not.toHaveBeenCalled();
  expect(loadRoute).not.toHaveBeenCalled();
  expect(hydrated.children.map(({ route }) => route)).toEqual(['+not-found', '(one)', '(two)']);
  expect(
    hydrated.children.find(({ route }) => route === '(two)')?.children[0]?.loadRoute()
  ).toEqual({ default: component });
  expect(compiled.linking).toEqual(initialLinking);
  expect(getNavigationConfig(hydrated, true, options)).toEqual(initialLinking);
});

it('uses the module result from a split context when it is already available', () => {
  const fixture = { default: () => null };
  const context = inMemoryContext({ index: fixture });
  const graph = compileRouteGraph(getRoutes(context, { platform: 'web', skipGenerated: true })!, {
    sitemap: false,
    notFound: false,
  });
  const pending = Promise.resolve(fixture);
  const loadRoute = jest.fn().mockReturnValue(pending);
  const splitContext = Object.assign(loadRoute, context) as RequireContext;
  const [route] = hydrateRouteGraph(graph.root, splitContext).children;

  expect(route?.loadRoute()).toBe(pending);
  loadRoute.mockReturnValue(Object.assign(pending, { _result: fixture }));
  expect(route?.loadRoute()).toBe(fixture);
});

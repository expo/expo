import { getNavigationConfig } from '../getLinkingConfig';
import { getRoutes } from '../getRoutes';
import { compileRouteGraph, hydrateRouteGraph } from '../internal/compiled-routing';
import type { RequireContext } from '../types';

it('hydrates group routes from serialized metadata without enumerating or loading route files', () => {
  const modules = {
    './(one,two)/_layout.tsx': { default: () => null },
    './(one,two)/item/[id].tsx': { default: () => null },
    './+not-found.tsx': { default: () => null },
  };
  const context: RequireContext = Object.assign(
    jest.fn((key: string) => modules[key as keyof typeof modules]),
    { keys: jest.fn(() => Object.keys(modules)), resolve: (key: string) => key, id: 'test' }
  );
  const graph = getRoutes(context, {
    platform: 'web',
    skipGenerated: true,
    ignoreEntryPoints: true,
    preserveRedirectAndRewrites: true,
  })!;
  const options = { sitemap: true, notFound: true };
  const compiled = JSON.parse(JSON.stringify(compileRouteGraph(graph, options)));
  const initialLinking = getNavigationConfig(graph, true, options);
  const keys = jest.mocked(context.keys);
  keys.mockClear();

  const hydrated = hydrateRouteGraph(compiled.root, context);

  expect(keys).not.toHaveBeenCalled();
  expect(context).not.toHaveBeenCalled();
  expect(hydrated.children.map(({ route }) => route)).toEqual(['+not-found', '(one)', '(two)']);
  expect(hydrated.children.find(({ route }) => route === '(two)')?.children[0]?.loadRoute()).toBe(
    modules['./(one,two)/item/[id].tsx']
  );
  expect(compiled.linking).toEqual(initialLinking);
  expect(getNavigationConfig(hydrated, true, options)).toEqual(initialLinking);
});

import { getStateFromCompiledPath } from '../fork/getStateFromCompiledPath';
import { getStateFromPath } from '../fork/getStateFromPath';
import { getRoutes } from '../getRoutes';
import { matchBrowserSlot } from '../internal/browser-slot-match';
import { compileRouteGraph } from '../internal/compiled-routing';
import { inMemoryContext } from '../testing-library/context-stubs';

function createGraph() {
  const layout = () => null;
  const context = inMemoryContext({
    _layout: layout,
    '(one,two)/_layout': layout,
    '(one,two)/items/[id]': () => null,
    'tabs/_layout': layout,
    'tabs/index': () => null,
  });
  const root = getRoutes(context, { platform: 'web', skipGenerated: true })!;
  return {
    ...compileRouteGraph(root, { sitemap: true, notFound: true }),
    browserSlot: {
      layouts: ['./_layout.js', './(one,two)/_layout.js'],
      pages: { './(one,two)/items/[id].js': { loader: true } },
    },
  };
}

it('matches a grouped dynamic route and keeps query and loader information', () => {
  const match = matchBrowserSlot(createGraph(), '/(two)/items/red%20blue?q=one&q=two#section');
  expect(match?.frames.map(({ node }) => node.route)).toEqual(['', '(two)', 'items/[id]']);
  expect(match?.frames.at(-1)?.loader).toBe(true);
  expect(match?.info.params.id).toBe('red blue');
  expect(match?.info.searchParams.getAll('q')).toEqual(['one', 'two']);
  expect(match?.info.pathnameWithParams).toContain('#section');
});

it('leaves unsupported routes and generated pages to the compatibility renderer', () => {
  const graph = createGraph();
  for (const path of ['/tabs', '/_sitemap', '/unknown']) {
    expect(matchBrowserSlot(graph, path)).toBeNull();
  }
});

it('preserves the normal matcher across repeated grouped and dynamic requests', () => {
  const graph = createGraph();
  const compiled = JSON.parse(JSON.stringify(graph.matcher));
  const urls: [string, string[] | undefined][] = [
    ['/(two)/items/red%20blue?q=one&q=two#section', undefined],
    ['/items/other', ['(two)']],
    ['/items/other', ['(one)']],
    ['/unknown', undefined],
    ['/items/other', undefined],
  ];
  for (const [url, segments] of urls) {
    expect(getStateFromCompiledPath(url, graph.linking, compiled, segments)).toEqual(
      getStateFromPath(url, graph.linking, segments)
    );
  }
});

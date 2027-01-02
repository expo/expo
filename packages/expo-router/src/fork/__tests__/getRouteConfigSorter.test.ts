import { getReactNavigationConfig } from '../../getReactNavigationConfig';
import { getRoutes } from '../../getRoutes';
import { inMemoryContext } from '../../testing-library/context-stubs';
import { getStateFromPath } from '../getStateFromPath';

// `settings/wallets/:id` starts with the text `settings/wallet`. The prefix
// rule used to apply to those leaves, so the comparator was not transitive
// and a link opened whichever group's copy happened to sort first.
const context = inMemoryContext({
  './_layout': () => null,
  './(tabs)/_layout': () => null,
  './(tabs)/(a,b)/_layout': () => null,
  './(tabs)/(a)/index': () => null,
  './(tabs)/(b)/b': () => null,
  './(tabs)/(a,b)/settings/wallet': () => null,
  './(tabs)/(a,b)/settings/wallets/[id]': () => null,
});

const routes = getRoutes(context, {
  platform: 'ios',
  skipGenerated: true,
  ignoreEntryPoints: true,
});

const options = {
  screens: { __root: { path: '', ...getReactNavigationConfig(routes, false) } },
};

type NavState = {
  routes: { name: string; state?: NavState }[];
};

function groupOf(state: NavState | undefined): string | undefined {
  for (let current = state; current; current = current.routes.at(-1)?.state) {
    const name = current.routes.at(-1)?.name;
    if (name === '(a)' || name === '(b)') return name;
  }
  return undefined;
}

function shuffledSort(seed: { value: number }) {
  const sort = Array.prototype.sort;
  Array.prototype.sort = function (compare) {
    const copy = Array.from(this);
    for (let i = copy.length - 1; i > 0; i--) {
      seed.value = (seed.value * 1103515245 + 12345) % 2147483648;
      const j = Math.floor((seed.value / 2147483648) * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    sort.call(copy, compare);
    copy.forEach((value, index) => {
      this[index] = value;
    });
    return this;
  };
  return () => {
    Array.prototype.sort = sort;
  };
}

describe('getRouteConfigSorter', () => {
  it('opens the shared route in the group the link came from', () => {
    const cases: [string[], '(a)' | '(b)'][] = [
      [['(tabs)', '(b)'], '(b)'],
      [['(tabs)', '(b)', 'settings'], '(b)'],
      [['(tabs)', '(a)'], '(a)'],
    ];
    const seed = { value: 7 };

    for (let run = 0; run < 40; run++) {
      const restore = shuffledSort(seed);
      try {
        for (const [from, expected] of cases) {
          expect(groupOf(getStateFromPath('/settings/wallet', options, from) as NavState)).toBe(
            expected
          );
        }
      } finally {
        restore();
      }
    }
  });
});

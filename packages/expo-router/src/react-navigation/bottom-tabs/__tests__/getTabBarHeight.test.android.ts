import type { BottomTabNavigationOptions } from '../types';
import { getTabBarHeight } from '../views/BottomTabBar';

type Options = Parameters<typeof getTabBarHeight>[0];

function getHeight(options: BottomTabNavigationOptions, fontScale: number) {
  return getTabBarHeight({
    state: { index: 0, routes: [{ key: 'index-key', name: 'index' }] } as Options['state'],
    descriptors: { 'index-key': { options } } as unknown as Options['descriptors'],
    dimensions: { width: 400, height: 800 },
    insets: { top: 24, right: 0, bottom: 16, left: 0 },
    style: undefined,
    fontScale,
  });
}

test('grows with the font size so the labels fit', () => {
  expect(getHeight({}, 1)).toBe(49 + 16);
  expect(getHeight({}, 2)).toBe(60 + 16);
  expect(getHeight({ tabBarPosition: 'top' }, 2)).toBe(60 + 24);
});

import { Drawer } from '../../../layouts/Drawer';
import { renderRouter } from '../../../testing-library';

jest.mock('react-native-drawer-layout', () => {
  const actual: typeof import('react-native-drawer-layout') = jest.requireActual(
    'react-native-drawer-layout'
  );
  const Drawer: typeof actual.Drawer = ({ children }) => <>{children}</>;
  return { ...actual, Drawer };
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('warns when a drawer layout uses an anchor', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'a' },
        default: () => (
          <Drawer>
            <Drawer.Screen name="a" />
            <Drawer.Screen name="b" />
          </Drawer>
        ),
      },
      a: () => null,
      b: () => null,
    },
    { initialUrl: '/b' }
  );

  expect(warn).toHaveBeenCalledWith(
    'The navigator at "./_layout.js" sets the anchor "a", but its `backBehavior` is "firstRoute". Non-stack navigators go back to the anchor only when `backBehavior` is "initialRoute". Set `backBehavior` to "initialRoute", or remove the anchor.'
  );
});

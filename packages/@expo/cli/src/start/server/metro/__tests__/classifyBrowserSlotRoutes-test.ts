import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { classifyBrowserSlotRoutes, isPlainSlotLayout } from '../classifyBrowserSlotRoutes';

jest.unmock('node:fs');
jest.unmock('node:fs/promises');

describe(isPlainSlotLayout, () => {
  it('accepts a plain Slot and stylesheet imports', () => {
    expect(
      isPlainSlotLayout(`
        import './app.css';
        import { Slot as Outlet } from 'expo-router';
        export default function Layout() { return <Outlet />; }
      `)
    ).toBe(true);
  });

  it.each([
    'export default () => <Slot screenOptions={{}} />',
    'export default () => <div><Slot /></div>',
    'export const unstable_settings = {}; export default () => <Slot />',
    'export default () => <Slot',
  ])('keeps custom or invalid layouts on the compatibility path', (source) => {
    expect(isPlainSlotLayout("import { Slot } from 'expo-router'; " + source)).toBe(false);
  });
});

it('records loaders for eligible pages and rejects transitive navigation dependencies', async () => {
  const project = await mkdtemp(path.join(os.tmpdir(), 'expo-slot-'));
  try {
    const app = path.join(project, 'app');
    await mkdir(app);
    const sources = {
      '_layout.tsx': "import { Slot } from 'expo-router'; export default () => <Slot />;",
      'index.tsx':
        "import { read } from './read.server'; export const loader = read; export default () => <p />;",
      'read.server.ts': 'export const read = () => true;',
      'full.tsx':
        "import { view } from './common'; export function loader() { return {}; } export default () => view();",
      'native.tsx': "import { NativeView } from './native-view'; export default NativeView;",
      'native-view.tsx':
        "import { View } from 'react-native'; export const NativeView = () => <View />;",
      'link.tsx': "import { Link } from 'expo-router'; export default () => <Link href='/' />;",
      'remapped.tsx': "import { view } from './safe'; export default view;",
      'safe.tsx': 'export const view = () => <p />;',
      'common.tsx':
        "import { useNavigation } from 'expo-router'; export const view = useNavigation;",
    };
    for (const [name, source] of Object.entries(sources)) {
      await writeFile(path.join(app, name), source);
    }

    const page = (route: string) => ({
      type: 'route' as const,
      children: [],
      dynamic: null,
      contextKey: `./${route}.tsx`,
      route,
    });
    const graph = {
      root: {
        ...page('_layout'),
        type: 'layout' as const,
        route: '',
        children: [page('index'), page('full'), page('native'), page('link'), page('remapped')],
      },
      linking: { screens: { __root: { path: '', initialRouteName: undefined, screens: {} } } },
    };
    const resolutions: Record<string, string> = {
      './read.server': 'read.server.ts',
      './native-view': 'native-view.tsx',
      './common': 'common.tsx',
      './safe': 'common.tsx',
    };
    const result = await classifyBrowserSlotRoutes(graph, app, project, (from, name) => {
      const dependency = resolutions[name];
      return dependency && path.resolve(path.dirname(from), dependency);
    });
    expect(result?.browserSlot).toEqual({
      layouts: ['./_layout.tsx'],
      compatibilityLoaders: ['./full.tsx'],
      pages: {
        './index.tsx': { loader: true },
        './native.tsx': { loader: false, nativeHost: true },
        './link.tsx': { loader: false, nativeHost: true },
      },
    });
    expect([...result!.origins].some((file) => file.endsWith('/read.server.ts'))).toBe(true);
    expect([...result!.origins].some((file) => file.endsWith('/common.tsx'))).toBe(false);
    expect([...result!.linkOrigins].map((file) => path.basename(file))).toEqual(['link.tsx']);
  } finally {
    await rm(project, { recursive: true, force: true });
  }
});

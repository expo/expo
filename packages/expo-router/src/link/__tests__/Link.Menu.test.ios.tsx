import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { SharedRef } from 'expo';
import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Button, Text, View } from 'react-native';

import Stack from '../../layouts/Stack';
import { Icon, Label } from '../../primitives';
import { renderRouter } from '../../testing-library';
import { Link } from '../Link';
import type {
  NativeLinkPreviewActionProps,
  NativeLinkPreviewContentProps,
  NativeLinkPreviewProps,
} from '../preview/native';

jest.mock('expo', () => {
  const expo = jest.requireActual<typeof import('expo')>('expo');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');

  return {
    ...expo,
    requireNativeView(moduleName: string, viewName?: string) {
      if (moduleName !== 'ExpoRouterNativeLinkPreview') {
        return expo.requireNativeView(moduleName, viewName);
      }
      switch (viewName) {
        case 'LinkPreviewNativeActionView':
          return (props: Omit<NativeLinkPreviewActionProps, 'image'> & { image?: number }) => (
            <View
              testID={`menu-${props.title}`}
              {...{ menuProps: props, onSelected: props.onSelected }}>
              {props.children}
            </View>
          );
        case 'NativeLinkPreviewView':
          return ({ children, onWillPreviewOpen, onPreviewWillClose }: NativeLinkPreviewProps) => (
            <View testID="preview-host" {...{ onWillPreviewOpen, onPreviewWillClose }}>
              {children}
            </View>
          );
        case 'NativeLinkPreviewContentView':
          return ({ children }: NativeLinkPreviewContentProps) => (
            <View testID="preview-content">{children}</View>
          );
        default:
          return expo.requireNativeView(moduleName, viewName);
      }
    },
  };
});

jest.mock('../preview/native', () => {
  // The native views are resolved at module evaluation only when bridgeless is enabled.
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'RN$Bridgeless');
  Object.defineProperty(globalThis, 'RN$Bridgeless', { configurable: true, value: true });
  try {
    return jest.requireActual<typeof import('../preview/native')>('../preview/native');
  } finally {
    if (descriptor) {
      Object.defineProperty(globalThis, 'RN$Bridgeless', descriptor);
    } else {
      Reflect.deleteProperty(globalThis, 'RN$Bridgeless');
    }
  }
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('selects an action with a legacy title on an internal link without a preview', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [copies, setCopies] = useState(0);
      return (
        <View>
          <Text>Home</Text>
          <Text>Copied {copies}</Text>
          <Link href="/detail">
            <Link.Trigger>Open detail</Link.Trigger>
            <Link.Menu>
              <Link.MenuAction title="Copy" onPress={() => setCopies((count) => count + 1)} />
            </Link.Menu>
          </Link>
        </View>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  expect(screen.getByText('Copied 0')).toBeVisible();
  await fireEvent(screen.getByTestId('menu-Copy'), 'selected');
  expect(screen.getByText('Copied 1')).toBeVisible();
  await fireEvent(screen.getByTestId('menu-Copy'), 'selected');
  expect(screen.getByText('Copied 2')).toBeVisible();
  expect(screen.getByText('Home')).toBeVisible();
});

it('selects an action on an external link and still opens the URL from its trigger', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [status, setStatus] = useState('Home');
      return (
        <View>
          <Text>{status}</Text>
          <Link href="https://expo.dev">
            <Link.Trigger>Open Expo</Link.Trigger>
            <Link.Menu>
              <Link.MenuAction onPress={() => setStatus('Address copied')}>
                Copy address
              </Link.MenuAction>
            </Link.Menu>
          </Link>
        </View>
      );
    },
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Open Expo')).toBeVisible();
  await fireEvent(screen.getByTestId('menu-Copy address'), 'selected');
  expect(screen.getByText('Address copied')).toBeVisible();

  await fireEvent.press(screen.getByText('Open Expo'));
  expect(openURL).toHaveBeenCalledTimes(1);
  expect(openURL).toHaveBeenCalledWith('https://expo.dev');
});

it('uses the first direct menu and activates the next menu when the first is removed', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [showFirst, setShowFirst] = useState(true);
      const [status, setStatus] = useState('Home');
      return (
        <View>
          <Text>{status}</Text>
          <Button title="Remove first menu" onPress={() => setShowFirst(false)} />
          <Link href="/detail">
            <Link.Trigger>Open detail</Link.Trigger>
            {showFirst && (
              <Link.Menu title="First">
                <Link.MenuAction>Share</Link.MenuAction>
              </Link.Menu>
            )}
            <Link.Menu title="Second">
              <Link.MenuAction onPress={() => setStatus('Copied address')}>Copy</Link.MenuAction>
            </Link.Menu>
          </Link>
        </View>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  expect(within(screen.getByTestId('menu-First')).getByTestId('menu-Share')).toBeVisible();
  expect(screen.queryByTestId('menu-Second', { includeHiddenElements: true })).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: 'Remove first menu' }));
  expect(screen.queryByTestId('menu-First', { includeHiddenElements: true })).toBeNull();
  const secondMenu = within(screen.getByTestId('menu-Second'));
  await fireEvent(secondMenu.getByTestId('menu-Copy'), 'selected');
  expect(screen.getByText('Copied address')).toBeVisible();
});

it('registers actions and submenus in child order alongside a preview', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [showPrint, setShowPrint] = useState(false);
      return (
        <View>
          <Button title="Enable Print" onPress={() => setShowPrint(true)} />
          <Link href="/detail">
            <Link.Trigger>Open detail</Link.Trigger>
            <Link.Preview />
            <Link.Menu title="Actions">
              <Link.MenuAction>Share</Link.MenuAction>
              <Text>Unsupported menu child</Text>
              {showPrint && <Link.MenuAction>Print</Link.MenuAction>}
              <Link.Menu title="More">
                <Link.MenuAction>Save</Link.MenuAction>
              </Link.Menu>
              <Link.MenuAction>Copy</Link.MenuAction>
            </Link.Menu>
          </Link>
        </View>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  const previewHost = screen.getByTestId('preview-host');
  await act(() => previewHost.props.onWillPreviewOpen());
  expect(within(screen.getByTestId('preview-content')).getByText('Detail')).toBeVisible();

  const actions = screen.getByTestId('menu-Actions');
  expect(previewHost.children).toContain(actions);
  const menu = within(actions);
  expect(menu.getAllByTestId(/^menu-/).map((item) => item.props.testID)).toEqual([
    'menu-Share',
    'menu-More',
    'menu-Save',
    'menu-Copy',
  ]);
  expect(within(menu.getByTestId('menu-More')).getByTestId('menu-Save')).toBeVisible();
  expect(menu.queryByText('Unsupported menu child', { includeHiddenElements: true })).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: 'Enable Print' }));
  expect(menu.getAllByTestId(/^menu-/).map((item) => item.props.testID)).toEqual([
    'menu-Share',
    'menu-Print',
    'menu-More',
    'menu-Save',
    'menu-Copy',
  ]);
});

it('dispatches same-titled actions from their own submenus', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [moreCopies, setMoreCopies] = useState(0);
      const [utilityCopies, setUtilityCopies] = useState(0);
      return (
        <View>
          <Text>More copies: {moreCopies}</Text>
          <Text>Utility copies: {utilityCopies}</Text>
          <Link href="/detail">
            <Link.Trigger>Open detail</Link.Trigger>
            <Link.Menu title="Actions">
              <Link.Menu title="More">
                <Link.MenuAction onPress={() => setMoreCopies((count) => count + 1)}>
                  Copy
                </Link.MenuAction>
              </Link.Menu>
              <Link.Menu title="Utilities">
                <Link.MenuAction onPress={() => setUtilityCopies((count) => count + 1)}>
                  Copy
                </Link.MenuAction>
              </Link.Menu>
            </Link.Menu>
          </Link>
        </View>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  const menu = within(screen.getByTestId('menu-Actions'));
  const more = within(menu.getByTestId('menu-More'));
  const utilities = within(menu.getByTestId('menu-Utilities'));
  await fireEvent(more.getByTestId('menu-Copy'), 'selected');
  expect(screen.getByText('More copies: 1')).toBeVisible();
  expect(screen.getByText('Utility copies: 0')).toBeVisible();

  await fireEvent(utilities.getByTestId('menu-Copy'), 'selected');
  expect(screen.getByText('More copies: 1')).toBeVisible();
  expect(screen.getByText('Utility copies: 1')).toBeVisible();
});

it('uses the current action callback after a rerender', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [draft, setDraft] = useState('original');
      const [saved, setSaved] = useState('nothing');
      return (
        <View>
          <Text>Saved {saved}</Text>
          <Button title="Edit draft" onPress={() => setDraft('edited')} />
          <Link href="/detail">
            <Link.Trigger>Open detail</Link.Trigger>
            <Link.Menu>
              <Link.MenuAction onPress={() => setSaved(draft)}>Save</Link.MenuAction>
            </Link.Menu>
          </Link>
        </View>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  const save = screen.getByTestId('menu-Save');
  await fireEvent(save, 'selected');
  expect(screen.getByText('Saved original')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Edit draft' }));
  await fireEvent(save, 'selected');
  expect(screen.getByText('Saved edited')).toBeVisible();
});

it('accepts a selectable action without a press handler', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [status, setStatus] = useState('Home');
      return (
        <View>
          <Text>{status}</Text>
          <Link href="/detail">
            <Link.Trigger>Open detail</Link.Trigger>
            <Link.Menu>
              <Link.MenuAction>Information</Link.MenuAction>
              <Link.MenuAction onPress={() => setStatus('Copied')}>Copy</Link.MenuAction>
            </Link.Menu>
          </Link>
        </View>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  await fireEvent(screen.getByTestId('menu-Information'), 'selected');
  expect(screen.getByText('Home')).toBeVisible();
  await fireEvent(screen.getByTestId('menu-Copy'), 'selected');
  expect(screen.getByText('Copied')).toBeVisible();
});

it('uses string children as the action title', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [status, setStatus] = useState('Home');
      return (
        <View>
          <Text>{status}</Text>
          <Link href="/detail">
            <Link.Trigger>Open detail</Link.Trigger>
            <Link.Menu>
              <Link.MenuAction title="Legacy Copy" onPress={() => setStatus('Copied')}>
                Copy
              </Link.MenuAction>
            </Link.Menu>
          </Link>
        </View>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  expect(screen.queryByTestId('menu-Legacy Copy', { includeHiddenElements: true })).toBeNull();
  await fireEvent(screen.getByTestId('menu-Copy'), 'selected');
  expect(screen.getByText('Copied')).toBeVisible();
});

it('uses a Label child as the action title', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [status, setStatus] = useState('Home');
      return (
        <View>
          <Text>{status}</Text>
          <Link href="/detail">
            <Link.Trigger>Open detail</Link.Trigger>
            <Link.Menu>
              <Link.MenuAction title="Legacy Copy" onPress={() => setStatus('Copied link')}>
                <Icon sf="doc.on.doc" />
                <Label>Copy link</Label>
              </Link.MenuAction>
            </Link.Menu>
          </Link>
        </View>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  expect(screen.queryByTestId('menu-Legacy Copy', { includeHiddenElements: true })).toBeNull();
  await fireEvent(screen.getByTestId('menu-Copy link'), 'selected');
  expect(screen.getByText('Copied link')).toBeVisible();
});

it('uses the icon prop before falling back to the child SF Symbol', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [icon, setIcon] = useState<'trash' | undefined>('trash');
      return (
        <View>
          <Button title="Use child icon" onPress={() => setIcon(undefined)} />
          <Link href="/detail">
            <Link.Trigger>Open detail</Link.Trigger>
            <Link.Menu>
              <Link.MenuAction icon={icon}>
                <Label>Copy</Label>
                <Icon sf="doc.on.doc" />
              </Link.MenuAction>
            </Link.Menu>
          </Link>
        </View>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  expect(screen.getByTestId('menu-Copy').props.menuProps.icon).toBe('trash');
  await fireEvent.press(screen.getByRole('button', { name: 'Use child icon' }));
  expect(screen.getByTestId('menu-Copy').props.menuProps.icon).toBe('doc.on.doc');
});

it('uses the icon prop instead of a child asset icon', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link href="/detail">
        <Link.Trigger>Open detail</Link.Trigger>
        <Link.Menu>
          <Link.MenuAction icon="trash">
            <Label>Copy</Label>
            <Icon xcasset="CopyGlyph" />
          </Link.MenuAction>
        </Link.Menu>
      </Link>
    ),
    detail: () => <Text>Detail</Text>,
  });

  const action = screen.getByTestId('menu-Copy');
  expect(action.props.menuProps.icon).toBe('trash');
  expect(action.props.menuProps.xcassetName).toBeUndefined();
});

it('clears the action asset name when its icon changes to an SF Symbol', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [showAsset, setShowAsset] = useState(true);
      return (
        <View>
          <Button title="Use SF Symbol" onPress={() => setShowAsset(false)} />
          <Link href="/detail">
            <Link.Trigger>Open detail</Link.Trigger>
            <Link.Menu>
              <Link.MenuAction>
                <Label>Copy</Label>
                {showAsset && <Icon xcasset="CopyGlyph" />}
                {!showAsset && <Icon sf="doc.on.doc" />}
              </Link.MenuAction>
            </Link.Menu>
          </Link>
        </View>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  expect(screen.getByTestId('menu-Copy').props.menuProps.xcassetName).toBe('CopyGlyph');
  await fireEvent.press(screen.getByRole('button', { name: 'Use SF Symbol' }));
  expect(screen.getByTestId('menu-Copy').props.menuProps.xcassetName).toBeUndefined();
  expect(screen.getByTestId('menu-Copy').props.menuProps.icon).toBe('doc.on.doc');
});

it('forwards inline independently and leaves omitted options unset', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [inline, setInline] = useState<true>();
      return (
        <View>
          <Button title="Show inline" onPress={() => setInline(true)} />
          <Link href="/detail">
            <Link.Trigger>Open detail</Link.Trigger>
            <Link.Menu>
              <Link.Menu title="More" inline={inline}>
                <Link.MenuAction>Copy</Link.MenuAction>
              </Link.Menu>
            </Link.Menu>
          </Link>
        </View>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  const submenu = screen.getByTestId('menu-More');
  expect(submenu.props.menuProps.displayInline).toBeUndefined();
  expect(submenu.props.menuProps.displayAsPalette).toBeUndefined();

  await fireEvent.press(screen.getByRole('button', { name: 'Show inline' }));
  expect(submenu.props.menuProps.displayInline).toBe(true);
  expect(submenu.props.menuProps.displayAsPalette).toBeUndefined();
});

it('forwards palette independently on a submenu', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link href="/detail">
        <Link.Trigger>Open detail</Link.Trigger>
        <Link.Menu>
          <Link.Menu title="More" palette>
            <Link.MenuAction>Copy</Link.MenuAction>
          </Link.Menu>
        </Link.Menu>
      </Link>
    ),
    detail: () => <Text>Detail</Text>,
  });

  const submenu = screen.getByTestId('menu-More');
  expect(submenu.props.menuProps.displayAsPalette).toBe(true);
  expect(submenu.props.menuProps.displayInline).toBeUndefined();
});

it('forwards inline and palette together with the other submenu props', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link href="/detail">
        <Link.Trigger>Open detail</Link.Trigger>
        <Link.Menu>
          <Link.Menu
            title="Remove"
            subtitle="Some actions cannot be undone"
            icon="trash"
            destructive
            inline
            palette>
            <Link.MenuAction>Delete</Link.MenuAction>
          </Link.Menu>
        </Link.Menu>
      </Link>
    ),
    detail: () => <Text>Detail</Text>,
  });

  expect(screen.getByTestId('menu-Remove').props.menuProps).toMatchObject({
    title: 'Remove',
    subtitle: 'Some actions cannot be undone',
    icon: 'trash',
    destructive: true,
    displayInline: true,
    displayAsPalette: true,
    preferredElementSize: undefined,
    identifier: expect.any(String),
    image: undefined,
    onSelected: expect.any(Function),
  });
});

it('uses displayInline when inline is omitted', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link href="/detail">
        <Link.Trigger>Open detail</Link.Trigger>
        <Link.Menu>
          <Link.Menu title="More" displayInline>
            <Link.MenuAction>Copy</Link.MenuAction>
          </Link.Menu>
        </Link.Menu>
      </Link>
    ),
    detail: () => <Text>Detail</Text>,
  });

  const submenu = screen.getByTestId('menu-More');
  expect(submenu.props.menuProps.displayInline).toBe(true);
  expect(submenu.props.menuProps.displayAsPalette).toBeUndefined();
});

it('uses displayAsPalette when palette is omitted', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link href="/detail">
        <Link.Trigger>Open detail</Link.Trigger>
        <Link.Menu>
          <Link.Menu title="More" displayAsPalette>
            <Link.MenuAction>Copy</Link.MenuAction>
          </Link.Menu>
        </Link.Menu>
      </Link>
    ),
    detail: () => <Text>Detail</Text>,
  });

  const submenu = screen.getByTestId('menu-More');
  expect(submenu.props.menuProps.displayAsPalette).toBe(true);
  expect(submenu.props.menuProps.displayInline).toBeUndefined();
});

it('gives inline and palette priority over their deprecated aliases even when false', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [inline, setInline] = useState(false);
      return (
        <View>
          <Button title="Swap inline and palette" onPress={() => setInline(true)} />
          <Link href="/detail">
            <Link.Trigger>Open detail</Link.Trigger>
            <Link.Menu>
              <Link.Menu
                title="More"
                inline={inline}
                displayInline={!inline}
                palette={!inline}
                displayAsPalette={inline}>
                <Link.MenuAction>Copy</Link.MenuAction>
              </Link.Menu>
            </Link.Menu>
          </Link>
        </View>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  const submenu = screen.getByTestId('menu-More');
  expect(submenu.props.menuProps.displayInline).toBe(false);
  expect(submenu.props.menuProps.displayAsPalette).toBe(true);

  await fireEvent.press(screen.getByRole('button', { name: 'Swap inline and palette' }));
  expect(submenu.props.menuProps.displayInline).toBe(true);
  expect(submenu.props.menuProps.displayAsPalette).toBe(false);
});

it('forwards unstable_keepPresented as keepPresented and updates it', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [keepPresented, setKeepPresented] = useState(true);
      return (
        <View>
          <Button title="Dismiss on selection" onPress={() => setKeepPresented(false)} />
          <Link href="/detail">
            <Link.Trigger>Open detail</Link.Trigger>
            <Link.Menu>
              <Link.MenuAction unstable_keepPresented={keepPresented}>Increment</Link.MenuAction>
            </Link.Menu>
          </Link>
        </View>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  const action = screen.getByTestId('menu-Increment');
  expect(action.props.menuProps).toEqual({
    title: 'Increment',
    keepPresented: true,
    identifier: expect.any(String),
    onSelected: expect.any(Function),
    icon: undefined,
    xcassetName: undefined,
    image: undefined,
  });

  await fireEvent.press(screen.getByRole('button', { name: 'Dismiss on selection' }));
  expect(action.props.menuProps.keepPresented).toBe(false);
});

it('forwards a submenu elementSize as preferredElementSize and updates it', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [size, setSize] = useState<'large' | 'small'>('large');
      return (
        <View>
          <Button title="Use small elements" onPress={() => setSize('small')} />
          <Link href="/detail">
            <Link.Trigger>Open detail</Link.Trigger>
            <Link.Menu>
              <Link.Menu title="More" elementSize={size}>
                <Link.MenuAction>Copy</Link.MenuAction>
              </Link.Menu>
            </Link.Menu>
          </Link>
        </View>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  const submenu = screen.getByTestId('menu-More');
  expect(submenu.props.menuProps.preferredElementSize).toBe('large');

  await fireEvent.press(screen.getByRole('button', { name: 'Use small elements' }));
  expect(submenu.props.menuProps.preferredElementSize).toBe('small');
});

it('forwards action attributes and descriptive text to the native view', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link href="/detail">
        <Link.Trigger>Open detail</Link.Trigger>
        <Link.Menu>
          <Link.MenuAction
            destructive
            disabled
            hidden={false}
            isOn
            subtitle="Removes the local copy"
            discoverabilityLabel="Delete the downloaded file"
            imageRenderingMode="template"
            onPress={() => {}}>
            Delete
          </Link.MenuAction>
        </Link.Menu>
      </Link>
    ),
    detail: () => <Text>Detail</Text>,
  });

  expect(screen.getByTestId('menu-Delete').props.menuProps).toEqual({
    title: 'Delete',
    destructive: true,
    disabled: true,
    hidden: false,
    isOn: true,
    subtitle: 'Removes the local copy',
    discoverabilityLabel: 'Delete the downloaded file',
    imageRenderingMode: 'template',
    identifier: expect.any(String),
    onSelected: expect.any(Function),
    icon: undefined,
    xcassetName: undefined,
    image: undefined,
    keepPresented: undefined,
  });
});

it('forwards image shared object IDs for a submenu and its action and clears them for null', async () => {
  const menuImage = Object.assign(new SharedRef<'image'>(), { __expo_shared_object_id__: 41 });
  const actionImage = Object.assign(new SharedRef<'image'>(), { __expo_shared_object_id__: 42 });
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [images, setImages] = useState<{
        submenu: typeof menuImage | null;
        action: typeof actionImage | null;
      }>({ submenu: menuImage, action: actionImage });
      return (
        <View>
          <Button title="Clear images" onPress={() => setImages({ submenu: null, action: null })} />
          <Link href="/detail">
            <Link.Trigger>Open detail</Link.Trigger>
            <Link.Menu>
              <Link.Menu title="More" image={images.submenu}>
                <Link.MenuAction image={images.action}>Copy</Link.MenuAction>
              </Link.Menu>
            </Link.Menu>
          </Link>
        </View>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  const submenu = screen.getByTestId('menu-More');
  const action = within(submenu).getByTestId('menu-Copy');
  expect(submenu.props.menuProps.image).toBe(41);
  expect(action.props.menuProps.image).toBe(42);

  await fireEvent.press(screen.getByRole('button', { name: 'Clear images' }));
  expect(submenu.props.menuProps.image).toBeUndefined();
  expect(action.props.menuProps.image).toBeUndefined();
});

it('registers a destination menu only when the destination is visited normally', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link href="/detail">
        <Link.Trigger>Open detail</Link.Trigger>
        <Link.Preview />
      </Link>
    ),
    detail: function Detail() {
      const [status, setStatus] = useState('Detail');
      return (
        <View>
          <Text>{status}</Text>
          <Link href="/settings">
            <Link.Trigger>Open settings</Link.Trigger>
            <Link.Menu title="Settings actions">
              <Link.MenuAction onPress={() => setStatus('Settings copied')}>Copy</Link.MenuAction>
            </Link.Menu>
          </Link>
        </View>
      );
    },
    settings: () => <Text>Settings</Text>,
  });

  const previewHost = screen.getByTestId('preview-host');
  await act(() => previewHost.props.onWillPreviewOpen());
  const popup = within(screen.getByTestId('preview-content'));
  expect(popup.getByText('Open settings')).toBeVisible();
  expect(popup.queryByTestId('menu-Settings actions', { includeHiddenElements: true })).toBeNull();

  await act(() => previewHost.props.onPreviewWillClose());
  await fireEvent.press(screen.getByText('Open detail'));

  expect(screen.getByText('Detail')).toBeVisible();
  const menu = within(screen.getByTestId('menu-Settings actions'));
  await fireEvent(menu.getByTestId('menu-Copy'), 'selected');
  expect(screen.getByText('Settings copied')).toBeVisible();
});

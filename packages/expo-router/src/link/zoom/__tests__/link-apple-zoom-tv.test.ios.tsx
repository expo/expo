import { Platform, Pressable, Text } from 'react-native';

jest.mock('../../preview/native', () => {
  // The adapter reads the renderer flag when it loads.
  const bridgeless = Object.getOwnPropertyDescriptor(globalThis, 'RN$Bridgeless');
  Object.defineProperty(globalThis, 'RN$Bridgeless', { configurable: true, value: true });
  try {
    return jest.requireActual<typeof import('../../preview/native')>('../../preview/native');
  } finally {
    if (bridgeless) {
      Object.defineProperty(globalThis, 'RN$Bridgeless', bridgeless);
    } else {
      Reflect.deleteProperty(globalThis, 'RN$Bridgeless');
    }
  }
});

// Set the TV flag before Router loads and keep it set through navigation.
const isTV = jest.spyOn(Platform, 'isTV', 'get').mockReturnValue(true);
const { Link, Stack } = jest.requireActual<typeof import('../../../index')>('../../../index');
const testingLibrary = jest.requireActual<typeof import('../../../testing-library')>(
  '../../../testing-library'
);
const { fireEvent, renderRouter } = testingLibrary;

afterAll(() => {
  isTV.mockRestore();
});

afterEach(() => {
  jest.useRealTimers();
});

it.skip('keeps the zoom source visible and pressable on Apple TV', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => (
      <>
        <Text>Home</Text>
        <Link href="/detail" asChild>
          <Link.AppleZoom>
            <Pressable>
              <Text>Open detail</Text>
            </Pressable>
          </Link.AppleZoom>
        </Link>
      </>
    ),
    detail: () => <Text>Detail</Text>,
  });

  const { screen } = testingLibrary;
  expect(screen.getByText('Home')).toBeVisible();
  const link = screen.getByRole('link', { name: 'Open detail' });
  expect(link).toBeVisible();
  await fireEvent.press(link);
  expect(screen.getByText('Detail')).toBeVisible();
});

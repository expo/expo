it(`native only`, () => {
  const { Platform } = require('expo-modules-core');
  expect(['ios', 'android'].includes(Platform.OS)).toBe(true);
  expect(Platform.OS).toMatchSnapshot();
});

it('mocks the AssetRegistry from react-native', () => {
  const { AssetRegistry } = require('react-native');
  expect(AssetRegistry.getAssetByID(1)).toMatchObject({ name: 'name' });
});

it('resolves the image size from Image.getSize and Image.getSizeWithHeaders', async () => {
  const { Image } = require('react-native');
  const size = { width: 320, height: 240 };

  await expect(Image.getSize('uri')).resolves.toEqual(size);
  await expect(Image.getSizeWithHeaders('uri', {})).resolves.toEqual(size);
});

it('passes the image size to the callback of Image.getSize', async () => {
  const { Image } = require('react-native');
  const size = await new Promise((resolve, reject) => {
    Image.getSize('uri', (width, height) => resolve({ width, height }), reject);
  });

  expect(size).toEqual({ width: 320, height: 240 });
});

it('resolves Image.prefetch', async () => {
  const { Image } = require('react-native');
  await expect(Image.prefetch('uri')).resolves.toBe(true);
});

it('resolves Image.queryCache', async () => {
  const { Image } = require('react-native');
  await expect(Image.queryCache(['uri'])).resolves.toEqual({});
});

it('mocks the views that expo-live-photo reads from its package object', () => {
  const { requireNative } = require('expo-modules-core');
  const { LivePhotoView } = requireNative('expo-live-photo');
  expect(LivePhotoView.displayName).toBe('LivePhotoView');
});

it(`native only`, () => {
  const { Platform } = require('expo-modules-core');
  expect(['ios', 'android'].includes(Platform.OS)).toBe(true);
  expect(Platform.OS).toMatchSnapshot();
});

it('mocks the AssetRegistry from react-native', () => {
  const { AssetRegistry } = require('react-native');
  expect(AssetRegistry.getAssetByID(1)).toMatchObject({ name: 'name' });
});

it('mocks the views that expo-live-photo reads from its package object', () => {
  const { requireNative } = require('expo-modules-core');
  const { LivePhotoView } = requireNative('expo-live-photo');
  expect(LivePhotoView.displayName).toBe('LivePhotoView');
});

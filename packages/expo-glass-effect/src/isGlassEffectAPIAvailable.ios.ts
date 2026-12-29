import { requireNativeModule } from 'expo';

let IS_GLASS_EFFECT_API_AVAILABLE: boolean | undefined;

/**
 * Checks whether the Liquid Glass API is available at runtime on the device.
 *
 * This method was added because some iOS 26 beta versions do not have this API available, which can
 * lead to crashes. You should check this before using `GlassView` and `GlassContainer` in your app to ensure compatibility.
 * @see [GitHub issue about the iOS 26 crash](https://github.com/expo/expo/issues/40911)
 * @platform ios
 */
export function isGlassEffectAPIAvailable(): boolean {
  if (IS_GLASS_EFFECT_API_AVAILABLE === undefined) {
    IS_GLASS_EFFECT_API_AVAILABLE =
      requireNativeModule('ExpoGlassEffect').isGlassEffectAPIAvailable;
  }
  return !!IS_GLASS_EFFECT_API_AVAILABLE;
}

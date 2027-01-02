// The mock of a package that uses Expo Modules API 2.0 on iOS and the definition DSL on Android.
export class DefinitionModule extends globalThis.expo.NativeModule {
  isAvailable() {
    return true;
  }
}

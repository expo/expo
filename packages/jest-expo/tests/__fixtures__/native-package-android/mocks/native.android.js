// The mock of a package that has modules of Expo Modules API 2.0 only on Android.
export class AndroidModule extends globalThis.expo.NativeModule {
  getSource() {
    return 'android';
  }
}

// The app replaces the mock of one of the modules of its local module.
export class ReplacedModule extends globalThis.expo.NativeModule {
  getSource() {
    return 'app';
  }
}

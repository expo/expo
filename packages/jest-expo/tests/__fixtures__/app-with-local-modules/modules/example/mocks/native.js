export class LocalModule extends globalThis.expo.NativeModule {
  getSource() {
    return 'local module';
  }
}

export class ReplacedModule extends globalThis.expo.NativeModule {
  getSource() {
    return 'local module';
  }
}

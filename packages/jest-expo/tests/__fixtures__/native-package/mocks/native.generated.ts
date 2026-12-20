// The mock of a package of Expo Modules API 2.0, written like a generated mock.

type ExampleModuleEvents = {
  onChange: (event: { value: number }) => void;
};

export class ExampleModule extends globalThis.expo.NativeModule<ExampleModuleEvents> {
  static views = ['ExampleModuleView'];

  version: string = '1.0.0';

  async readAsync(key: string): Promise<string | null> {
    return null;
  }

  isAvailable(): boolean {
    return false;
  }
}

export class ExampleSession extends globalThis.expo.SharedObject {
  isOpen: boolean = true;

  static open(): ExampleSession {
    return new ExampleSession();
  }

  close(): void {
    this.isOpen = false;
  }
}

export class ExampleFileSession extends ExampleSession {
  path(): string {
    return '';
  }
}

export const views = {
  ExampleView: {},
  ExampleLabelView: {},
  ExamplePlayerView: {
    play(): void {},
  },
};

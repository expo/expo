// The hand-written mock of the package, which changes a default of the generated mock.
import * as generated from './native.generated';

export * from './native.generated';

export class ExampleModule extends generated.ExampleModule {
  isAvailable(): boolean {
    return true;
  }

  *keys(): Generator<string> {
    yield 'key';
  }
}

// A view with a getter, which reads the ref of the view. The object has no spread, because Babel's spread
// helper would read the getter.
const ExamplePlayerView = {
  play: generated.views.ExamplePlayerView.play,
  get player(): unknown {
    return this;
  },
};

export const views = { ...generated.views, ExamplePlayerView };

// A test helper and an error class, which aren't mocks.
export class ExampleError extends Error {}

export const createExampleError = (message: string) => new ExampleError(message);

// The hand-written mock of the package, which changes a default of the generated mock.
import * as generated from './native.generated';

export * from './native.generated';

export class ExampleModule extends generated.ExampleModule {
  isAvailable(): boolean {
    return true;
  }
}

// A test helper and an error class, which aren't mocks.
export class ExampleError extends Error {}

export const createExampleError = (message: string) => new ExampleError(message);

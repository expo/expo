// The hand-written mock of the package, which changes a default of the generated mock.
import * as generated from './native.generated';

export * from './native.generated';

export class ExampleModule extends generated.ExampleModule {
  isAvailable(): boolean {
    return true;
  }
}

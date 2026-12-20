// The Jest mocks of the native API of this package, which jest-expo loads. To change a generated
// mock, export a subclass of it with the same name, or a `views` object with other views.
import type { ObservableStateValue } from '../src/native.types';
import * as generated from './native.generated';

export * from './native.generated';

/**
 * Like the native state, the mock keeps the value that JavaScript sets. On Android, `useNativeState`
 * replaces `value` with a property that calls `getValue`, so the functions don't read `value`.
 */
export class ObservableState extends generated.ObservableState {
  #value: unknown;

  constructor(initial?: ObservableStateValue) {
    super();
    this.#value = initial?.value ?? null;
    Object.defineProperty(this, 'value', {
      configurable: true,
      enumerable: true,
      get: () => this.#value,
      set: (newValue: unknown) => {
        this.#value = newValue ?? null;
      },
    });
  }
  override get() {
    return this.#value;
  }
  override set(newValue?: unknown) {
    this.#value = newValue ?? null;
  }
  override getValue() {
    return this.#value;
  }
  override setValue({ value }: ObservableStateValue) {
    this.#value = value ?? null;
  }
}

/** The module has the classes of this file as members, also the ones that this file changes. */
export class ExpoUI extends generated.ExpoUI {
  override ObservableState = ObservableState;
}

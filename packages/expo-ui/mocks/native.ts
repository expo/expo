// The Jest mocks of the native API of this package, which jest-expo loads. To change a generated
// mock, export a subclass of it with the same name, or a `views` object with other views.
import type { MaterialColors, MaterialColorsOptions } from '../src/jetpack-compose/colors';
import type { ObservableStateValue } from '../src/package.generated';
import * as generated from './native.generated';

export * from './native.generated';

/**
 * Like the native state, the mock keeps the value that JavaScript sets. Its functions are plain functions,
 * not mocks, so the state still works after `jest.resetAllMocks()`. They are writable and configurable,
 * because on Android, `useNativeState` replaces `value`, `get` and `set` with functions that call
 * `getValue` and `setValue`. Like the other members, `value` is not enumerable, so snapshots don't show it.
 */
export class ObservableState extends generated.ObservableState {
  #value: unknown;

  constructor(initial?: ObservableStateValue) {
    super();
    this.#value = initial?.value ?? null;
    const getValue = () => this.#value;
    const setValue = (newValue: unknown) => {
      this.#value = newValue ?? null;
    };
    const method = (value: (...args: any[]) => unknown) => ({
      configurable: true,
      writable: true,
      value,
    });
    Object.defineProperties(this, {
      value: { configurable: true, enumerable: false, get: getValue, set: setValue },
      get: method(getValue),
      set: method(setValue),
      getValue: method(getValue),
      setValue: method(({ value }: ObservableStateValue) => setValue(value)),
    });
  }
}

/**
 * The module has the classes of this file as members, also the ones that this file changes.
 *
 * Only the Android module has the other members, so `expo-modules mockgen` doesn't generate them from
 * the Swift code. The constants are placeholders for the values of Jetpack Compose. They are class
 * fields, so jest-expo doesn't replace `getMaterialColors` with a mock function, and it still works after
 * `jest.resetAllMocks()`. The Android `Host` reads the palette when it renders. The mock palette has
 * no colors.
 */
export class ExpoUI extends generated.ExpoUI {
  override ObservableState = ObservableState;

  isDynamicColorAvailable = false;
  SwitchDefaultIconSize = 0;
  ToggleButtonIconSpacing = 0;
  ToggleButtonIconSize = 0;
  NavigationDrawerItemPadding = { start: 0, top: 0, end: 0, bottom: 0 };

  getMaterialColors = (options?: MaterialColorsOptions | null): Partial<MaterialColors> => ({});
}

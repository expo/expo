import { requireNativeModule, requireOptionalNativeModule } from '../requireNativeModule';

describe('C++ module lookup', () => {
  const original = globalThis.expo;

  afterEach(() => {
    globalThis.expo = original;
  });

  it('resolves runtime-local C++ modules after platform modules', () => {
    const cpp = { sum: (a: number, b: number) => a + b };
    const platform = {};
    globalThis.expo = {
      ...original,
      modules: { PlatformTest: platform },
      cppModules: { CppTest: cpp, PlatformTest: cpp },
    };

    expect(requireNativeModule('CppTest')).toBe(cpp);
    expect(requireNativeModule('PlatformTest')).toBe(platform);
    expect(requireOptionalNativeModule('MissingTest')).toBeNull();
  });
});

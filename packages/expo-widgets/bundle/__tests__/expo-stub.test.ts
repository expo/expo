import { requireOptionalNative } from '../expo-stub';

describe('expo-stub requireOptionalNative', () => {
  it('returns cached view stubs for any @expo/ui view name', () => {
    const pkg = requireOptionalNative('@expo/ui');
    expect(pkg).not.toBeNull();

    const first = pkg!.TabView;
    const second = pkg!.TabView;

    expect(typeof first).toBe('function');
    expect(first).toBe(second);
    expect(first({ selection: 'home' })).toEqual({
      type: 'TabView',
      props: { selection: 'home' },
    });
  });

  it('returns undefined for symbols and preserves Object.prototype properties', () => {
    const pkg = requireOptionalNative('@expo/ui');
    expect(pkg![Symbol.toStringTag]).toBeUndefined();
    expect(pkg!.toString).toBe(Object.prototype.toString);
  });

  it('returns null for unregistered packages', () => {
    expect(requireOptionalNative('unknown-package')).toBeNull();
  });
});

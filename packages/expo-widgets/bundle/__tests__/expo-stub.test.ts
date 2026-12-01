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

  it('does not treat symbols or module/promise/JSON metadata keys as view stubs', () => {
    const pkg = requireOptionalNative('@expo/ui');
    expect(pkg!.then).toBeUndefined();
    expect(pkg!.__esModule).toBeUndefined();
    expect(pkg!.toJSON).toBeUndefined();
    expect(pkg![Symbol.toStringTag]).toBeUndefined();
    expect(pkg!.toString).toBe(Object.prototype.toString);
    expect(JSON.stringify(pkg)).toBe('{}');
  });

  it('returns null for unregistered packages', () => {
    expect(requireOptionalNative('unknown-package')).toBeNull();
  });
});

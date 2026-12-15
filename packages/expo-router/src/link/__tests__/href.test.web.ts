import { resolveHrefStringWithSegments } from '../href';

describe(resolveHrefStringWithSegments, () => {
  it('encodes a leading slash within a catch-all item to keep the href on the same origin', () => {
    const resolved = resolveHrefStringWithSegments(
      './settings',
      { segments: ['[...rest]'], params: { rest: '/evil.example' } },
      { relativeToDirectory: true }
    );
    expect(resolved.startsWith('//')).toBe(false);
    expect(resolved).toBe('/%2Fevil.example/settings');
  });

  it('collapses leading slashes from comma-substituted catch-all params', () => {
    const resolved = resolveHrefStringWithSegments(
      './settings',
      { segments: ['[...rest]'], params: { rest: ',evil.example' } },
      { relativeToDirectory: true }
    );
    expect(resolved.startsWith('//')).toBe(false);
  });

  it('collapses leading slashes in a directly-supplied scheme-relative href', () => {
    expect(resolveHrefStringWithSegments('//evil.example/x')).toBe('/evil.example/x');
    expect(resolveHrefStringWithSegments('///evil.example/x')).toBe('/evil.example/x');
  });
});

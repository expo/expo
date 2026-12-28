import { PathUtilities } from '../index';

describe('PathUtilities.basename', () => {
  // Most paths in this package are URIs, so `ext` must work for URLs the same way it works for plain paths.
  it('strips the extension from a plain path', () => {
    expect(PathUtilities.basename('/data/a/b/c.tar.gz', '.gz')).toBe('c.tar');
  });

  it('strips the extension from a file URL', () => {
    expect(PathUtilities.basename('file:///data/a/b/c.tar.gz', '.gz')).toBe('c.tar');
  });

  it('strips the extension from a decoded file URL name', () => {
    expect(PathUtilities.basename('file:///data/my%20file.txt', '.txt')).toBe('my file');
  });

  it('strips the extension from a directory URL with a trailing slash', () => {
    expect(PathUtilities.basename('file:///data/folder.d/', '.d')).toBe('folder');
  });

  it('keeps the full name of a file URL when the extension does not match', () => {
    expect(PathUtilities.basename('file:///data/a/b/c.tar.gz', '.zip')).toBe('c.tar.gz');
  });

  it('returns the full name of a file URL without an extension argument', () => {
    expect(PathUtilities.basename('file:///data/a/b/c.tar.gz')).toBe('c.tar.gz');
  });
});

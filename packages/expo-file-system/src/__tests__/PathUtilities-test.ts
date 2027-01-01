import type { Directory, File } from '../FileSystem';
import { PathUtilities } from '../pathUtilities';

const DOCUMENTS =
  'file:///var/mobile/Containers/Data/Application/6E0C-AB12/Documents/ExponentExperienceData/@anonymous/app-1a2b/';

describe('PathUtilities', () => {
  const OriginalURL = globalThis.URL;
  let urlConstructions = 0;

  beforeEach(() => {
    urlConstructions = 0;
    globalThis.URL = class extends OriginalURL {
      constructor(...args: ConstructorParameters<typeof URL>) {
        super(...args);
        urlConstructions++;
      }
    } as typeof URL;
  });

  afterEach(() => {
    globalThis.URL = OriginalURL;
  });

  describe('plain file URIs skip URL parsing', () => {
    it.each<[string[], string]>([
      [[DOCUMENTS, 'users', 'u1', 'index.json'], `${DOCUMENTS}users/u1/index.json`],
      [[DOCUMENTS.slice(0, -1), 'a.b_c~d-e'], `${DOCUMENTS}a.b_c~d-e`],
      [[DOCUMENTS], DOCUMENTS],
      [['file:///'], 'file:///'],
      [['file:///', 'a'], 'file:///a'],
      [['file:///a', '.hidden', '..b'], 'file:///a/.hidden/..b'],
      // Segments that `join` normalizes to a plain path
      [['file:///a/b', '.'], 'file:///a/b'],
      [['file:///a/b', '..'], 'file:///a'],
      [['file:///a/b', '..', 'c'], 'file:///a/c'],
      [['file:///a/b', ''], 'file:///a/b'],
      [['file:///a/b', '', 'c'], 'file:///a/b/c'],
      [['file:///a/b', 'c/d'], 'file:///a/b/c/d'],
      [['file:///a/b', '/c'], 'file:///a/b/c'],
    ])('join(%j) returns %s', (segments, expected) => {
      expect(PathUtilities.join(...segments)).toBe(expected);
      expect(urlConstructions).toBe(0);
    });

    it('joins File and Directory objects', () => {
      const directory = { uri: 'file:///a/b/' } as Directory;
      const file = { uri: 'file:///a/b/c.txt' } as File;
      expect(PathUtilities.join(directory, 'c.txt')).toBe('file:///a/b/c.txt');
      expect(PathUtilities.basename(file)).toBe('c.txt');
      expect(PathUtilities.extname(file)).toBe('.txt');
      expect(PathUtilities.dirname(file)).toBe('file:///a/b');
      expect(urlConstructions).toBe(0);
    });

    it('reads basename and extname', () => {
      expect(PathUtilities.basename(`${DOCUMENTS}notes.txt`)).toBe('notes.txt');
      expect(PathUtilities.extname(`${DOCUMENTS}notes.txt`)).toBe('.txt');
      expect(PathUtilities.basename('file:///a/b/')).toBe('b');
      expect(PathUtilities.extname('file:///a/b/')).toBe('');
      expect(PathUtilities.basename('file:///a/.hidden')).toBe('.hidden');
      expect(PathUtilities.extname('file:///a/.hidden')).toBe('');
      expect(PathUtilities.extname('file:///a/b.tar.gz')).toBe('.gz');
      expect(PathUtilities.basename('file:///')).toBe('');
      expect(PathUtilities.extname('file:///')).toBe('');
      expect(urlConstructions).toBe(0);
    });

    it('reads dirname and parse', () => {
      expect(PathUtilities.dirname(`${DOCUMENTS}notes.txt`)).toBe(DOCUMENTS.slice(0, -1));
      expect(PathUtilities.dirname('file:///a/b/')).toBe('file:///a');
      expect(PathUtilities.dirname('file:///a')).toBe('file:///');
      expect(PathUtilities.dirname('file:///')).toBe('file:///');
      expect(PathUtilities.parse('file:///a/b/c.tar.gz')).toEqual({
        root: '/',
        dir: '/a/b',
        base: 'c.tar.gz',
        ext: '.gz',
        name: 'c.tar',
      });
      expect(urlConstructions).toBe(0);
    });
  });

  describe('other inputs fall back to URL parsing', () => {
    it.each<[string[], string]>([
      // Extra slashes
      [['file:////'], 'file:///'],
      [['file:////foo'], 'file:///foo'],
      [['file:////foo', 'bar'], 'file:///foo/bar'],
      [['file:///a//b', 'c'], 'file:///a/b/c'],
      [['file:///a/b//'], 'file:///a/b/'],
      // Dot segments in the base URI
      [['file:///a/./b', 'c'], 'file:///a/b/c'],
      [['file:///a/../b', 'c'], 'file:///b/c'],
      [['file:///a/b/.'], 'file:///a/b/'],
      [['file:///a/b/..'], 'file:///a/'],
      // Characters that need encoding
      [['file:///a/b', 'my file.txt'], 'file:///a/b/my%20file.txt'],
      [['file:///a/b', 'my%20file.txt'], 'file:///a/b/my%2520file.txt'],
      [['file:///a%20b/', 'c'], 'file:///a%20b/c'],
      [['file:///a b/', 'c'], 'file:///a%20b/c'],
      [['file:///a/b', 'c?d'], 'file:///a/b/c%3Fd'],
      [['file:///a/b', 'c#d'], 'file:///a/b/c%23d'],
      [['file:///a/b?q=1', 'c'], 'file:///a/b/c?q=1'],
      [['file:///a/b#h', 'c'], 'file:///a/b/c'],
      // Other URI shapes
      [['file://host/a', 'b'], 'file://host/a/b'],
      [['content://authority/a', 'b'], 'content://authority/a/b'],
    ])('join(%j) returns %s', (segments, expected) => {
      expect(PathUtilities.join(...segments)).toBe(expected);
      expect(urlConstructions).toBeGreaterThan(0);
    });

    it.each<[string, string, string]>([
      ['file:////', '', ''],
      ['file:////foo.txt', 'foo.txt', '.txt'],
      ['file:///a//b.txt', 'b.txt', '.txt'],
      ['file:///a/b/.', 'b', ''],
      ['file:///a/b/..', 'a', ''],
      ['file:///a/../b.tar.gz', 'b.tar.gz', '.gz'],
      ['file:///a/my%20file.txt', 'my file.txt', '.txt'],
      ['file:///a/my file.txt', 'my file.txt', '.txt'],
      ['file:///a/b.txt?q=1.png', 'b.txt', '.txt'],
      ['file:///a/b.txt#h.png', 'b.txt', '.txt'],
    ])('basename and extname of %s are %j and %j', (uri, expectedBasename, expectedExtname) => {
      expect(PathUtilities.basename(uri)).toBe(expectedBasename);
      expect(PathUtilities.extname(uri)).toBe(expectedExtname);
      expect(urlConstructions).toBeGreaterThan(0);
    });

    it('reads dirname of a URI that needs encoding', () => {
      expect(PathUtilities.dirname('file:///a%20b/c.txt')).toBe('file:///a%20b');
      expect(PathUtilities.dirname('file:///a/b//c.txt')).toBe('file:///a/b/');
      expect(urlConstructions).toBeGreaterThan(0);
    });

    it('throws for a segment that is not a string', () => {
      expect(() => PathUtilities.join('file:///a/b', 5 as unknown as string)).toThrow(TypeError);
      expect(() => PathUtilities.join('file:///a/b', 5 as unknown as string, 'c')).toThrow(
        TypeError
      );
    });

    it('handles paths that are not URIs', () => {
      expect(PathUtilities.join('/a/b', 'c')).toBe('/a/b/c');
      expect(PathUtilities.basename('/a/b.txt')).toBe('b.txt');
      expect(PathUtilities.extname('/a/b.txt')).toBe('.txt');
    });
  });
});

import { PathUtilities } from '../pathUtilities';

const DOCUMENTS =
  'file:///var/mobile/Containers/Data/Application/6E0C-AB12/Documents/ExponentExperienceData/@anonymous/app-1a2b/';

describe('PathUtilities without URL parsing', () => {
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

  it('joins a plain file URI and plain segments', () => {
    expect(PathUtilities.join(DOCUMENTS, 'users', 'u1', 'index.json')).toBe(
      `${DOCUMENTS}users/u1/index.json`
    );
    expect(PathUtilities.join(DOCUMENTS.slice(0, -1), 'a.b_c~d-e')).toBe(`${DOCUMENTS}a.b_c~d-e`);
    expect(urlConstructions).toBe(0);
  });

  it('reads basename and extname of a plain file URI', () => {
    expect(PathUtilities.basename(`${DOCUMENTS}notes.txt`)).toBe('notes.txt');
    expect(PathUtilities.extname(`${DOCUMENTS}notes.txt`)).toBe('.txt');
    expect(urlConstructions).toBe(0);
  });
});

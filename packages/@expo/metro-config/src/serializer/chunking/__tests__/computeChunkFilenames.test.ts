import { Chunk } from '../Chunk';
import { precomputeChunkFilenames } from '../computeChunkFilenames';

function createChunk({
  name,
  code,
  dev = true,
  exporting = true,
}: {
  name: string;
  code: string;
  dev?: boolean;
  exporting?: boolean;
}) {
  const chunk = new Chunk(
    name,
    new Set(),
    { transformOptions: { platform: 'web', customTransformOptions: {} } } as any,
    {
      dev,
      serverRoot: '/app',
      serializerOptions: { exporting },
    } as any,
    { getAsyncChunkTargets: () => new Set() } as any,
    true
  );
  jest.spyOn(chunk, 'serializeToCode').mockReturnValue({ code, paths: {} } as any);
  return chunk;
}

describe(precomputeChunkFilenames, () => {
  it('gives same-basename dev-export chunks distinct filenames', () => {
    const rootLayout = createChunk({ name: '/app/app/_layout.tsx', code: 'root layout' });
    const tabsLayout = createChunk({
      name: '/app/app/(tabs)/_layout.tsx',
      code: 'tabs layout',
    });
    const chunks = new Set([rootLayout, tabsLayout]);

    const { filenamesByChunk } = precomputeChunkFilenames({
      chunks,
      chunksByPath: new Map([...chunks].map((chunk) => [chunk.name, chunk])),
      serializerConfig: {},
      recomputeChunkNames: true,
    });

    const filenames = [...filenamesByChunk.values()];
    expect(new Set(filenames).size).toBe(2);
    // md5('') — the collision hash from #55861.
    expect(filenames.join('\n')).not.toContain('d41d8cd98f00b204e9800998ecf8427e');
  });

  it('does not serialize chunk contents for the dev server', () => {
    const chunk = createChunk({
      name: '/app/app/_layout.tsx',
      code: 'root layout',
      exporting: false,
    });

    expect(chunk.getStableChunkSource({})).toBe('');
    expect(chunk.serializeToCode).not.toHaveBeenCalled();
  });

  it('hashes chunk contents for production exports', () => {
    const chunk = createChunk({
      name: '/app/app/_layout.tsx',
      code: 'root layout',
      dev: false,
    });

    expect(chunk.getStableChunkSource({})).toBe('root layout');
  });
});

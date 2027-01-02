import { evaluate } from '@mdx-js/mdx';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as runtime from 'react/jsx-runtime';
import remarkFrontmatter from 'remark-frontmatter';
import remarkMDXFrontmatter from 'remark-mdx-frontmatter';
import { u } from 'unist-builder';

import remarkCreateStaticProps from './remark-create-static-props.js';
import exportFilePath from './remark-export-file-path.js';

const DOCS_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(readFileSync(path.join(DOCS_ROOT, 'package.json'), 'utf8'));
const LATEST_VERSION = `v${version}`;

describe('remarkExportFilePath', () => {
  it('stores the path of a page file in file.data without adding an ESM export', () => {
    const { tree, filePath } = transform('pages/build/introduction.mdx');
    expect(filePath).toBe('build/introduction.mdx');
    expect(tree.children).toHaveLength(0);
  });

  it('stores the path of a directory index file', () => {
    expect(transform('pages/eas/metadata/index.mdx').filePath).toBe('eas/metadata/index.mdx');
  });

  it('maps a latest page to unversioned when the unversioned file exists', () => {
    expect(transform('pages/versions/latest/index.mdx').filePath).toBe(
      'versions/unversioned/index.mdx'
    );
  });

  it('falls back to the latest SDK version when a latest page is absent from unversioned', () => {
    expect(transform('pages/versions/latest/sdk/removed-package.mdx').filePath).toBe(
      `versions/${LATEST_VERSION}/sdk/removed-package.mdx`
    );
  });

  it('keeps explicit versioned pages and non-root latest segments unchanged', () => {
    expect(transform(`pages/versions/${LATEST_VERSION}/sdk/ui/index.mdx`).filePath).toBe(
      `versions/${LATEST_VERSION}/sdk/ui/index.mdx`
    );
    expect(transform('pages/guides/versions/latest/overview.mdx').filePath).toBe(
      'guides/versions/latest/overview.mdx'
    );
  });

  it('normalizes backslash path separators', () => {
    expect(transform('pages/eas\\metadata\\index.mdx').filePath).toBe('eas/metadata/index.mdx');
  });

  it('skips files outside pages and files missing path metadata', () => {
    expect(transform('scenes/eas-functions/_checkout.mdx').filePath).toBeUndefined();

    const tree = u('root', []);
    const missingPathFile = { cwd: DOCS_ROOT, data: {} };
    exportFilePath()(tree, missingPathFile);
    expect(missingPathFile.data.filePath).toBeUndefined();

    const missingCwdFile = { path: path.join(DOCS_ROOT, 'pages/guides/overview.mdx'), data: {} };
    exportFilePath()(tree, missingCwdFile);
    expect(missingCwdFile.data.filePath).toBeUndefined();
  });

  it('injects filePath into getStaticProps without colliding with page exports', async () => {
    const mod = await evaluate(
      {
        value: '---\ntitle: Metadata\n---\n\nexport const filePath = "custom";\n\nHello\n',
        cwd: DOCS_ROOT,
        path: path.join(DOCS_ROOT, 'pages/eas/metadata/index.mdx'),
      },
      {
        ...runtime,
        remarkPlugins: [
          remarkFrontmatter,
          [remarkMDXFrontmatter, { name: 'meta' }],
          exportFilePath,
          [remarkCreateStaticProps, '{ meta: meta || {}, headings: [] }'],
        ],
      }
    );

    expect(mod.filePath).toBe('custom');
    expect(mod.getStaticProps()).toEqual({
      props: {
        meta: { title: 'Metadata', filePath: 'eas/metadata/index.mdx' },
        headings: [],
      },
    });
  });

  it('omits filePath from getStaticProps for scene files outside pages', async () => {
    const mod = await evaluate(
      {
        value: 'Scene body\n',
        cwd: DOCS_ROOT,
        path: path.join(DOCS_ROOT, 'scenes/eas-functions/_checkout.mdx'),
      },
      {
        ...runtime,
        remarkPlugins: [
          remarkFrontmatter,
          [remarkMDXFrontmatter, { name: 'meta' }],
          exportFilePath,
          [remarkCreateStaticProps, '{ meta: meta || {}, headings: [] }'],
        ],
      }
    );

    const { props } = mod.getStaticProps();
    expect(props.meta).toEqual({});
    expect('filePath' in props.meta).toBe(false);
  });
});

function transform(relativeToDocsRoot) {
  const tree = u('root', []);
  const file = {
    cwd: DOCS_ROOT,
    path: path.join(DOCS_ROOT, relativeToDocsRoot),
    data: {},
  };
  exportFilePath()(tree, file);
  return { tree, filePath: file.data.filePath };
}

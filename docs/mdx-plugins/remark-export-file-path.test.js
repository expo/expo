import path from 'node:path';
import { u } from 'unist-builder';

import exportFilePath from './remark-export-file-path.js';

describe('exports constant', () => {
  it('with the path of a page file', () => {
    expect(transform('build/introduction.mdx')).toBe('build/introduction.mdx');
  });

  it('with the path of a directory index file', () => {
    expect(transform('eas/metadata/index.mdx')).toBe('eas/metadata/index.mdx');
  });

  it('with the unversioned file for a latest page', () => {
    expect(transform('versions/latest/sdk/ui/index.mdx')).toBe(
      'versions/unversioned/sdk/ui/index.mdx'
    );
  });

  it('with the versioned file for a latest page removed from unversioned', () => {
    expect(transform('versions/latest/sdk/removed-package.mdx')).toMatch(
      /^versions\/v\d+\.0\.0\/sdk\/removed-package\.mdx$/
    );
  });
});

function transform(pagePath) {
  const tree = u('root', []);
  exportFilePath()(tree, { cwd: process.cwd(), path: path.resolve('pages', pagePath) });
  const [declaration] = tree.children[0].data.estree.body[0].declaration.declarations;
  expect(declaration.id.name).toBe('filePath');
  return declaration.init.value;
}

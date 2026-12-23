import { parse } from 'acorn';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const { LATEST_VERSION } = JSON.parse(
  readFileSync(path.join(process.cwd(), 'public/static/constants/versions.json'), 'utf8')
);

const LATEST_DIRECTORY = 'versions/latest/';

export default function remarkExportFilePath() {
  return (tree, file) => {
    const pagesDirectory = path.join(file.cwd, 'pages');
    const pagePath = path.relative(pagesDirectory, file.path).replaceAll('\\', '/');
    const filePath = resolveSourcePath(pagePath, pagesDirectory);

    tree.children.push({
      type: 'mdxjsEsm',
      data: {
        estree: parse(`export const filePath = ${JSON.stringify(filePath)};`, {
          sourceType: 'module',
          ecmaVersion: 2022,
        }),
      },
    });
  };
}

function resolveSourcePath(pagePath, pagesDirectory) {
  const unversionedPath = pagePath.replace(LATEST_DIRECTORY, 'versions/unversioned/');
  return existsSync(path.join(pagesDirectory, unversionedPath))
    ? unversionedPath
    : pagePath.replace(LATEST_DIRECTORY, `versions/${LATEST_VERSION}/`);
}

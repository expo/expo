import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { version } = JSON.parse(
  readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../package.json'), 'utf8')
);

const LATEST_VERSION = `v${version}`;
const LATEST_DIRECTORY = 'versions/latest/';

export default function remarkExportFilePath() {
  return (_tree, file) => {
    if (!file?.cwd || !file?.path) {
      return;
    }

    const pagesDirectory = path.join(file.cwd, 'pages');
    const relativePath = path.relative(pagesDirectory, file.path);
    if (!relativePath || path.isAbsolute(relativePath)) {
      return;
    }

    const pagePath = relativePath.replaceAll('\\', '/');
    if (pagePath === '..' || pagePath.startsWith('../')) {
      return;
    }

    file.data ??= {};
    file.data.filePath = resolveSourcePath(pagePath, pagesDirectory);
  };
}

function resolveSourcePath(pagePath, pagesDirectory) {
  if (!pagePath.startsWith(LATEST_DIRECTORY)) {
    return pagePath;
  }

  const suffix = pagePath.slice(LATEST_DIRECTORY.length);
  const unversionedPath = `versions/unversioned/${suffix}`;
  return existsSync(path.join(pagesDirectory, unversionedPath))
    ? unversionedPath
    : `versions/${LATEST_VERSION}/${suffix}`;
}

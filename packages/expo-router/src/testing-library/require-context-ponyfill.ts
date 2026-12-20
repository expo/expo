// @ts-ignore: types node
import fs from 'node:fs';
// @ts-ignore: types node
import path from 'node:path';

import type { RequireContext } from '../types';

export interface RequireContextPonyFill extends RequireContext {
  __add(file: string): void;
  __delete(file: string): void;
}

export default function requireContext(
  base = '.',
  scanSubDirectories = true,
  regularExpression = /\.[tj]sx?$/,
  files: Record<string, unknown> = {}
) {
  const baseTarget = path.resolve(base);
  const ancestors = new Set<string>();

  function readDirectory(target: string, directory: string = '') {
    if (ancestors.has(target)) {
      return;
    }
    ancestors.add(target);

    const entries = fs.readdirSync(target, { withFileTypes: true });
    for (const entry of entries) {
      const relativePath = directory ? path.join(directory, entry.name) : entry.name;
      if (entry.isFile()) {
        const posixPath = `./${relativePath.split(path.sep).join('/')}`;
        if (regularExpression.test(posixPath)) {
          files[posixPath] = true;
        }
      } else if (scanSubDirectories && entry.name !== 'node_modules') {
        const childTarget = path.join(target, entry.name);
        if (entry.isDirectory()) {
          readDirectory(childTarget, relativePath);
        } else if (entry.isSymbolicLink() && fs.existsSync(childTarget)) {
          const linkedTarget = fs.realpathSync(childTarget);
          if (fs.statSync(linkedTarget).isDirectory()) {
            readDirectory(linkedTarget, relativePath);
          }
        }
      }
    }

    ancestors.delete(target);
  }

  if (fs.existsSync(baseTarget)) {
    readDirectory(fs.realpathSync(baseTarget));
  }

  const context: RequireContextPonyFill = Object.assign(
    function Module(file: string) {
      return require(path.join(base, file));
    },
    {
      keys: () => Object.keys(files),
      resolve: (key: string) => key,
      id: '0',
      __add(file: string) {
        files[file] = true;
      },
      __delete(file: string) {
        delete files[file];
      },
    }
  );

  return context;
}

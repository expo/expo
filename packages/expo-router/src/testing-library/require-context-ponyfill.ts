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

  function addFile(relativePath: string) {
    const posixPath = `./${relativePath.split(path.sep).join('/')}`;
    if (regularExpression.test(posixPath)) {
      files[posixPath] = true;
    }
  }

  function readDirectory(target: string, directory: string = '') {
    if (ancestors.has(target)) {
      return;
    }
    ancestors.add(target);
    try {
      for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
        const relativePath = directory ? path.join(directory, entry.name) : entry.name;
        const childTarget = path.join(target, entry.name);
        const canScan = scanSubDirectories && entry.name !== 'node_modules';
        if (entry.isFile()) {
          addFile(relativePath);
        } else if (entry.isDirectory()) {
          if (canScan) {
            readDirectory(childTarget, relativePath);
          }
        } else if (entry.isSymbolicLink()) {
          let stats;
          try {
            stats = fs.statSync(childTarget);
          } catch {
            continue;
          }
          if (stats.isFile()) {
            addFile(relativePath);
          } else if (stats.isDirectory() && canScan) {
            readDirectory(fs.realpathSync(childTarget), relativePath);
          }
        }
      }
    } finally {
      ancestors.delete(target);
    }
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
      id: base,
      __add: (file: string) => {
        files[file] = true;
      },
      __delete: (file: string) => {
        delete files[file];
      },
    }
  );

  return context;
}

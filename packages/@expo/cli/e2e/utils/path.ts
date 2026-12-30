import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * The temporary directory to use when testing projects.
 * This resolves the `EXPO_E2E_TEMP_DIR` environment variable, or uses `os.tempDir()`.
 */
export const TEMP_DIR = process.env.EXPO_E2E_TEMP_DIR
  ? path.resolve(process.env.EXPO_E2E_TEMP_DIR)
  : os.tmpdir();

/** Generate a random temporary directory path */
export function getTemporaryPath() {
  return path.join(TEMP_DIR, Math.random().toString(36).substring(2));
}

/**
 * Link each package of `fromModules` into `<projectRoot>/node_modules`.
 * Do not link the `node_modules` folder itself. pnpm creates relative package links, and on Windows
 * a file behind a relative link is not found (ENOENT) when the path goes through another link.
 */
export async function linkNodeModulesAsync(fromModules: string, projectRoot: string) {
  const linkFolder = async (from: string, to: string) => {
    await fs.promises.mkdir(to, { recursive: true });
    for (const name of await fs.promises.readdir(from)) {
      const source = path.join(from, name);
      if (name.startsWith('@')) {
        await linkFolder(source, path.join(to, name));
      } else if ((await fs.promises.stat(source)).isDirectory()) {
        const target = await fs.promises.realpath(source);
        await fs.promises.symlink(target, path.join(to, name), 'junction');
      }
    }
  };
  await linkFolder(fromModules, path.join(projectRoot, 'node_modules'));
}

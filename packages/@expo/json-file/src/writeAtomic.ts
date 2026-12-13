import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

function getTarget(filename: string, data: string | Buffer) {
  const hash = createHash('sha256').update(data).digest('base64url');
  return `${filename}.${hash}`;
}

// rename() replaces a symlink with a regular file, and the temporary file is
// created as 0o644. Follow a link and reuse the destination mode so a shared
// app.json stays linked and a 0o600 config stays 0o600.
function resolveDestination(filename: string): { path: string; mode?: number } {
  let current: fs.Stats;
  try {
    current = fs.lstatSync(filename);
  } catch (error: any) {
    if (error?.code === 'ENOENT') {
      return { path: filename };
    }
    throw error;
  }

  if (!current.isSymbolicLink()) {
    return { path: filename, mode: current.mode & 0o777 };
  }

  let target: string;
  try {
    target = path.resolve(fs.realpathSync(filename));
  } catch (error: any) {
    if (error?.code !== 'ENOENT') {
      throw error;
    }
    target = path.resolve(path.dirname(filename), fs.readlinkSync(filename));
  }

  try {
    return { path: target, mode: fs.statSync(target).mode & 0o777 };
  } catch (error: any) {
    if (error?.code === 'ENOENT') {
      return { path: target };
    }
    throw error;
  }
}

export interface WriteFileAtomicOptions {
  mode?: fs.Mode;
}

export function writeFileAtomicSync(
  filename: string,
  data: string | Buffer,
  options: WriteFileAtomicOptions = {}
): void {
  const destination = resolveDestination(filename);
  const mode = options.mode !== undefined ? options.mode : destination.mode;
  const tmpfile = getTarget(destination.path, data);
  fs.writeFileSync(tmpfile, data, mode !== undefined ? { mode } : undefined);
  fs.renameSync(tmpfile, destination.path);
  if (mode !== undefined) {
    fs.chmodSync(destination.path, mode);
  }
}

export async function writeFileAtomic(
  filename: string,
  data: string | Buffer,
  options: WriteFileAtomicOptions = {}
): Promise<void> {
  const destination = resolveDestination(filename);
  const mode = options.mode !== undefined ? options.mode : destination.mode;
  const tmpfile = getTarget(destination.path, data);
  await fs.promises.writeFile(tmpfile, data, mode !== undefined ? { mode } : undefined);
  await fs.promises.rename(tmpfile, destination.path);
  if (mode !== undefined) {
    await fs.promises.chmod(destination.path, mode);
  }
}

import { createHash } from 'node:crypto';
import * as fs from 'node:fs';

function getTarget(filename: string, data: string | Buffer) {
  const hash = createHash('sha256').update(data).digest('base64url');
  return `${filename}.${hash}`;
}

export interface WriteFileAtomicOptions {
  mode?: fs.Mode;
}

// The rename replaces the destination, so without this the new file would
// get the default mode instead of the mode of the file it replaces.
function getExistingModeSync(filename: string): fs.Mode | undefined {
  try {
    return fs.statSync(filename).mode & 0o7777;
  } catch (error: any) {
    if (error?.code === 'ENOENT') {
      return undefined;
    }
    throw error;
  }
}

async function getExistingMode(filename: string): Promise<fs.Mode | undefined> {
  try {
    return (await fs.promises.stat(filename)).mode & 0o7777;
  } catch (error: any) {
    if (error?.code === 'ENOENT') {
      return undefined;
    }
    throw error;
  }
}

export function writeFileAtomicSync(
  filename: string,
  data: string | Buffer,
  options: WriteFileAtomicOptions = {}
): void {
  const mode = options.mode ?? getExistingModeSync(filename);
  const tmpfile = getTarget(filename, data);
  fs.writeFileSync(tmpfile, data, mode !== undefined ? { mode } : undefined);
  fs.renameSync(tmpfile, filename);
  // The mode passed to writeFileSync is masked by the umask, so chmod after
  // the rename to apply the requested or preserved mode exactly.
  if (mode !== undefined) {
    fs.chmodSync(filename, mode);
  }
}

export async function writeFileAtomic(
  filename: string,
  data: string | Buffer,
  options: WriteFileAtomicOptions = {}
): Promise<void> {
  const mode = options.mode ?? (await getExistingMode(filename));
  const tmpfile = getTarget(filename, data);
  await fs.promises.writeFile(tmpfile, data, mode !== undefined ? { mode } : undefined);
  await fs.promises.rename(tmpfile, filename);
  if (mode !== undefined) {
    await fs.promises.chmod(filename, mode);
  }
}

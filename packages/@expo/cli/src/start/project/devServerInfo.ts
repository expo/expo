import fs from 'fs';
import path from 'path';

import { ensureDotExpoProjectDirectoryInitialized } from './dotExpo';

const FILE_NAME = 'dev-server.json';

export interface DevServerInfo {
  url: string;
  pid: number;
}

/** Records the running dev server in the project's `.expo` directory, for tools on this device. */
export function writeDevServerInfo(projectRoot: string, info: DevServerInfo): void {
  const dotExpoDir = ensureDotExpoProjectDirectoryInitialized(projectRoot);
  fs.writeFileSync(path.join(dotExpoDir, FILE_NAME), JSON.stringify(info));
}

/** Removes the record of the dev server at `url`, unless another dev server has replaced it. */
export function removeDevServerInfo(projectRoot: string, url: string): void {
  if (readDevServerInfo(projectRoot)?.url === url) {
    fs.rmSync(path.join(projectRoot, '.expo', FILE_NAME), { force: true });
  }
}

/** Returns the record of the project's dev server, unless the dev server that wrote it is gone. */
export function readDevServerInfo(projectRoot: string): DevServerInfo | null {
  try {
    const info = JSON.parse(fs.readFileSync(path.join(projectRoot, '.expo', FILE_NAME), 'utf8'));
    return typeof info?.url === 'string' && isProcessRunning(info.pid) ? info : null;
  } catch {
    return null;
  }
}

function isProcessRunning(pid: unknown): boolean {
  if (typeof pid !== 'number') {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // The process exists and belongs to another user.
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

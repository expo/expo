import fs from 'fs';
import path from 'path';

import { ensureDotExpoProjectDirectoryInitialized } from './dotExpo';

const FILE_NAME = 'dev-server.json';

export interface DevServerInfo {
  url: string;
}

/** Records the running dev server in the project's `.expo` directory, for tools on this device. */
export function writeDevServerInfo(projectRoot: string, info: DevServerInfo): void {
  const dotExpoDir = ensureDotExpoProjectDirectoryInitialized(projectRoot);
  fs.writeFileSync(path.join(dotExpoDir, FILE_NAME), JSON.stringify(info));
}

export function removeDevServerInfo(projectRoot: string): void {
  fs.rmSync(path.join(projectRoot, '.expo', FILE_NAME), { force: true });
}

export function readDevServerInfo(projectRoot: string): DevServerInfo | null {
  try {
    const info = JSON.parse(fs.readFileSync(path.join(projectRoot, '.expo', FILE_NAME), 'utf8'));
    return typeof info?.url === 'string' ? info : null;
  } catch {
    return null;
  }
}

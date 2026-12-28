import type FileMap from '@expo/metro/metro-file-map';
import type { ChangeEvent } from '@expo/metro/metro-file-map/flow-types';
import type MetroServer from '@expo/metro/metro/Server';
import path from 'path';

import type { ServerLike } from '../BundlerDevServer';
import { debugEvent } from './typegenEvents';

type EventType = 'add' | 'change' | 'delete';

export interface MetroWatchTypeScriptFilesOptions {
  projectRoot: string;
  metro: MetroServer;
  server: ServerLike;
  /* Include tsconfig.json in the watcher */
  tsconfig?: boolean;
  callback(filePath: string, eventType: EventType): void;
  /* Array of eventTypes to watch. Defaults to all events */
  eventTypes?: EventType[];
  /* Throttle the callback. When true and a group of events are received, callback it will only be called with the
   * first event */
  throttle?: boolean;
}

/**
 * Use the native file watcher / Metro ruleset to detect if a
 * TypeScript file is added to the project during development.
 */
export function metroWatchTypeScriptFiles({
  metro,
  server,
  projectRoot,
  callback,
  tsconfig = false,
  throttle = false,
  eventTypes = ['add', 'change', 'delete'],
}: MetroWatchTypeScriptFilesOptions): () => void {
  // TODO(@kitten): Having both this and `./waitForMetroToObserveTypeScriptFile.ts` is pointless
  // These are both too specialised. This is also an overeager abstraction over a specific pattern
  // rather than generically wrapping the watcher's own listener with a constant interface
  // TODO(@kitten): This is highly inefficient. We shouldn't watch all changes to determine this
  // and instead use startup heuristic and do a pre-bundling check
  const watcher = metro.getBundler().getBundler().getWatcher() as FileMap;

  // TODO(@kitten): This is incorrect since it won't cover everything and also duplicates `configWatcher`
  // in `./withMetroMultiPlatform.ts`
  const tsconfigPath = path.join(projectRoot, 'tsconfig.json');

  const watchAdd = eventTypes.includes('add');
  const watchChange = eventTypes.includes('change');
  const watchDelete = eventTypes.includes('delete');

  const listener = ({ changes, rootDir }: ChangeEvent) => {
    const isQualifiedChange = (relativePath: string, filePath: string) => {
      if (/node_modules/.test(relativePath)) {
        return false;
      } else if (/\.d\.ts$/.test(relativePath)) {
        return false;
      } else if (
        // If the user adds a TypeScript file to the observable files in their project.
        /\.tsx?$/.test(relativePath) ||
        // Or if the user adds a tsconfig.json file to the project root.
        (tsconfig && filePath === tsconfigPath)
      ) {
        return true;
      } else {
        return false;
      }
    };

    if (watchAdd) {
      for (const [relativePath] of changes.addedFiles) {
        const filePath = path.resolve(rootDir, relativePath);
        if (isQualifiedChange(relativePath, filePath)) {
          debugEvent('ts_file_changed', { path: debugEvent.path(relativePath), eventType: 'add' });
          callback(filePath, 'add');
          if (throttle) return;
        }
      }
    }

    if (watchChange) {
      for (const [relativePath] of changes.modifiedFiles) {
        const filePath = path.resolve(rootDir, relativePath);
        if (isQualifiedChange(relativePath, filePath)) {
          debugEvent('ts_file_changed', {
            path: debugEvent.path(relativePath),
            eventType: 'change',
          });
          callback(filePath, 'change');
          if (throttle) return;
        }
      }
    }

    if (watchDelete) {
      for (const [relativePath] of changes.removedFiles) {
        const filePath = path.resolve(rootDir, relativePath);
        if (isQualifiedChange(relativePath, filePath)) {
          debugEvent('ts_file_changed', {
            path: debugEvent.path(relativePath),
            eventType: 'delete',
          });
          callback(filePath, 'delete');
          if (throttle) return;
        }
      }
    }
  };
  watcher.addListener('change', listener);
  watcher.addListener('add', listener);

  const off = () => {
    watcher.removeListener('change', listener);
    watcher.removeListener('add', listener);
  };

  server.addListener?.('close', off);
  return off;
}

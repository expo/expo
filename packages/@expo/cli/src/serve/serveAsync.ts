import JsonFile from '@expo/json-file';
import chalk from 'chalk';
import connect from 'connect';
import http from 'node:http';
import path from 'node:path';
import send from 'send';

import type { StaticManifest } from '../export/static';
import * as Log from '../log';
import { directoryExistsAsync, fileExistsAsync } from '../utils/dir';
import { CommandError } from '../utils/errors';
import { findUpProjectRootOrAssert } from '../utils/findUp';
import { loadEnvFiles } from '../utils/nodeEnv';
import { resolveMetroPortAsync } from '../utils/port';
import { createRequestHandler } from './adapter';
import { applyStaticHeaders, loadStaticManifestAsync, resolveStaticHeaders } from './static';

type Options = {
  port?: number;
  isDefaultDirectory: boolean;
};

// Start a basic http server
export async function serveAsync(inputDir: string, options: Options) {
  const projectRoot = findUpProjectRootOrAssert(inputDir);

  loadEnvFiles(projectRoot, { mode: 'production' });

  const port = await resolveMetroPortAsync(projectRoot, {
    defaultPort: options.port,
    fallbackPort: 8081,
  });

  if (port == null) {
    throw new CommandError('Could not start server. Port is not available.');
  }
  options.port = port;

  const serverDist = options.isDefaultDirectory ? path.join(inputDir, 'dist') : inputDir;
  //  TODO: `.expo/server/ios`, `.expo/server/android`, etc.

  if (!(await directoryExistsAsync(serverDist))) {
    throw new CommandError(
      `The server directory ${serverDist} does not exist. Run \`npx expo export\` first.`
    );
  }

  const isStatic = await isStaticExportAsync(serverDist);

  if (!isStatic && (await isDevelopmentExportAsync(serverDist))) {
    throw new CommandError(
      'This export was built for development with `expo export --dev`, but `expo serve` only runs production exports. Export your app again without `--dev`.'
    );
  }

  Log.log(chalk.dim(`Starting ${isStatic ? 'static ' : ''}server in ${serverDist}`));

  if (isStatic) {
    await startStaticServerAsync(serverDist, options);
  } else {
    await startDynamicServerAsync(serverDist, options);
  }
  Log.log(`Server running at http://localhost:${options.port}`);
  // Detect the type of server we need to setup:
}

async function startStaticServerAsync(dist: string, options: Options) {
  const staticManifest = await loadStaticManifestAsync(dist);
  const server = http.createServer(createStaticRequestHandler(dist, staticManifest));
  server.listen(options.port!);
}

export function createStaticRequestHandler(
  dist: string,
  staticManifest: StaticManifest<RegExp> | null
): http.RequestListener {
  return (req, res) => {
    const filePath = decodeRequestPath(req.url);
    if (filePath == null) {
      res.statusCode = 400;
      res.end('Bad Request');
      return;
    }

    send(req, filePath, {
      root: dist,
      index: 'index.html',
      extensions: ['html'],
    })
      .on('headers', (res: http.ServerResponse, resolvedPath: string) => {
        // If `headers` and `pageHeaders` don't exist in the manifest, do nothing
        if (!staticManifest?.headers && !staticManifest?.pageHeaders?.length) {
          return;
        }
        // Headers only apply to page responses and loader data files, never to other static assets.
        if (!resolvedPath.endsWith('.html') && !filePath.startsWith('/_expo/loaders/')) {
          return;
        }

        applyStaticHeaders(res, resolveStaticHeaders(staticManifest, filePath));
      })
      .on('error', (err: any) => {
        if (err.status === 404) {
          res.statusCode = 404;
          res.end('Not Found');
          return;
        }
        res.statusCode = err.status || 500;
        res.end('Internal Server Error');
      })
      .pipe(res);
  };
}

function decodeRequestPath(url: string | undefined): string | null {
  try {
    return decodeURI(url?.split('?')[0] ?? '');
  } catch {
    return null;
  }
}

async function startDynamicServerAsync(dist: string, options: Options) {
  const middleware = connect();

  const staticDirectory = path.join(dist, 'client');
  const serverDirectory = path.join(dist, 'server');

  const serverHandler = createRequestHandler({ build: serverDirectory });

  // DOM component CORS support
  middleware.use((req, res, next) => {
    // TODO: Only when origin is `file://` (iOS), and Android equivalent.

    // Required for DOM components security in release builds.

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Origin, X-Requested-With, Content-Type, Accept, expo-platform'
    );

    // Handle OPTIONS preflight requests
    if (req.method === 'OPTIONS') {
      res.statusCode = 200;
      res.end();
      return;
    }
    next();
  });

  middleware.use((req, res, next) => {
    if (!req?.url || (req.method !== 'GET' && req.method !== 'HEAD')) {
      return next();
    }

    const pathname = canParseURL(req.url) ? new URL(req.url).pathname : req.url;
    if (!pathname) {
      return next();
    }

    const stream = send(req, pathname, {
      root: staticDirectory,
      extensions: ['html'],
    });

    // add file listener for fallthrough
    let forwardError = false;
    stream.on('file', function onFile() {
      // once file is determined, always forward error
      forwardError = true;
    });

    // forward errors
    stream.on('error', function error(err: any) {
      if (forwardError || !(err.statusCode < 500)) {
        next(err);
        return;
      }

      next();
    });

    // pipe
    stream.pipe(res);
  });

  middleware.use(serverHandler);

  middleware.listen(options.port!);
}

function canParseURL(url: string): boolean {
  try {
    // eslint-disable-next-line no-new
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

async function isDevelopmentExportAsync(dist: string): Promise<boolean> {
  const manifest = await JsonFile.readAsync(path.join(dist, 'server/_expo/routes.json'));
  return manifest.mode === 'development';
}

async function isStaticExportAsync(dist: string): Promise<boolean> {
  const routesFile = path.join(dist, `server/_expo/routes.json`);
  return !(await fileExistsAsync(routesFile));
}

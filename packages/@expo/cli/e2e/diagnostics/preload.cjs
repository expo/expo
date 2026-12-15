const { channel } = require('node:diagnostics_channel');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { isMainThread, parentPort, workerData, Worker } = require('node:worker_threads');

if (!isMainThread && workerData?.expoDiagnostic) {
  monitorMainThread();
} else if (
  isMainThread &&
  process.env.EXPO_CI_DIAGNOSTIC_DIR &&
  process.argv[1]?.replaceAll('\\', '/').includes('/cli/bin/cli')
) {
  installDiagnostics();
}

function installDiagnostics() {
  const directory = process.env.EXPO_CI_DIAGNOSTIC_DIR;
  fs.mkdirSync(directory, { recursive: true });
  const logPath = path.join(directory, `${process.pid}.jsonl`);
  const worker = new Worker(__filename, {
    execArgv: [],
    workerData: { expoDiagnostic: true, directory },
  });
  const start = Date.now();
  let sequence = 0;

  function record(event) {
    const entry = {
      ...event,
      sequence: ++sequence,
      pid: process.pid,
      elapsedMs: Date.now() - start,
    };
    fs.appendFileSync(logPath, JSON.stringify(entry) + '\n');
    process.stderr.write(`[ci-diagnostic] ${JSON.stringify(entry)}\n`);
    worker.postMessage({ progress: Date.now() });
    return sequence;
  }

  global.__expoCiDiagnostic = record;
  channel('expo:ci-diagnostic').subscribe(record);
  const emit = EventEmitter.prototype.emit;
  EventEmitter.prototype.emit = function diagnosticEmit(name, ...args) {
    const change = args[0];
    if (
      name === 'change' &&
      typeof change?.rootDir === 'string' &&
      typeof change.changes?.addedFiles?.[Symbol.iterator] === 'function' &&
      typeof change.changes.modifiedFiles?.[Symbol.iterator] === 'function' &&
      typeof change.changes.removedFiles?.[Symbol.iterator] === 'function'
    ) {
      record({
        phase: 'files:change',
        rootDir: change.rootDir,
        added: Array.from(change.changes.addedFiles, ([filename]) => filename),
        modified: Array.from(change.changes.modifiedFiles, ([filename]) => filename),
        removed: Array.from(change.changes.removedFiles, ([filename]) => filename),
      });
    }
    return Reflect.apply(emit, this, [name, ...args]);
  };
  worker.on('error', (error) => record({ phase: 'probe:error', error: error.stack }));
  worker.on('message', (event) => {
    if (event.phase === 'probe:quiet') {
      record({
        ...event,
        resources: process.getActiveResourcesInfo(),
        memory: process.memoryUsage(),
        cpu: process.cpuUsage(),
      });
      process.report.excludeEnv = true;
      process.report.excludeNetwork = true;
      // Worker reports retain their own environment even when the main report excludes it.
      const report = JSON.stringify(process.report.getReport(), (key, value) =>
        key === 'environmentVariables' ? undefined : value
      );
      fs.writeFileSync(path.join(directory, `${process.pid}.report.json`), report);
    }
  });
  worker.unref();
  record({ phase: 'probe:start', argv: process.argv, node: process.version });
}

function monitorMainThread() {
  let lastProgress = Date.now();
  let captured = false;
  parentPort.on('message', (message) => {
    lastProgress = message.progress;
  });
  const timer = setInterval(() => {
    if (!captured && Date.now() - lastProgress >= 60_000) {
      captured = true;
      parentPort.postMessage({ phase: 'probe:quiet', idleMs: Date.now() - lastProgress });
      captureMainThread().catch((error) => {
        fs.writeFileSync(
          path.join(workerData.directory, `${process.pid}.inspector-error.txt`),
          error.stack
        );
      });
      clearInterval(timer);
    }
  }, 1000);
}

async function captureMainThread() {
  const { Session } = require('node:inspector/promises');
  const { setTimeout } = require('node:timers/promises');
  const session = new Session();
  session.connectToMainThread();
  try {
    await session.post('Debugger.enable');
    session.on('Debugger.paused', async ({ params }) => {
      // Resume before writing so diagnostic I/O cannot extend the debugger pause.
      await session.post('Debugger.resume');
      const stack = {
        reason: params.reason,
        frames: params.callFrames.map(({ functionName, url, location }) => ({
          functionName,
          url,
          location,
        })),
        asyncStackTrace: params.asyncStackTrace,
      };
      fs.writeFileSync(
        path.join(workerData.directory, `${process.pid}.stack.json`),
        JSON.stringify(stack, null, 2)
      );
    });
    await session.post('Debugger.pause');
    await session.post('Profiler.enable');
    await session.post('Profiler.start');
    await setTimeout(10_000);
    const { profile } = await session.post('Profiler.stop');
    fs.writeFileSync(
      path.join(workerData.directory, `${process.pid}.cpuprofile`),
      JSON.stringify(profile)
    );
  } finally {
    session.disconnect();
    parentPort.close();
  }
}

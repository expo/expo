import spawnAsync from '@expo/spawn-async';

const SIGNALS = ['SIGINT', 'SIGTERM'] as const;

export async function spawnBuildAsync(
  command: string,
  args: string[],
  options: spawnAsync.SpawnOptions
): Promise<void> {
  const promise = spawnAsync(command, args, options);
  let signal: NodeJS.Signals | undefined;
  const forward = (received: NodeJS.Signals) => {
    signal = received;
    promise.child.kill(received);
  };
  const listeners = SIGNALS.map((name) => [name, process.listeners(name)] as const);
  for (const name of SIGNALS) {
    process.removeAllListeners(name);
    process.on(name, forward);
  }
  try {
    await promise;
  } catch (error: any) {
    error.signal ??= signal;
    error.receivedSignal = signal;
    throw error;
  } finally {
    for (const [name, saved] of listeners) {
      process.removeListener(name, forward);
      saved.forEach((listener) => process.on(name, listener));
    }
  }
}

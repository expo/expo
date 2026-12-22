import chalk from 'chalk';
import { formatWithOptions, inspect } from 'node:util';

import type { ConsoleSession } from './ConsoleSession';
import { errorHeadline, printable, reviveSerializedValue } from './reviveSerializedValue';
import { SERIALIZE_FUNCTION } from './serializedValue';
import type { ObjectPreview, RemoteObject } from './types';

const SERIALIZE_TIMEOUT_MS = 500;
const SERIALIZER_GLOBAL = '__EXPO_CONSOLE_SERIALIZER__';

// Returns `null` until the serializer is installed in the app's current JavaScript context.
const CALL_SERIALIZER_FUNCTION = `function () {
  var serialize = globalThis.${SERIALIZER_GLOBAL};
  return typeof serialize === 'function' ? serialize.call(this) : null;
}`;

const INSTALL_SERIALIZER_EXPRESSION = `void Object.defineProperty(globalThis, '${SERIALIZER_GLOBAL}', {
  value: ${SERIALIZE_FUNCTION},
  configurable: true,
})`;

/**
 * Converts the arguments of a console call into the text Node's own `console` prints for them.
 * The stack of each logged error follows the arguments, unsymbolicated.
 */
export async function resolveConsoleArgsAsync(
  session: ConsoleSession,
  args: RemoteObject[],
  breakLength?: number
): Promise<string[]> {
  // Each value is boxed, so a revived promise is printed rather than awaited.
  const boxes = await Promise.all(args.map((arg) => resolveArgAsync(session, arg)));
  const values = boxes.map((box) => box.value);
  const errorStacks = args.filter(isError).map((arg) => arg.description);
  const text = formatWithOptions(
    { colors: chalk.level > 0, ...(breakLength != null && { breakLength }) },
    ...values
  );
  return [text, ...errorStacks];
}

async function resolveArgAsync(
  session: ConsoleSession,
  arg: RemoteObject
): Promise<{ value: unknown }> {
  if (arg.type === 'string') {
    return { value: String(arg.value) };
  }
  if (arg.unserializableValue != null) {
    return { value: reviveUnserializable(arg.unserializableValue) };
  }
  if (arg.objectId == null) {
    return { value: arg.value };
  }

  try {
    if (isError(arg)) {
      return { value: printable(`[${errorHeadline(arg.description)}]`) };
    }
    if (arg.type === 'symbol' && arg.description?.startsWith('Symbol(')) {
      return { value: Symbol(arg.description.slice('Symbol('.length, -1)) };
    }
    if (arg.type !== 'object' && arg.type !== 'function') {
      return { value: printable(arg.description ?? arg.type) };
    }
    // The object is read now, not when it was logged, so a change the app made since then shows.
    return { value: reviveSerializedValue(await serializeAsync(session, arg.objectId)) };
  } catch {
    return {
      value: printable(arg.preview ? formatPreview(arg.preview) : (arg.description ?? arg.type)),
    };
  } finally {
    session.send('Runtime.releaseObject', { objectId: arg.objectId }).catch(() => {});
  }
}

async function serializeAsync(session: ConsoleSession, objectId: string): Promise<unknown> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Timed out')), SERIALIZE_TIMEOUT_MS);
  });
  try {
    let serialized = await Promise.race([callSerializerAsync(session, objectId), timeout]);
    if (serialized === null) {
      await Promise.race([
        session.send('Runtime.evaluate', { expression: INSTALL_SERIALIZER_EXPRESSION }),
        timeout,
      ]);
      serialized = await Promise.race([callSerializerAsync(session, objectId), timeout]);
    }
    if (typeof serialized !== 'string') {
      throw new Error('Serialization failed');
    }
    return JSON.parse(serialized);
  } finally {
    clearTimeout(timer);
  }
}

async function callSerializerAsync(session: ConsoleSession, objectId: string): Promise<unknown> {
  const response = await session.send<{ result?: { value?: unknown }; exceptionDetails?: unknown }>(
    'Runtime.callFunctionOn',
    { objectId, functionDeclaration: CALL_SERIALIZER_FUNCTION, returnByValue: true }
  );
  if (response.exceptionDetails) {
    throw new Error('Serialization failed');
  }
  return response.result?.value;
}

function reviveUnserializable(value: string): unknown {
  return value.endsWith('n') ? BigInt(value.slice(0, -1)) : Number(value);
}

function formatPreview(preview: ObjectPreview): string {
  const isArray = preview.subtype === 'array';
  const properties = preview.properties.map((property) => {
    const value = property.type === 'string' ? inspectValue(property.value) : property.value;
    return isArray ? value : `${property.name}: ${value}`;
  });
  if (preview.overflow) {
    properties.push('…');
  }
  return isArray ? `[${properties.join(', ')}]` : `{ ${properties.join(', ')} }`;
}

function isError(arg: RemoteObject): arg is RemoteObject & { description: string } {
  return arg.subtype === 'error' && typeof arg.description === 'string';
}

function inspectValue(value: unknown): string {
  return inspect(value, { colors: chalk.level > 0 });
}

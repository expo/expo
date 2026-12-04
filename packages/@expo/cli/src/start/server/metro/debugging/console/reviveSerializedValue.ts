import { inspect } from 'node:util';

import { TAG } from './serializedValue';
import type { SerializedNode, SerializedProperty } from './serializedValue';

const MAX_ALLOCATED_LENGTH = 1_000_000;
const MAX_PLACEHOLDERS = 100_000;

/**
 * Rebuilds a value from `SERIALIZE_FUNCTION` as one that `util.inspect` prints the way Node prints
 * the original.
 */
export function reviveSerializedValue(node: unknown, refs = new Map<number, unknown>()): unknown {
  if (Array.isArray(node)) {
    return node.map((item) => reviveSerializedValue(item, refs));
  }
  if (node == null || typeof node !== 'object' || !(TAG in node)) {
    return node;
  }
  const serialized = node as SerializedNode;
  switch (serialized[TAG]) {
    case 'undefined':
      return undefined;
    case 'number':
      return Number(serialized.value);
    case 'bigint':
      return BigInt(serialized.value);
    case 'symbol':
      return Symbol(serialized.value ?? undefined);
    case 'circular':
      return refs.get(serialized.value);
    case 'reactElement':
      return printable(serialized.value);
  }

  const revived = reviveObject(serialized, refs);
  refs.set(serialized.value.id, revived);
  reviveChildren(serialized, revived, refs);
  setConstructorName(revived, serialized.value.constructorName);
  if (serialized.value.tag && Reflect.get(revived, Symbol.toStringTag) !== serialized.value.tag) {
    Object.defineProperty(revived, Symbol.toStringTag, { value: serialized.value.tag });
  }
  defineProperties(revived, serialized.value.properties, refs);
  return revived;
}

type SerializedObjectNode = Extract<SerializedNode, { value: { id: number } }>;

/** Creates the object for a node, without the children that can refer back to it. */
function reviveObject(node: SerializedObjectNode, refs: Map<number, unknown>): object {
  switch (node[TAG]) {
    case 'array':
      return new Array(node.value.length);
    case 'set':
      return new Set();
    case 'map':
      return new Map();
    case 'typedArray': {
      const TypedArray = Reflect.get(globalThis, node.value.type);
      if (typeof TypedArray !== 'function') {
        return printable(`${node.value.type}(${node.value.length})`);
      }
      const length = Math.max(
        Math.min(node.value.length, MAX_ALLOCATED_LENGTH),
        node.value.values.length
      );
      const array = new TypedArray(length);
      node.value.values.forEach((item, index) => {
        array[index] = reviveSerializedValue(item, refs);
      });
      return array;
    }
    case 'arguments':
      return createArguments(node.value.items.length);
    case 'object':
      return {};
    case 'function':
      return reviveFunction(node.value);
    case 'regexp':
      try {
        return new RegExp(node.value.source, node.value.flags);
      } catch {
        return printable(`/${node.value.source}/${node.value.flags}`);
      }
    case 'date':
      return new Date(node.value.time ?? NaN);
    case 'error':
      return reviveError(node.value);
    case 'arrayBuffer':
      return reviveArrayBuffer(node.value);
    case 'dataView': {
      const buffer = reviveSerializedValue(node.value.buffer, refs);
      return buffer instanceof ArrayBuffer &&
        node.value.byteOffset + node.value.byteLength <= buffer.byteLength
        ? new DataView(buffer, node.value.byteOffset, node.value.byteLength)
        : new DataView(new ArrayBuffer(0));
    }
    case 'promise':
      return revivePromise(node.value.state, reviveSerializedValue(node.value.result, refs));
    case 'weakSet':
      return new WeakSet();
    case 'weakMap':
      return new WeakMap();
    case 'boxed':
      return Object(reviveSerializedValue(node.value.primitive, refs));
  }
}

function reviveChildren(node: SerializedObjectNode, revived: object, refs: Map<number, unknown>) {
  switch (node[TAG]) {
    case 'array':
      for (const [index, item] of node.value.items) {
        (revived as unknown[])[index] = reviveSerializedValue(item, refs);
      }
      break;
    case 'arguments':
      node.value.items.forEach((item, index) => {
        (revived as unknown[])[index] = reviveSerializedValue(item, refs);
      });
      break;
    case 'set': {
      const set = revived as Set<unknown>;
      for (const item of node.value.values) {
        set.add(reviveSerializedValue(item, refs));
      }
      // Stands in for each item past the limit, so the set reports its size.
      for (let index = set.size; index < Math.min(node.value.size, MAX_PLACEHOLDERS); index++) {
        set.add(Symbol());
      }
      break;
    }
    case 'map': {
      const map = revived as Map<unknown, unknown>;
      for (const [key, item] of node.value.entries) {
        map.set(reviveSerializedValue(key, refs), reviveSerializedValue(item, refs));
      }
      for (let index = map.size; index < Math.min(node.value.size, MAX_PLACEHOLDERS); index++) {
        map.set(Symbol(), undefined);
      }
      break;
    }
  }
}

function defineProperties(
  target: object,
  properties: SerializedProperty[],
  refs: Map<number, unknown>
) {
  for (const [key, value, accessor, hidden] of properties) {
    const property = typeof key === 'string' ? key : Symbol(key.symbol ?? undefined);
    Object.defineProperty(
      target,
      property,
      accessor
        ? {
            get: accessor.includes('get') ? () => undefined : undefined,
            set: accessor.includes('set') ? () => {} : undefined,
            enumerable: !hidden,
            configurable: true,
          }
        : {
            value: reviveSerializedValue(value, refs),
            enumerable: !hidden,
            writable: true,
            configurable: true,
          }
    );
  }
}

/** Gives a revived value the constructor name that `util.inspect` reads from its prototype chain. */
function setConstructorName(target: object, name: string | null) {
  if (typeof target === 'function') {
    return;
  }
  const proto = Object.getPrototypeOf(target);
  if (name === null) {
    Object.setPrototypeOf(target, null);
  } else if (proto?.constructor?.name !== name) {
    const Base = proto?.constructor ?? Object;
    Object.setPrototypeOf(target, namedClass(name, Base).prototype);
  }
}

function namedClass(name: string, Base: new (...args: any[]) => object = Object) {
  return { [name]: class extends Base {} }[name]!;
}

function reviveFunction({
  name,
  type,
  isClass,
  superClass,
}: Extract<SerializedNode, { [TAG]: 'function' }>['value']): Function {
  let fn: Function;
  if (isClass) {
    // Node reads a class from its source text, which must name the parent without a call.
    const Super = superClass == null ? null : namedClass(superClass);
    fn = Super == null ? class {} : class extends Super {};
  } else if (type === 'AsyncFunction') {
    fn = async function () {};
  } else if (type === 'GeneratorFunction') {
    fn = function* () {};
  } else if (type === 'AsyncGeneratorFunction') {
    fn = async function* () {};
  } else {
    fn = function () {};
  }
  Object.defineProperty(fn, 'name', { value: name, configurable: true });
  return fn;
}

function reviveError({
  constructorName,
  name,
  message,
  stack,
}: Extract<SerializedNode, { [TAG]: 'error' }>['value']): Error {
  const Builtin = Reflect.get(globalThis, constructorName ?? 'Error');
  const ErrorClass =
    typeof Builtin === 'function' && Builtin.prototype instanceof Error ? Builtin : Error;
  const error: Error = new ErrorClass(message);
  if (error.name !== name) {
    Object.defineProperty(error, 'name', { value: name, configurable: true, writable: true });
  }
  Object.defineProperty(error, 'stack', {
    value: errorHeadline(stack),
    configurable: true,
    writable: true,
  });
  return error;
}

function reviveArrayBuffer({
  byteLength,
  bytes,
}: Extract<SerializedNode, { [TAG]: 'arrayBuffer' }>['value']): ArrayBuffer {
  const buffer = new ArrayBuffer(
    Math.max(Math.min(byteLength, MAX_ALLOCATED_LENGTH), bytes.length)
  );
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function revivePromise(state: string, result: unknown): object {
  switch (state) {
    case 'pending':
      return new Promise(() => {});
    case 'fulfilled':
      return Promise.resolve(result);
    case 'rejected': {
      const promise = Promise.reject(result);
      promise.catch(() => {});
      return promise;
    }
    default:
      return printable('Promise { <unknown> }');
  }
}

function createArguments(length: number): object {
  return (function (..._items: undefined[]) {
    // oxlint-disable-next-line prefer-rest-params -- the value to create is an arguments object
    return arguments;
  })(...new Array<undefined>(length));
}

/** @returns the name and message of an error, from its stack. */
export function errorHeadline(stack: string): string {
  const firstFrame = stack.indexOf('\n    at ');
  return firstFrame === -1 ? stack : stack.slice(0, firstFrame);
}

/** @returns an object that `util.inspect` prints as `text`. */
export function printable(text: string): { [inspect.custom](): string } {
  return { [inspect.custom]: () => text };
}

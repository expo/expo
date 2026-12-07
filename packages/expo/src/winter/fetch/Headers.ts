// A spec-based `Headers` class: https://fetch.spec.whatwg.org/#headers-class
// Prototype only; the winter runtime does not install it yet.

export type HeadersGuard = 'none' | 'immutable';

type HeaderEntry = [name: string, value: string];

const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const LEADING_OR_TRAILING_HTTP_WHITESPACE = /^[\t\n\r ]+|[\t\n\r ]+$/g;
const FORBIDDEN_VALUE_CHARACTERS = /[\0\n\r]/;

function toByteString(value: unknown, context: string): string {
  if (typeof value === 'symbol') {
    throw new TypeError(`${context}: a Symbol cannot be converted to a ByteString.`);
  }
  const string = String(value);
  for (let index = 0; index < string.length; index++) {
    if (string.charCodeAt(index) > 0xff) {
      throw new TypeError(
        `${context}: "${string}" is not a valid ByteString, because it contains a character above U+00FF.`
      );
    }
  }
  return string;
}

function validateName(name: string, context: string): string {
  if (!TOKEN.test(name)) {
    throw new TypeError(`${context}: "${name}" is not a valid header name.`);
  }
  return name;
}

function normalizeAndValidateValue(value: string, context: string): string {
  const normalized = value.replace(LEADING_OR_TRAILING_HTTP_WHITESPACE, '');
  if (FORBIDDEN_VALUE_CHARACTERS.test(normalized)) {
    throw new TypeError(`${context}: "${value}" is not a valid header value.`);
  }
  return normalized;
}

function requireArguments(count: number, required: number, context: string) {
  if (count < required) {
    throw new TypeError(
      `${context}: ${required} argument${required === 1 ? '' : 's'} required, but only ${count} present.`
    );
  }
}

function isObject(value: unknown): value is object {
  return (typeof value === 'object' && value !== null) || typeof value === 'function';
}

/** WebIDL conversion of `(sequence<sequence<ByteString>> or record<ByteString, ByteString>)`. */
function convertHeadersInit(init: unknown): HeaderEntry[] {
  const context = "Failed to construct 'Headers'";
  if (!isObject(init)) {
    throw new TypeError(`${context}: the init argument must be an object or a sequence of pairs.`);
  }
  const iteratorMethod = (init as any)[Symbol.iterator];
  if (iteratorMethod !== undefined && iteratorMethod !== null) {
    if (typeof iteratorMethod !== 'function') {
      throw new TypeError(`${context}: the init argument's Symbol.iterator is not a function.`);
    }
    const entries: HeaderEntry[] = [];
    for (const pair of {
      [Symbol.iterator]: () => iteratorMethod.call(init),
    } as Iterable<unknown>) {
      if (!isObject(pair) || typeof (pair as any)[Symbol.iterator] !== 'function') {
        throw new TypeError(`${context}: each header must be a sequence of a name and a value.`);
      }
      const items = Array.from(pair as Iterable<unknown>, (item) => toByteString(item, context));
      if (items.length !== 2) {
        throw new TypeError(
          `${context}: each header must have exactly 2 items, but one has ${items.length}.`
        );
      }
      entries.push(items as HeaderEntry);
    }
    return entries;
  }
  const entries: HeaderEntry[] = [];
  for (const key of Reflect.ownKeys(init)) {
    const descriptor = Reflect.getOwnPropertyDescriptor(init, key);
    if (descriptor?.enumerable) {
      const name = toByteString(key, context);
      entries.push([name, toByteString((init as any)[key], context)]);
    }
  }
  return entries;
}

const iteratorPrototype = Object.getPrototypeOf(Object.getPrototypeOf([][Symbol.iterator]()));

type IterationKind = 'key' | 'value' | 'key+value';

type IteratorState = { headers: HeadersState; kind: IterationKind; index: number };

class HeadersIterator {
  // One private field: Babel defines each private member on every instance.
  #state: IteratorState;

  constructor(state: IteratorState) {
    this.#state = state;
  }

  next(): IteratorResult<string | HeaderEntry> {
    const state = this.#state;
    // Read the current pairs on each step, so changes during iteration are visible.
    const pairs = sortAndCombine(state.headers);
    if (state.index >= pairs.length) {
      return { value: undefined, done: true };
    }
    const [name, value] = pairs[state.index++]!;
    if (state.kind === 'key') return { value: name, done: false };
    if (state.kind === 'value') return { value, done: false };
    return { value: [name, value], done: false };
  }
}
Object.setPrototypeOf(HeadersIterator.prototype, iteratorPrototype);
Object.defineProperty(HeadersIterator.prototype, 'next', { enumerable: true });
Object.defineProperty(HeadersIterator.prototype, Symbol.toStringTag, {
  value: 'Headers Iterator',
  configurable: true,
});

type StoredHeader = { name: string; lowerCaseName: string; value: string };

type HeadersState = {
  list: StoredHeader[];
  guard: HeadersGuard;
  /** The result of sort-and-combine, kept until the next change to the list. */
  sortedPairs: readonly HeaderEntry[] | null;
};

function assertMutable(state: HeadersState, context: string) {
  if (state.guard === 'immutable') {
    throw new TypeError(`${context}: the headers are immutable.`);
  }
}

function appendHeader(state: HeadersState, name: string, value: string, context: string) {
  const validName = validateName(name, context);
  const validValue = normalizeAndValidateValue(value, context);
  assertMutable(state, context);
  state.list.push({ name: validName, lowerCaseName: validName.toLowerCase(), value: validValue });
  state.sortedPairs = null;
}

function replaceList(state: HeadersState, list: StoredHeader[]) {
  state.list = list;
  state.sortedPairs = null;
}

function getCombined(state: HeadersState, lowerCaseName: string): string | null {
  let combined: string | null = null;
  for (const header of state.list) {
    if (header.lowerCaseName === lowerCaseName) {
      combined = combined === null ? header.value : `${combined}, ${header.value}`;
    }
  }
  return combined;
}

function getSetCookie(state: HeadersState): string[] {
  return state.list
    .filter((header) => header.lowerCaseName === 'set-cookie')
    .map((header) => header.value);
}

/** https://fetch.spec.whatwg.org/#concept-header-list-sort-and-combine */
function sortAndCombine(state: HeadersState): readonly HeaderEntry[] {
  if (state.sortedPairs) {
    return state.sortedPairs;
  }
  const names = [...new Set(state.list.map((header) => header.lowerCaseName))].sort();
  const pairs: HeaderEntry[] = [];
  for (const name of names) {
    if (name === 'set-cookie') {
      for (const value of getSetCookie(state)) pairs.push([name, value]);
    } else {
      pairs.push([name, getCombined(state, name)!]);
    }
  }
  state.sortedPairs = pairs;
  return pairs;
}

export class Headers {
  // One private field: Babel defines each private member on every instance. Reading it from an
  // object that is not a Headers throws a TypeError, which is the WebIDL brand check.
  #state: HeadersState = { list: [], guard: 'none', sortedPairs: null };

  /** Creates a `Headers` object with a guard, for `Request` and `Response` to use. */
  static withGuard(init: HeadersInit | undefined, guard: HeadersGuard): Headers {
    const headers = new Headers(init);
    headers.#state.guard = guard;
    return headers;
  }

  constructor(init?: HeadersInit) {
    if (init !== undefined) {
      for (const [name, value] of convertHeadersInit(init)) {
        appendHeader(this.#state, name, value, "Failed to construct 'Headers'");
      }
    }
  }

  append(name: string, value: string): void {
    const context = "Failed to execute 'append' on 'Headers'";
    const state = this.#state;
    requireArguments(arguments.length, 2, context);
    appendHeader(state, toByteString(name, context), toByteString(value, context), context);
  }

  delete(name: string): void {
    const context = "Failed to execute 'delete' on 'Headers'";
    const state = this.#state;
    requireArguments(arguments.length, 1, context);
    const lowerCaseName = validateName(toByteString(name, context), context).toLowerCase();
    assertMutable(state, context);
    replaceList(
      state,
      state.list.filter((header) => header.lowerCaseName !== lowerCaseName)
    );
  }

  get(name: string): string | null {
    const context = "Failed to execute 'get' on 'Headers'";
    const state = this.#state;
    requireArguments(arguments.length, 1, context);
    const lowerCaseName = validateName(toByteString(name, context), context).toLowerCase();
    return getCombined(state, lowerCaseName);
  }

  getSetCookie(): string[] {
    return getSetCookie(this.#state);
  }

  has(name: string): boolean {
    const context = "Failed to execute 'has' on 'Headers'";
    const state = this.#state;
    requireArguments(arguments.length, 1, context);
    const lowerCaseName = validateName(toByteString(name, context), context).toLowerCase();
    return state.list.some((header) => header.lowerCaseName === lowerCaseName);
  }

  set(name: string, value: string): void {
    const context = "Failed to execute 'set' on 'Headers'";
    const state = this.#state;
    requireArguments(arguments.length, 2, context);
    const validName = validateName(toByteString(name, context), context);
    const validValue = normalizeAndValidateValue(toByteString(value, context), context);
    assertMutable(state, context);
    const lowerCaseName = validName.toLowerCase();
    // The first header with the name gets the new value, and the other headers are removed.
    let hasReplaced = false;
    const list = state.list.flatMap((header): StoredHeader[] => {
      if (header.lowerCaseName !== lowerCaseName) return [header];
      if (hasReplaced) return [];
      hasReplaced = true;
      return [{ ...header, value: validValue }];
    });
    if (!hasReplaced) {
      list.push({ name: validName, lowerCaseName, value: validValue });
    }
    replaceList(state, list);
  }

  forEach(
    callback: (value: string, name: string, headers: Headers) => void,
    thisArg?: unknown
  ): void {
    const context = "Failed to execute 'forEach' on 'Headers'";
    const state = this.#state;
    requireArguments(arguments.length, 1, context);
    if (typeof callback !== 'function') {
      throw new TypeError(`${context}: the callback is not a function.`);
    }
    // The callback can change the headers, so read the current pairs on each step.
    for (let index = 0; index < sortAndCombine(state).length; index++) {
      const [name, value] = sortAndCombine(state)[index]!;
      callback.call(thisArg, value, name, this);
    }
  }

  keys(): IterableIterator<string> {
    return new HeadersIterator({ headers: this.#state, kind: 'key', index: 0 }) as any;
  }

  values(): IterableIterator<string> {
    return new HeadersIterator({ headers: this.#state, kind: 'value', index: 0 }) as any;
  }

  entries(): IterableIterator<HeaderEntry> {
    return new HeadersIterator({ headers: this.#state, kind: 'key+value', index: 0 }) as any;
  }
}

// WebIDL operations are enumerable, but class methods are not.
for (const name of Object.getOwnPropertyNames(Headers.prototype)) {
  if (name !== 'constructor') {
    Object.defineProperty(Headers.prototype, name, { enumerable: true });
  }
}
// WebIDL pair iterables use the same function for `entries` and `Symbol.iterator`.
Object.defineProperty(Headers.prototype, Symbol.iterator, {
  value: Headers.prototype.entries,
  writable: true,
  configurable: true,
});
Object.defineProperty(Headers.prototype, Symbol.toStringTag, {
  value: 'Headers',
  configurable: true,
});

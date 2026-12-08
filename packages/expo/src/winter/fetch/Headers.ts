// A spec-based `Headers` class: https://fetch.spec.whatwg.org/#headers-class
// Prototype only; the winter runtime does not install it yet.

export type HeadersGuard = 'none' | 'immutable';

type HeaderEntry = [name: string, value: string];

const INVALID_TOKEN_CHARACTER = /[^!#$%&'*+\-.^_`|~0-9A-Za-z]/;
const NON_BYTE_CHARACTER = /[^\x00-\xff]/;
const LEADING_OR_TRAILING_HTTP_WHITESPACE = /^[\t\n\r ]+|[\t\n\r ]+$/g;
const FORBIDDEN_VALUE_CHARACTERS = /[\0\n\r]/;
/** Matches a character that a header value cannot contain, or that a ByteString cannot contain. */
const INVALID_OR_NON_BYTE_VALUE_CHARACTER = /[^\x01-\x09\x0b\x0c\x0e-\xff]/;

function isValidName(name: string): boolean {
  return name.length > 0 && !INVALID_TOKEN_CHARACTER.test(name);
}

const MAX_CACHED_VALUES = 256;
/** Values that passed the character check. Apps send the same values again on most requests. */
let validValues: Record<string, true> = Object.create(null);
let cachedValueCount = 0;

function hasOnlyValidValueCharacters(value: string): boolean {
  if (validValues[value] === true) {
    return true;
  }
  if (INVALID_OR_NON_BYTE_VALUE_CHARACTER.test(value)) {
    return false;
  }
  // Start again when full, so values that stop repeating do not keep the cache.
  if (cachedValueCount === MAX_CACHED_VALUES) {
    validValues = Object.create(null);
    cachedValueCount = 0;
  }
  validValues[value] = true;
  cachedValueCount++;
  return true;
}

/**
 * True for a ByteString header value that is valid and needs no normalization. HTTP whitespace
 * characters are all at most U+0020, so a value whose ends are above U+0020 needs no trimming.
 */
function isNormalizedValue(value: string): boolean {
  return (
    value.length === 0 ||
    (value.charCodeAt(0) > 0x20 &&
      value.charCodeAt(value.length - 1) > 0x20 &&
      hasOnlyValidValueCharacters(value))
  );
}

function toByteString(value: unknown, context: string): string {
  if (typeof value === 'symbol') {
    throw new TypeError(`${context}: a Symbol cannot be converted to a ByteString.`);
  }
  const string = typeof value === 'string' ? value : String(value);
  if (NON_BYTE_CHARACTER.test(string)) {
    throw new TypeError(
      `${context}: "${string}" is not a valid ByteString, because it contains a character above U+00FF.`
    );
  }
  return string;
}

function validateName(name: string, context: string): string {
  if (!isValidName(name)) {
    throw new TypeError(`${context}: "${name}" is not a valid header name.`);
  }
  return name;
}

function normalizeAndValidateValue(value: string, context: string): string {
  if (isNormalizedValue(value)) {
    return value;
  }
  const normalized = value.replace(LEADING_OR_TRAILING_HTTP_WHITESPACE, '');
  if (FORBIDDEN_VALUE_CHARACTERS.test(normalized)) {
    throw new TypeError(`${context}: "${value}" is not a valid header value.`);
  }
  return normalized;
}

const MAX_CACHED_NAMES = 256;
/** Lowercase form of each valid name seen so far. Apps use a small set of header names. */
const lowerCaseValidNames: Record<string, string> = Object.create(null);
let cachedNameCount = 0;

/** Returns the lowercase form of a valid name, or `undefined` for an invalid name. */
function lowerCaseIfValidName(name: string): string | undefined {
  const cached = lowerCaseValidNames[name];
  if (cached !== undefined) {
    return cached;
  }
  if (!isValidName(name)) {
    return undefined;
  }
  const lowerCaseName = name.toLowerCase();
  if (cachedNameCount < MAX_CACHED_NAMES) {
    lowerCaseValidNames[name] = lowerCaseName;
    cachedNameCount++;
  }
  return lowerCaseName;
}

/** Converts and validates a name argument, and returns its lowercase form. */
function toLowerCaseValidName(name: unknown, context: string): string {
  const lowerCaseName = typeof name === 'string' ? lowerCaseIfValidName(name) : undefined;
  return lowerCaseName ?? validateName(toByteString(name, context), context).toLowerCase();
}

/** Converts and validates a name and a value in WebIDL order, for arguments that need it. */
function convertAndValidateHeader(name: unknown, value: unknown, context: string): HeaderEntry {
  const nameString = toByteString(name, context);
  const valueString = toByteString(value, context);
  return [
    validateName(nameString, context).toLowerCase(),
    normalizeAndValidateValue(valueString, context),
  ];
}

function throwMissingArguments(count: number, required: number, context: string): never {
  throw new TypeError(
    `${context}: ${required} argument${required === 1 ? '' : 's'} required, but only ${count} present.`
  );
}

function isObject(value: unknown): value is object {
  return (typeof value === 'object' && value !== null) || typeof value === 'function';
}

// State lives under a module symbol instead of a `#private` field. Babel compiles each private
// field to an `Object.defineProperty` call per instance, which is slow on Hermes.
const HEADERS_STATE = Symbol('Headers state');
const ITERATOR_STATE = Symbol('Headers Iterator state');

type HeadersState = {
  /** Combined value for each lowercase header name, as `get()` returns it. */
  values: Record<string, string>;
  /** `Set-Cookie` values, which iteration and `getSetCookie()` return one at a time. */
  setCookies: string[];
  guard: HeadersGuard;
  /** The result of sort-and-combine, kept until the next change. */
  sorted: HeaderLists | null;
};

/** Header pairs as two arrays, so building them allocates no pair arrays. */
type HeaderLists = { names: string[]; values: string[] };

function createState(): HeadersState {
  return { values: Object.create(null), setCookies: [], guard: 'none', sorted: null };
}

function stateOf(headers: unknown, context: string): HeadersState {
  const state = (headers as any)?.[HEADERS_STATE];
  if (state === undefined) {
    throw new TypeError(`${context}: Illegal invocation; "this" is not a Headers object.`);
  }
  return state;
}

function assertMutable(state: HeadersState, context: string) {
  if (state.guard === 'immutable') {
    throw new TypeError(`${context}: the headers are immutable.`);
  }
}

function appendValidHeader(state: HeadersState, lowerCaseName: string, value: string) {
  const existing = state.values[lowerCaseName];
  state.values[lowerCaseName] = existing === undefined ? value : `${existing}, ${value}`;
  if (lowerCaseName === 'set-cookie') {
    state.setCookies.push(value);
  }
  state.sorted = null;
}

/**
 * https://fetch.spec.whatwg.org/#concept-header-list-sort-and-combine
 * Callers read `state.sorted` first; the result stays there until the next change.
 */
function sortAndCombine(state: HeadersState): HeaderLists {
  const uniqueNames = Object.keys(state.values).sort();
  const names: string[] = [];
  const values: string[] = [];
  for (let index = 0; index < uniqueNames.length; index++) {
    const name = uniqueNames[index]!;
    if (name === 'set-cookie') {
      for (let cookieIndex = 0; cookieIndex < state.setCookies.length; cookieIndex++) {
        names.push(name);
        values.push(state.setCookies[cookieIndex]!);
      }
    } else {
      names.push(name);
      values.push(state.values[name]!);
    }
  }
  state.sorted = { names, values };
  return state.sorted;
}

const arrayIterator = Array.prototype[Symbol.iterator];
const arrayIteratorPrototype = Object.getPrototypeOf([][Symbol.iterator]());
const arrayIteratorNext = arrayIteratorPrototype.next;

/**
 * Fills `state` from an array of string pairs that are already valid, and reads each pair by
 * index instead of with its iterator. Returns false, and leaves `state` partly filled, when the
 * array needs the full WebIDL conversion.
 */
function tryFillFromStringPairs(state: HeadersState, init: unknown[]): boolean {
  for (let index = 0; index < init.length; index++) {
    const pair = init[index];
    if (!Array.isArray(pair) || pair.length !== 2 || pair[Symbol.iterator] !== arrayIterator) {
      return false;
    }
    const name = pair[0];
    const value = pair[1];
    if (typeof name !== 'string' || typeof value !== 'string') return false;
    const lowerCaseName = lowerCaseIfValidName(name);
    if (lowerCaseName === undefined || !isNormalizedValue(value)) return false;
    appendValidHeader(state, lowerCaseName, value);
  }
  return true;
}

/**
 * Converted `HeadersInit` pairs. `areValid` is true when every name is valid and every value needs
 * no normalization, so filling the headers can skip validation. Valid names can be lowercase.
 */
type ConvertedInit = HeaderLists & { areValid: boolean };

/** WebIDL conversion of `sequence<sequence<ByteString>>`. */
function convertSequence(init: object, iteratorMethod: unknown, context: string): ConvertedInit {
  if (typeof iteratorMethod !== 'function') {
    throw new TypeError(`${context}: the init argument's Symbol.iterator is not a function.`);
  }
  const converted: ConvertedInit = { names: [], values: [], areValid: false };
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
    converted.names.push(items[0]!);
    converted.values.push(items[1]!);
  }
  return converted;
}

const propertyIsEnumerable = Object.prototype.propertyIsEnumerable;

/** WebIDL conversion of `record<ByteString, ByteString>`. */
function convertRecord(init: object, context: string): ConvertedInit {
  const converted: ConvertedInit = { names: [], values: [], areValid: true };
  const keys = Reflect.ownKeys(init);
  for (let index = 0; index < keys.length; index++) {
    const key = keys[index]!;
    // Same [[GetOwnProperty]] call as reading the descriptor, without allocating it.
    if (!propertyIsEnumerable.call(init, key)) continue;
    // A valid name or value is also a valid ByteString, so test validity first.
    const lowerCaseName = typeof key === 'string' ? lowerCaseIfValidName(key) : undefined;
    if (lowerCaseName !== undefined) {
      converted.names.push(lowerCaseName);
    } else {
      converted.names.push(toByteString(key, context));
      converted.areValid = false;
    }
    const value = (init as any)[key];
    if (typeof value === 'string' && isNormalizedValue(value)) {
      converted.values.push(value);
    } else {
      converted.values.push(toByteString(value, context));
      converted.areValid = false;
    }
  }
  return converted;
}

/**
 * Fills `state` from the `HeadersInit` union. The fast paths give the same result as the WebIDL
 * conversion when the iteration they skip runs no user code.
 */
function fillFromInit(state: HeadersState, init: unknown, context: string): HeadersState {
  if ((typeof init !== 'object' || init === null) && typeof init !== 'function') {
    throw new TypeError(`${context}: the init argument must be an object or a sequence of pairs.`);
  }
  // WebIDL reads Symbol.iterator once; a Proxy can observe each read.
  const iteratorMethod = (init as any)[Symbol.iterator];
  if (iteratorMethod === headersEntries && HeadersIterator.prototype.next === headersIteratorNext) {
    const source = (init as any)[HEADERS_STATE] as HeadersState | undefined;
    if (source) {
      Object.assign(state.values, source.values);
      state.setCookies.push(...source.setCookies);
      return state;
    }
  }
  if (
    iteratorMethod === arrayIterator &&
    Array.isArray(init) &&
    arrayIteratorPrototype.next === arrayIteratorNext
  ) {
    if (tryFillFromStringPairs(state, init)) {
      return state;
    }
    state = createState();
  }
  const converted =
    iteratorMethod === undefined || iteratorMethod === null
      ? convertRecord(init, context)
      : convertSequence(init, iteratorMethod, context);
  for (let index = 0; index < converted.names.length; index++) {
    const name = converted.names[index]!;
    const value = converted.values[index]!;
    if (converted.areValid) {
      appendValidHeader(state, name, value);
    } else {
      appendValidHeader(
        state,
        validateName(name, context).toLowerCase(),
        normalizeAndValidateValue(value, context)
      );
    }
  }
  return state;
}

type IterationKind = 'key' | 'value' | 'key+value';

type IteratorState = { headers: HeadersState; kind: IterationKind; index: number };

class HeadersIterator {
  constructor(state: IteratorState) {
    (this as any)[ITERATOR_STATE] = state;
  }

  next(): IteratorResult<string | HeaderEntry> {
    const state: IteratorState | undefined = (this as any)?.[ITERATOR_STATE];
    if (state === undefined) {
      throw new TypeError(
        `Failed to execute 'next' on 'Headers Iterator': Illegal invocation; "this" is not a Headers Iterator.`
      );
    }
    // Read the current pairs on each step, so changes during iteration are visible.
    const sorted = state.headers.sorted ?? sortAndCombine(state.headers);
    const index = state.index;
    if (index >= sorted.names.length) {
      return { value: undefined, done: true };
    }
    state.index = index + 1;
    if (state.kind === 'key') return { value: sorted.names[index]!, done: false };
    if (state.kind === 'value') return { value: sorted.values[index]!, done: false };
    return { value: [sorted.names[index]!, sorted.values[index]!], done: false };
  }
}
Object.setPrototypeOf(HeadersIterator.prototype, Object.getPrototypeOf(arrayIteratorPrototype));
Object.defineProperty(HeadersIterator.prototype, 'next', { enumerable: true });
Object.defineProperty(HeadersIterator.prototype, Symbol.toStringTag, {
  value: 'Headers Iterator',
  configurable: true,
});
const headersIteratorNext = HeadersIterator.prototype.next;

export class Headers {
  /** Creates a `Headers` object with a guard, for `Request` and `Response` to use. */
  static withGuard(init: HeadersInit | undefined, guard: HeadersGuard): Headers {
    const headers = new Headers(init);
    stateOf(headers, 'Headers.withGuard').guard = guard;
    return headers;
  }

  constructor(init?: HeadersInit) {
    const state = createState();
    (this as any)[HEADERS_STATE] =
      init === undefined ? state : fillFromInit(state, init, "Failed to construct 'Headers'");
  }

  append(name: string, value: string): void {
    const context = "Failed to execute 'append' on 'Headers'";
    const state = stateOf(this, context);
    if (arguments.length < 2) throwMissingArguments(arguments.length, 2, context);
    let lowerCaseName = typeof name === 'string' ? lowerCaseIfValidName(name) : undefined;
    let validValue = value;
    if (lowerCaseName === undefined || typeof value !== 'string' || !isNormalizedValue(value)) {
      [lowerCaseName, validValue] = convertAndValidateHeader(name, value, context);
    }
    assertMutable(state, context);
    appendValidHeader(state, lowerCaseName, validValue);
  }

  delete(name: string): void {
    const context = "Failed to execute 'delete' on 'Headers'";
    const state = stateOf(this, context);
    if (arguments.length < 1) throwMissingArguments(arguments.length, 1, context);
    const lowerCaseName = toLowerCaseValidName(name, context);
    assertMutable(state, context);
    if (lowerCaseName in state.values) {
      delete state.values[lowerCaseName];
      if (lowerCaseName === 'set-cookie') state.setCookies = [];
      state.sorted = null;
    }
  }

  get(name: string): string | null {
    const context = "Failed to execute 'get' on 'Headers'";
    const state = stateOf(this, context);
    if (arguments.length < 1) throwMissingArguments(arguments.length, 1, context);
    return state.values[toLowerCaseValidName(name, context)] ?? null;
  }

  getSetCookie(): string[] {
    return [...stateOf(this, "Failed to execute 'getSetCookie' on 'Headers'").setCookies];
  }

  has(name: string): boolean {
    const context = "Failed to execute 'has' on 'Headers'";
    const state = stateOf(this, context);
    if (arguments.length < 1) throwMissingArguments(arguments.length, 1, context);
    return toLowerCaseValidName(name, context) in state.values;
  }

  set(name: string, value: string): void {
    const context = "Failed to execute 'set' on 'Headers'";
    const state = stateOf(this, context);
    if (arguments.length < 2) throwMissingArguments(arguments.length, 2, context);
    let lowerCaseName = typeof name === 'string' ? lowerCaseIfValidName(name) : undefined;
    let validValue = value;
    if (lowerCaseName === undefined || typeof value !== 'string' || !isNormalizedValue(value)) {
      [lowerCaseName, validValue] = convertAndValidateHeader(name, value, context);
    }
    assertMutable(state, context);
    state.values[lowerCaseName] = validValue;
    if (lowerCaseName === 'set-cookie') state.setCookies = [validValue];
    state.sorted = null;
  }

  forEach(
    callback: (value: string, name: string, headers: Headers) => void,
    thisArg?: unknown
  ): void {
    const context = "Failed to execute 'forEach' on 'Headers'";
    const state = stateOf(this, context);
    if (arguments.length < 1) throwMissingArguments(arguments.length, 1, context);
    if (typeof callback !== 'function') {
      throw new TypeError(`${context}: the callback is not a function.`);
    }
    // The callback can change the headers, so read the current pairs on each step.
    for (let index = 0; index < (state.sorted ?? sortAndCombine(state)).names.length; index++) {
      const sorted = state.sorted ?? sortAndCombine(state);
      callback.call(thisArg, sorted.values[index]!, sorted.names[index]!, this);
    }
  }

  keys(): IterableIterator<string> {
    const headers = stateOf(this, "Failed to execute 'keys' on 'Headers'");
    return new HeadersIterator({ headers, kind: 'key', index: 0 }) as any;
  }

  values(): IterableIterator<string> {
    const headers = stateOf(this, "Failed to execute 'values' on 'Headers'");
    return new HeadersIterator({ headers, kind: 'value', index: 0 }) as any;
  }

  entries(): IterableIterator<HeaderEntry> {
    const headers = stateOf(this, "Failed to execute 'entries' on 'Headers'");
    return new HeadersIterator({ headers, kind: 'key+value', index: 0 }) as any;
  }
}

const headersEntries = Headers.prototype.entries;

// WebIDL operations are enumerable, but class methods are not.
for (const name of Object.getOwnPropertyNames(Headers.prototype)) {
  if (name !== 'constructor') {
    Object.defineProperty(Headers.prototype, name, { enumerable: true });
  }
}
// WebIDL pair iterables use the same function for `entries` and `Symbol.iterator`.
Object.defineProperty(Headers.prototype, Symbol.iterator, {
  value: headersEntries,
  writable: true,
  configurable: true,
});
Object.defineProperty(Headers.prototype, Symbol.toStringTag, {
  value: 'Headers',
  configurable: true,
});

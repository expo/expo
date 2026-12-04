export const TAG = '@@expo/console';

export type SerializedKey = string | { symbol: string | null };
export type SerializedAccessor = 'get' | 'set' | 'getset';
// `hidden` marks a non-enumerable key that Node prints in brackets, such as an error's `cause`.
export type SerializedProperty = [
  key: SerializedKey,
  value: unknown,
  accessor: SerializedAccessor | null,
  hidden: boolean,
];

interface SerializedObjectBase {
  id: number;
  // `null` for an object with a null prototype.
  constructorName: string | null;
  tag: string;
  properties: SerializedProperty[];
}

type ObjectNode<Type extends string, Value = object> = {
  [TAG]: Type;
  value: SerializedObjectBase & Value;
};

export type SerializedNode =
  | { [TAG]: 'undefined' }
  | { [TAG]: 'number'; value: string }
  | { [TAG]: 'bigint'; value: string }
  | { [TAG]: 'symbol'; value: string | null }
  | { [TAG]: 'circular'; value: number }
  | { [TAG]: 'reactElement'; value: string }
  | ObjectNode<'array', { length: number; items: [index: number, value: unknown][] }>
  | ObjectNode<'set', { size: number; values: unknown[] }>
  | ObjectNode<'map', { size: number; entries: [key: unknown, value: unknown][] }>
  | ObjectNode<'typedArray', { type: string; length: number; values: unknown[] }>
  | ObjectNode<'arguments', { items: unknown[] }>
  | ObjectNode<'object'>
  | ObjectNode<
      'function',
      { name: string; type: string; isClass: boolean; superClass: string | null }
    >
  | ObjectNode<'regexp', { source: string; flags: string }>
  | ObjectNode<'date', { time: string | null }>
  | ObjectNode<'error', { name: string; message: string; stack: string }>
  | ObjectNode<'arrayBuffer', { byteLength: number; bytes: number[] }>
  | ObjectNode<'dataView', { byteLength: number; byteOffset: number; buffer: unknown }>
  | ObjectNode<
      'promise',
      { state: 'pending' | 'fulfilled' | 'rejected' | 'unknown'; result: unknown }
    >
  | ObjectNode<'weakSet'>
  | ObjectNode<'weakMap'>
  | ObjectNode<'boxed', { primitive: unknown }>;

/**
 * Serializes the logged object it is called on, inside the app, for `reviveSerializedValue`.
 *
 * Its functions follow those of the same name in Node's `lib/internal/util/inspect.js`, in the same
 * order and with the same branches, so a change there can be carried over. Where Node builds
 * output text, this records what the CLI needs to rebuild the value, and Node's own `util.inspect`
 * prints the rebuilt value. Differences from Node:
 *
 * - A property is read from its descriptor, so a getter never runs.
 * - A Proxy, a Map or Set iterator and a module namespace are serialized as ordinary objects, and
 *   `showHidden` is not supported.
 * - A React element is serialized as its tag name.
 * - An error nested in a value is printed as its headline, without its stack.
 * - No value is passed to `Object.prototype.toString`, which reads `Symbol.toStringTag` and can run
 *   a getter.
 *
 * It returns JSON text, since Hermes sorts the keys of an object returned by value.
 */
export const SERIALIZE_FUNCTION = `function () {
  var TAG = ${JSON.stringify(TAG)};
  // inspectDefaultOptions
  var DEPTH = 2;
  var MAX_ARRAY_LENGTH = 100;
  // buffer.INSPECT_MAX_BYTES
  var INSPECT_MAX_BYTES = 50;
  // The fields of Hermes's Promise, which is written in JavaScript: \`_y\` is its state and \`_z\` its
  // value, or the promise it adopted.
  var HERMES_PROMISE_FIELDS = ['_x', '_y', '_z', '_A'];

  var seen = new Map();
  var nextId = 1;
  var hasOwn = Object.prototype.hasOwnProperty;
  var isEnumerable = Object.prototype.propertyIsEnumerable;
  var getTypedArrayTag =
    typeof Uint8Array === 'function'
      ? Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Uint8Array.prototype), Symbol.toStringTag).get
      : null;

  function node(type, value) {
    var result = {};
    result[TAG] = type;
    if (value !== undefined) result.value = value;
    return result;
  }

  // #region internal/util/types

  function isSet(value) {
    return typeof Set === 'function' && value instanceof Set;
  }
  function isMap(value) {
    return typeof Map === 'function' && value instanceof Map;
  }
  function isTypedArray(value) {
    return typeof ArrayBuffer === 'function' && ArrayBuffer.isView(value) && !isDataView(value);
  }
  function isArgumentsObject(value) {
    return (
      hasOwn.call(value, 'callee') &&
      hasOwn.call(value, 'length') &&
      !isEnumerable.call(value, 'length') &&
      hasOwn.call(value, Symbol.iterator)
    );
  }
  function isRegExp(value) {
    return value instanceof RegExp;
  }
  function isDate(value) {
    return value instanceof Date;
  }
  function isError(value) {
    return value instanceof Error;
  }
  function isAnyArrayBuffer(value) {
    return typeof ArrayBuffer === 'function' && value instanceof ArrayBuffer;
  }
  function isDataView(value) {
    return typeof DataView === 'function' && value instanceof DataView;
  }
  function isPromise(value) {
    return typeof Promise === 'function' && value instanceof Promise;
  }
  function isWeakSet(value) {
    return typeof WeakSet === 'function' && value instanceof WeakSet;
  }
  function isWeakMap(value) {
    return typeof WeakMap === 'function' && value instanceof WeakMap;
  }
  function isBoxedPrimitive(value) {
    return (
      value instanceof Number || value instanceof String || value instanceof Boolean ||
      (typeof Symbol === 'function' && value instanceof Symbol) ||
      (typeof BigInt === 'function' && value instanceof BigInt)
    );
  }

  // #endregion
  // #region internal/util/inspect

  function getConstructorName(obj) {
    var tmp = obj;
    while (obj) {
      var descriptor = Object.getOwnPropertyDescriptor(obj, 'constructor');
      if (
        descriptor !== undefined &&
        typeof descriptor.value === 'function' &&
        descriptor.value.name !== '' &&
        tmp instanceof descriptor.value
      ) {
        return String(descriptor.value.name);
      }
      obj = Object.getPrototypeOf(obj);
    }
    return null;
  }

  function getToStringTag(value) {
    for (var obj = value; obj; obj = Object.getPrototypeOf(obj)) {
      var descriptor = Object.getOwnPropertyDescriptor(obj, Symbol.toStringTag);
      if (descriptor === undefined) continue;
      if (typeof descriptor.value !== 'string' || descriptor.value === '') return '';
      return isEnumerable.call(value, Symbol.toStringTag) ? '' : descriptor.value;
    }
    return '';
  }

  function getKeys(value) {
    var keys = Object.keys(value);
    var symbols = Object.getOwnPropertySymbols(value);
    for (var i = 0; i < symbols.length; i++) {
      if (isEnumerable.call(value, symbols[i])) keys.push(symbols[i]);
    }
    return keys;
  }

  function getFirstKey(value) {
    for (var key in value) {
      if (hasOwn.call(value, key)) return [key];
    }
    var symbols = Object.getOwnPropertySymbols(value);
    for (var i = 0; i < symbols.length; i++) {
      if (isEnumerable.call(value, symbols[i])) return [symbols[i]];
    }
    return [];
  }

  function getOwnNonIndexProperties(value) {
    var keys = getKeys(value);
    var length = value.length;
    // Index keys come first, so the other keys of a dense array follow its last index.
    if (length > 0 && keys[length - 1] === String(length - 1)) {
      return keys.slice(length);
    }
    return keys.filter(function (key) {
      return typeof key === 'symbol' || !/^(0|[1-9][0-9]*)$/.test(key);
    });
  }

  function formatValue(value, recurseTimes) {
    if (typeof value !== 'object' && typeof value !== 'function') {
      return formatPrimitive(value);
    }
    if (value === null) {
      return null;
    }
    if (seen.has(value)) {
      return node('circular', seen.get(value));
    }
    if (typeof value.$$typeof === 'symbol' && value.type != null) {
      return formatReactElement(value);
    }
    return formatRaw(value, recurseTimes);
  }

  function formatRaw(value, recurseTimes) {
    var keys;
    var constructor = getConstructorName(value);
    var tag = getToStringTag(value);
    var type;
    var base = {};
    var formatter = getEmptyFormatArray;
    var noIterator = true;
    // Past the depth limit Node prints only what identifies the value. Its children are left out,
    // and the CLI's \`util.inspect\` applies the same limit to what remains. Whether the value has
    // any key decides what Node prints, so one key stands in for them all.
    var isPastDepth = recurseTimes > DEPTH;

    if (Symbol.iterator in value || constructor === null) {
      noIterator = false;
      if (Array.isArray(value)) {
        keys = isPastDepth && value.length > 0 ? [] : getOwnNonIndexProperties(value);
        type = 'array';
        formatter = formatArray;
      } else if (isSet(value)) {
        keys = isPastDepth ? getFirstKey(value) : getKeys(value);
        type = 'set';
        formatter = formatSet;
      } else if (isMap(value)) {
        keys = isPastDepth ? getFirstKey(value) : getKeys(value);
        type = 'map';
        formatter = formatMap;
      } else if (isTypedArray(value)) {
        keys = isPastDepth && value.length > 0 ? [] : getOwnNonIndexProperties(value);
        type = 'typedArray';
        formatter = formatTypedArray;
      } else {
        noIterator = true;
      }
    }
    if (noIterator) {
      keys = isPastDepth ? getFirstKey(value) : getKeys(value);
      if (typeof value === 'function') {
        type = 'function';
        base = getFunctionBase(value);
      } else if (isArgumentsObject(value)) {
        keys = isPastDepth ? [] : getOwnNonIndexProperties(value);
        type = 'arguments';
        formatter = formatArguments;
      } else if (isRegExp(value)) {
        type = 'regexp';
        base = { source: value.source, flags: value.flags };
      } else if (isDate(value)) {
        type = 'date';
        base = { time: isNaN(value.getTime()) ? null : value.toISOString() };
      } else if (isError(value)) {
        type = 'error';
        base = formatError(value, keys);
      } else if (isAnyArrayBuffer(value)) {
        type = 'arrayBuffer';
        formatter = formatArrayBuffer;
      } else if (isDataView(value)) {
        type = 'dataView';
        formatter = formatDataView;
      } else if (isPromise(value)) {
        type = 'promise';
        formatter = formatPromise;
        keys = keys.filter(function (key) {
          return HERMES_PROMISE_FIELDS.indexOf(key) === -1;
        });
      } else if (isWeakSet(value)) {
        type = 'weakSet';
      } else if (isWeakMap(value)) {
        type = 'weakMap';
      } else if (isBoxedPrimitive(value)) {
        type = 'boxed';
        base = getBoxedBase(value, keys);
      } else {
        type = 'object';
      }
    }

    recurseTimes += 1;

    var id = nextId++;
    seen.set(value, id);
    var output = formatter(value, recurseTimes, isPastDepth);
    var properties = keys.map(function (key) {
      return formatProperty(value, recurseTimes, key, isPastDepth);
    });
    seen.delete(value);

    base.id = id;
    base.constructorName = constructor;
    base.tag = tag;
    base.properties = properties;
    for (var name in output) base[name] = output[name];
    return node(type, base);
  }

  function getBoxedBase(value, keys) {
    if (value instanceof String) {
      // The index keys of a boxed string are printed as its value.
      keys.splice(0, value.length);
    }
    return { primitive: formatPrimitive(value.valueOf()) };
  }

  function getFunctionBase(value) {
    var stringified = Function.prototype.toString.call(value);
    var isClass = false;
    if (stringified.slice(0, 5) === 'class' && stringified.slice(-1) === '}') {
      var slice = stringified.slice(5, -1);
      var bracketIndex = slice.indexOf('{');
      isClass = bracketIndex !== -1 && slice.slice(0, bracketIndex).indexOf('(') === -1;
    }
    var superClass = null;
    if (isClass) {
      var parent = Object.getPrototypeOf(value);
      superClass = parent && parent.name ? String(parent.name) : null;
    }
    var type = getConstructorName(value);
    return {
      name: hasOwn.call(value, 'name') && typeof value.name === 'string' ? value.name : '',
      type: /^(Async)?(Generator)?Function$/.test(type) ? type : 'Function',
      isClass: isClass,
      superClass: superClass,
    };
  }

  function formatError(err, keys) {
    var name = typeof err.name === 'string' ? err.name : 'Error';
    var message = typeof err.message === 'string' ? err.message : '';
    var stack = typeof err.stack === 'string' && err.stack ? err.stack : String(err);
    // Node prints these two even though they are not enumerable.
    ['cause', 'errors'].forEach(function (key) {
      if (hasOwn.call(err, key) && keys.indexOf(key) === -1) keys.push(key);
    });
    return { name: name, message: message, stack: stack };
  }

  function formatPrimitive(value) {
    switch (typeof value) {
      case 'undefined':
        return node('undefined');
      case 'number':
        if (value === 0 && 1 / value < 0) return node('number', '-0');
        return isFinite(value) ? value : node('number', String(value));
      case 'bigint':
        return node('bigint', String(value));
      case 'symbol':
        return node('symbol', value.description !== undefined ? value.description : null);
      default:
        return value;
    }
  }

  function getEmptyFormatArray() {
    return {};
  }

  function formatArrayBuffer(value) {
    var bytes = new Uint8Array(value, 0, Math.min(value.byteLength, INSPECT_MAX_BYTES));
    return { byteLength: value.byteLength, bytes: Array.prototype.slice.call(bytes) };
  }

  function formatDataView(value, recurseTimes, isPastDepth) {
    return {
      byteLength: value.byteLength,
      byteOffset: value.byteOffset,
      buffer: isPastDepth ? null : formatValue(value.buffer, recurseTimes),
    };
  }

  function formatArray(value, recurseTimes, isPastDepth) {
    var items = [];
    // One item past the limit, which Node reads to choose how it aligns a list of numbers.
    var outputLength = isPastDepth ? 0 : Math.min(MAX_ARRAY_LENGTH + 1, value.length);
    for (var i = 0; i < outputLength; i++) {
      if (hasOwn.call(value, i)) items.push([i, formatArrayItem(value, i, recurseTimes)]);
    }
    return { length: value.length, items: items };
  }

  function formatArrayItem(value, index, recurseTimes) {
    var descriptor = Object.getOwnPropertyDescriptor(value, index);
    return descriptor && 'value' in descriptor ? formatValue(descriptor.value, recurseTimes) : node('undefined');
  }

  function formatArguments(value, recurseTimes, isPastDepth) {
    var items = [];
    var outputLength = isPastDepth ? 0 : Math.min(MAX_ARRAY_LENGTH + 1, value.length);
    for (var i = 0; i < outputLength; i++) {
      items.push(formatArrayItem(value, i, recurseTimes));
    }
    return { items: items };
  }

  function formatTypedArray(value, recurseTimes, isPastDepth) {
    var outputLength = isPastDepth ? 0 : Math.min(MAX_ARRAY_LENGTH, value.length);
    var values = [];
    for (var i = 0; i < outputLength; i++) {
      values.push(formatPrimitive(value[i]));
    }
    return { type: getTypedArrayTag.call(value), length: value.length, values: values };
  }

  function formatSet(value, recurseTimes, isPastDepth) {
    var values = [];
    var maxLength = isPastDepth ? 0 : MAX_ARRAY_LENGTH;
    value.forEach(function (item) {
      if (values.length < maxLength) values.push(formatValue(item, recurseTimes));
    });
    return { size: value.size, values: values };
  }

  function formatMap(value, recurseTimes, isPastDepth) {
    var entries = [];
    var maxLength = isPastDepth ? 0 : MAX_ARRAY_LENGTH;
    value.forEach(function (item, key) {
      if (entries.length < maxLength) {
        entries.push([formatValue(key, recurseTimes), formatValue(item, recurseTimes)]);
      }
    });
    return { size: value.size, entries: entries };
  }

  // Node reads a promise's state from V8, which JavaScript cannot do.
  function formatPromise(value, recurseTimes, isPastDepth) {
    for (var hops = 0; hops < 10 && value && typeof value._y === 'number'; hops++) {
      if (value._y === 0) return { state: 'pending', result: null };
      if (value._y === 1 || value._y === 2) {
        return {
          state: value._y === 1 ? 'fulfilled' : 'rejected',
          result: isPastDepth ? null : formatValue(value._z, recurseTimes),
        };
      }
      value = value._z;
    }
    return { state: 'unknown', result: null };
  }

  function formatProperty(value, recurseTimes, key, isPastDepth) {
    var desc = Object.getOwnPropertyDescriptor(value, key) || { value: value[key], enumerable: true };
    var name = typeof key === 'symbol' ? { symbol: key.description !== undefined ? key.description : null } : key;
    var hidden = desc.enumerable === false;
    if (desc.value !== undefined || 'value' in desc) {
      return [name, isPastDepth ? null : formatValue(desc.value, recurseTimes), null, hidden];
    }
    return [name, null, (desc.get ? 'get' : '') + (desc.set ? 'set' : ''), hidden];
  }

  // #endregion

  function formatReactElement(value) {
    var name = typeof value.type === 'string' ? value.type : value.type.displayName || value.type.name;
    return node('reactElement', '<' + (name || 'Unknown') + ' />');
  }

  return JSON.stringify(formatValue(this, 0));
}`;

import { requireOptionalNativeModule } from 'expo';
import { setStringAsync } from 'expo-clipboard';
import React, { useEffect, useState } from 'react';
import { Button, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

type JestMockSchemaModule = { getModulesSchema(): string };

const JestMockSchema = requireOptionalNativeModule<JestMockSchemaModule>('JestMockSchemaModule');

const blacklist = [
  // Modules with hand-written mocks in jest-expo.
  'ExpoCrypto',
  'ExpoLocalization',
  'ExpoLinking',
  'ExpoFont',
  'ExpoFileSystem',
  // Modules of packages with a `mocks/native` file, which jest-expo loads.
  'ExpoClipboard',
  'ExpoUI',
  // bare-expo's own local test modules — not part of the public SDK.
  'JestMockSchemaModule',
  'TestExpoUi',
  'WorkletsTesterModule',
  'ExpoVideoDashSupportModule',
  'BenchmarkingExpoModule',
  'NativeModulesTester',
  'SimpleModule',
  'TestView',
  'ExpoDevMenu',
  'ExpoDevLauncher',
  'DevMenuPreferences',
];

// Skip blacklisted modules and any anonymous module the registry reflects with an empty name.
function isIncludedModule(m: { name: string }) {
  return m.name.trim() !== '' && !blacklist.includes(m.name);
}

type ModuleRegistrySchema = {
  name: string;
  functions: { name: string; argumentsCount: number }[];
  properties: { name: string }[];
  constants: { name: string; type: string; value: any }[][];
  views: { name: string; props: { name: string }[] }[];
}[];

// Module object members that core installs, not the module's API.
const internalMembers = ['ViewPrototypes', '__expo_module_name__', '__expo_default_view__'];

// `@JS` functions are host functions whose `length` is always 0, but their argument count check runs
// before they decode the arguments or call native code, so a call with too many arguments throws
// an error that reports the expected count without side effects.
async function getArgumentsCount(fn: (...args: unknown[]) => unknown, name: string) {
  let message = '';
  try {
    await fn(...Array.from({ length: 64 }));
  } catch (e: any) {
    message = e?.message ?? String(e);
  }
  const match = message.match(/takes (?:from \d+ to )?(\d+) argument/);
  if (!match) {
    throw new Error(`Cannot get the arguments count of '${name}': ${message}`);
  }
  return Number(match[1]);
}

// Matches the types and values of `ConstantEncoder` in expo-modules-core.
function getConstant(name: string, value: unknown) {
  if (value === null || value === undefined) {
    return { name, type: 'null', value: null };
  }
  if (typeof value === 'object') {
    return { name, type: Array.isArray(value) ? 'array' : 'object', value: null };
  }
  return { name, type: typeof value, value };
}

// The `@ExpoModule` macro binds `@JS` members and `@ExpoView` views straight into the module object,
// so they are missing from the native module definition.
async function addJavaScriptMembers(m: ModuleRegistrySchema[number]) {
  const object = globalThis.expo?.modules?.[m.name];
  if (!object) {
    return m;
  }
  const knownMembers = new Set([
    ...internalMembers,
    ...m.functions.map((fn) => fn.name),
    ...m.properties.map((p) => p.name),
    ...m.constants.flat().map((ct) => ct.name),
  ]);
  const functions = [...m.functions];
  const properties = [...m.properties];
  const constants = [...(m.constants[0] ?? [])];
  const views = [...m.views];

  const defaultViewConfig = Object.prototype.hasOwnProperty.call(object, '__expo_default_view__')
    ? globalThis.expo.getViewConfig(m.name)
    : null;
  if (defaultViewConfig) {
    views.push({
      name: m.name,
      props: Object.keys(defaultViewConfig.validAttributes).map((name) => ({ name })),
    });
  }
  for (const name of Object.getOwnPropertyNames(object)) {
    if (knownMembers.has(name)) {
      continue;
    }
    const viewConfig = globalThis.expo.getViewConfig(m.name, name);
    if (viewConfig) {
      views.push({
        name,
        props: Object.keys(viewConfig.validAttributes).map((name) => ({ name })),
      });
      continue;
    }
    const descriptor = Object.getOwnPropertyDescriptor(object, name)!;
    if (descriptor.set) {
      properties.push({ name });
    } else if (typeof descriptor.value !== 'function') {
      constants.push(getConstant(name, object[name]));
    } else if (!('prototype' in descriptor.value)) {
      functions.push({ name, argumentsCount: await getArgumentsCount(descriptor.value, name) });
    }
  }
  return { ...m, functions, properties, constants: [constants, ...m.constants.slice(1)], views };
}

const keysOrder = ['type', 'functionType', 'name', 'argumentsCount', 'key'];

function isNumeric(str: unknown) {
  if (typeof str !== 'string') {
    return false;
  }
  return !isNaN(str as any) && !isNaN(parseFloat(str));
}

const replacer = (_key: string, value: any) => {
  if (value instanceof Object && !(value instanceof Array)) {
    return Object.keys(value)
      .sort((a, b) => {
        if (keysOrder.indexOf(a) !== -1 || keysOrder.indexOf(b) !== -1) {
          return (
            (keysOrder.includes(a) ? keysOrder.indexOf(a) : Infinity) -
            (keysOrder.includes(b) ? keysOrder.indexOf(b) : Infinity)
          );
        }
        return a.localeCompare(b);
      })
      .reduce((sorted: Record<string, any>, key) => {
        sorted[key] = value[key];
        return sorted;
      }, {});
  }
  if (value instanceof Array) {
    if (value?.[0]?.key && isNumeric(value?.[0]?.key)) {
      return value.sort((a, b) => Number(a?.key) - Number(b?.key));
    }
    if (value?.[0]?.key) {
      return value.sort((a, b) => a?.key?.localeCompare?.(b?.key));
    }
    return value?.sort((a, b) => a?.localeCompare?.(b)) ?? value;
  }
  return value;
};

async function getExpoModuleSpecs() {
  if (!JestMockSchema) {
    throw new Error(
      'JestMockSchemaModule is unavailable. Run this screen inside a bare dev build such as bare-expo.'
    );
  }
  const schema = await Promise.all(
    (JSON.parse(JestMockSchema.getModulesSchema()) as ModuleRegistrySchema)
      .filter(isIncludedModule)
      .map(addJavaScriptMembers)
  );

  const methodsMock = Object.fromEntries(
    schema.map((m) => [m.name, m.functions.map((fn) => ({ ...fn, key: fn.name }))])
  );
  const constantsMock = Object.fromEntries(
    schema.map((m) => [
      m.name,
      {
        ...Object.fromEntries(m.properties.map((p) => [p.name, { type: 'property' }])),
        ...Object.fromEntries(m.functions.map((fn) => [fn.name, { type: 'function' }])),
        ...Object.fromEntries(
          (m.constants[0] ?? []).map((ct) =>
            ct.type !== 'string' && ct.value !== null
              ? [ct.name, { type: ct.type, mock: ct.value }]
              : [ct.name, { type: ct.type }]
          )
        ),
        addListener: { type: 'function' },
        removeListeners: { type: 'function' },
      },
    ])
  );
  const viewsMock = Object.fromEntries(
    schema
      .map(
        (m) =>
          [
            m.name,
            {
              propNames: [...new Set(m.views.flatMap((v) => v.props).map((p) => p.name))],
            },
          ] as const
      )
      .filter((m) => m[1].propNames.length > 0)
  );

  return {
    NativeUnimoduleProxy: {
      callMethod: { type: 'function', functionType: 'promise' },
      exportedMethods: { type: 'object', mock: methodsMock },
      getConstants: { type: 'function' },
      modulesConstants: { type: 'mock', mockDefinition: constantsMock },
      viewManagersMetadata: { type: 'object', mock: viewsMock },
    },
  };
}

export default function JestMockGeneratorScreen() {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (Platform.OS !== 'ios') {
      return;
    }
    getExpoModuleSpecs()
      .then((specs) => {
        const generated = `module.exports = ${JSON.stringify(specs, replacer)};`;
        setCode(generated);
        setStringAsync(generated);
      })
      .catch((e: any) => setError(e?.message ?? String(e)));
  }, []);

  if (Platform.OS !== 'ios') {
    return (
      <View style={styles.container}>
        <Text>The Jest mock generator is only available in the iOS bare-expo app.</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.container}>
        <Text style={styles.error}>{error}</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.instructions}>
        Copied to your clipboard. Paste over
        packages/jest-expo/src/preset/moduleMocks/expoModules.js, then format it.
      </Text>
      <Button title="Copy to clipboard again" onPress={() => setStringAsync(code)} />
      <ScrollView style={styles.output}>
        <Text selectable style={styles.mono}>
          {code}
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  instructions: { fontWeight: '600', marginBottom: 12 },
  error: { color: 'red' },
  output: { flex: 1, marginTop: 12 },
  mono: { fontFamily: 'Courier', fontSize: 10 },
});

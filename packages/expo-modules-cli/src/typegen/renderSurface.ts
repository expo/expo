import type {
  ExportedAccess,
  ExportedEnum,
  ExportedEvent,
  ExportedFunction,
  ExportedJSClass,
  ExportedModule,
  ExportedParameter,
  ExportedProperty,
  ExportedRecord,
  ExportedSharedObject,
  ExportedSurface,
  ExportedUnion,
  ExportedView,
} from 'expo-modules-macros';

import { isIdentifier, memberName, parameterNames, stripBackticks } from './identifiers';
import {
  renderReturnType,
  renderType,
  wrapForUnion,
  type RenderContext,
  type RenderWarningKind,
} from './renderType';

export type RenderWarning = {
  kind: RenderWarningKind;
  /** Absolute path of the Swift file declaring the member. */
  file: string;
  /** The member in Swift names: `Type.member`, or `Type.function(parameter)` for a parameter. */
  location: string;
  message: string;
};

export type TypegenTypeImport = {
  /** Module specifier to import the type from, such as `'expo-image'` or `'./types'`. */
  from: string;
  /** Exported TypeScript type name to import. Defaults to the unqualified Swift type name. */
  name?: string;
  /** Local TypeScript alias to import under when the exported name conflicts with another type. */
  as?: string;
};

export type TypegenTypeMapping = string | TypegenTypeImport;

export type RenderSurfaceOptions = {
  /** Custom TypeScript type mappings for native types, keyed by their Swift spelling. */
  types?: Record<string, TypegenTypeMapping>;
};

export type RenderedSurface = {
  /** The declaration file contents, or `null` when the surface exports nothing. */
  source: string | null;
  warnings: RenderWarning[];
  /** How many declarations of each kind the source holds; skipped ones are not counted. */
  counts: DeclarationCounts;
  /** The declarations the source holds, in the order they appear in it. */
  declarations: RenderedDeclaration[];
  /** The scanned declarations that the source holds, for other files that refer to them. */
  scope: RenderedScope;
};

/**
 * The declarations of a rendered surface, without the backticks of Swift names and without the
 * declarations that were skipped. They have the names that the file declares for them.
 */
export type RenderedScope = {
  enums: ExportedEnum[];
  records: ExportedRecord[];
  unions: ExportedUnion[];
  sharedObjects: ExportedSharedObject[];
  classes: ExportedJSClass[];
  modules: ExportedModule[];
  views: ExportedView[];
  /** The name of the events type of each module and shared object that has one, by its JS name. */
  eventsTypes: Map<string, string>;
};

export type RenderedDeclaration = {
  kind: 'enum' | 'record' | 'union' | 'shared object' | 'class' | 'module' | 'view';
  /**
   * The TypeScript name: the JS name for modules, shared objects, classes and views, the native
   * name without the types it is nested in otherwise. A view also declares `<name>Props` and
   * `<name>Ref`.
   */
  name: string;
  /** The name of the declaration in the native source. */
  nativeName: string;
  /** Absolute path of the Swift file declaring it. */
  file: string;
};

export type DeclarationCounts = {
  modules: number;
  sharedObjects: number;
  classes: number;
  records: number;
  enums: number;
  unions: number;
  views: number;
};

export type ContextFactory = (file: string, location: string) => RenderContext;

/**
 * Tracks the member names emitted into one declaration body. A property must be unique; a function
 * may repeat another function's name (TypeScript reads that as an overload) but not a property's.
 * Static and instance members live in separate namespaces.
 */
export class MemberNames {
  private properties = new Set<string>();
  private functions = new Set<string>();

  claimProperty(key: string): boolean {
    if (this.properties.has(key) || this.functions.has(key)) {
      return false;
    }
    this.properties.add(key);
    return true;
  }

  claimFunction(key: string): boolean {
    if (this.properties.has(key)) {
      return false;
    }
    this.functions.add(key);
    return true;
  }
}

/** The warning for a member whose key is taken. `label` names the key, such as `JS name 'value'`. */
export function memberTakenWarning(label: string): string {
  return `another member already uses the ${label}, so this one was skipped`;
}

/**
 * The classes of `@ExpoModule(classes:)` that are members of the module object, as the main runtime
 * installs them (a worklet runtime gets only the `@JS` members). `className` gives the name that the
 * file declares for a class, or nothing when the file doesn't declare it; such a class is left out,
 * and its own declaration already has a warning. Call it after `names` has the properties and
 * functions: native installs the classes first, so a `@JS` member with the same name replaces the
 * class. `warn` gets the location and the message for each class that is left out because a member
 * has its name, or because the scan found no class with its name, so it has no JS name.
 */
export function moduleClassMembers(
  module: ExportedModule,
  className: (qualifiedName: string) => string | undefined,
  names: MemberNames,
  warn: (location: string, message: string) => void
): { jsName: string; className: string }[] {
  const members: { jsName: string; className: string }[] = [];
  for (const moduleClass of module.classes) {
    if (!moduleClass.jsName) {
      warn(
        `${module.name}.${moduleClass.name}`,
        `the scan found no @SharedObject or @JSClass class named '${moduleClass.name}', so the module has no member for it`
      );
      continue;
    }
    const declaredName = className(moduleClass.name);
    if (!declaredName) {
      continue;
    }
    if (!names.claimProperty(jsNameKey(moduleClass.jsName))) {
      warn(
        `${module.name}.${moduleClass.jsName}`,
        memberTakenWarning(`JS name '${moduleClass.jsName}'`)
      );
      continue;
    }
    members.push({ jsName: moduleClass.jsName, className: declaredName });
  }
  return members;
}

/**
 * The start of every generated file; identifies files this tool owns, whatever text follows it on
 * the first line.
 */
export const GENERATED_HEADER_PREFIX = '// @generated by expo-modules-cli.';

const HEADER =
  `${GENERATED_HEADER_PREFIX} Edit only the doc comments by hand.\n` +
  `// Regenerate with \`expo-modules typegen\`.\n`;

/**
 * The package that generated files import Expo's own types from. Every Expo module declares `expo`
 * as a peer dependency, while `expo-modules-core` reaches it only transitively.
 */
const EXPO_PACKAGE = 'expo';

/**
 * Swift types provided by `expo-modules-core` that the scanner reports as plain references, with the
 * TypeScript type each converts to and from. A type with `from` is imported from that module; the
 * others are TypeScript globals. The concrete typed array classes carry the names of their JS
 * counterparts, so each maps to the global of the same name.
 */
export const CORE_TYPES: Record<string, { name: string; from?: string }> = {
  TypedArray: { name: 'TypedArray', from: EXPO_PACKAGE },
  ArrayBuffer: { name: 'ArrayBuffer' },
  ...Object.fromEntries(
    [
      'Int8Array',
      'Int16Array',
      'Int32Array',
      'Uint8Array',
      'Uint8ClampedArray',
      'Uint16Array',
      'Uint32Array',
      'Float32Array',
      'Float64Array',
      'BigInt64Array',
      'BigUint64Array',
    ].map((name) => [name, { name }])
  ),
};

/** The base class of every native module instance on the JS side. */
const NATIVE_MODULE_BASE = { name: 'NativeModule', from: EXPO_PACKAGE };

/** The base class of every shared object instance on the JS side. */
const SHARED_OBJECT_BASE = { name: 'SharedObject', from: EXPO_PACKAGE };

/** Names a scanned declaration cannot take without clashing with a base class import. */
const BASE_CLASS_NAMES = new Set([NATIVE_MODULE_BASE.name, SHARED_OBJECT_BASE.name]);

/**
 * The types of the `ref` prop and of the component of a view. `React` is the global namespace of
 * `@types/react`, so the file doesn't import it, like the hand-written type files of Expo packages.
 */
const REF_TYPE = 'React.Ref';
const COMPONENT_TYPE = 'React.ComponentType';

/** The props that every view accepts, such as `style`, which the props of a view extend. */
const VIEW_PROPS_BASE = { name: 'ViewProps', from: 'react-native' };

/**
 * The type of the instance that the ref of a view gets. The `@JS` members of the view are in its
 * prototype chain, so the ref type of a view extends it.
 */
const HOST_INSTANCE = { name: 'HostInstance', from: 'react-native' };

/** The event that the handler of a view event gets, with the payload in `nativeEvent`. */
const NATIVE_SYNTHETIC_EVENT = { name: 'NativeSyntheticEvent', from: 'react-native' };

/** The name of the type of the object that `requireNative` returns for the package. */
const PACKAGE_TYPE_NAME = 'NativePackage';

/** The types that the declarations of views import, so a scanned declaration can't take their names. */
const VIEW_IMPORTS = [VIEW_PROPS_BASE, HOST_INSTANCE, NATIVE_SYNTHETIC_EVENT];

const ITERATOR_TYPE = 'Iterator';
const ASYNC_ITERATOR_TYPE = 'AsyncIterator';
const SYMBOL_GLOBAL = 'Symbol';

/**
 * Global TypeScript type names emitted by the renderer itself, so a custom import cannot bind them
 * without an `"as"` alias and silently shadow generated references elsewhere in the file.
 */
const GENERATED_GLOBAL_TYPES = new Set([
  'Promise',
  'Record',
  'React',
  ITERATOR_TYPE,
  ASYNC_ITERATOR_TYPE,
  SYMBOL_GLOBAL,
  ...Object.values(CORE_TYPES)
    .filter((entry) => !entry.from)
    .map((entry) => entry.name),
]);

/**
 * Renders a scanned surface as one TypeScript file: enums first, then records, unions, shared
 * objects, `@JSClass` classes, modules, and views, so every declaration precedes the ones that
 * reference it. References to types the `expo` and `react-native` packages provide become type-only
 * imports. The file ends with `NativePackage`, the type of the object that `requireNative` returns
 * for the package.
 */
export function renderSurface(
  scanned: ExportedSurface,
  options: RenderSurfaceOptions = {}
): RenderedSurface {
  const surface = withoutBackticks(scanned);
  const warnings: RenderWarning[] = [];

  // A declaration whose TS name is not an identifier, names a type this file imports, or repeats
  // one already declared in this file, cannot be emitted; it is reported and left out, so
  // references to it resolve as unknown rather than to an invalid or ambiguous declaration.
  const declaredNames = new Set<string>();
  const viewImportNames = new Map(
    surface.views.length > 0 ? VIEW_IMPORTS.map((type) => [type.name, type.from]) : []
  );
  const nameProblem = (name: string): string | null => {
    if (!isIdentifier(name)) {
      return `'${name}' is not a valid TypeScript identifier, so its declaration was skipped`;
    }
    if (BASE_CLASS_NAMES.has(name)) {
      return (
        `the TypeScript name '${name}' belongs to the base class imported from '${EXPO_PACKAGE}', ` +
        'so this declaration was skipped'
      );
    }
    const importedFrom = viewImportNames.get(name);
    if (importedFrom) {
      return (
        `the TypeScript name '${name}' belongs to a type imported from '${importedFrom}', ` +
        'so this declaration was skipped'
      );
    }
    if (declaredNames.has(name)) {
      return `another declaration already uses the TypeScript name '${name}', so this one was skipped`;
    }
    return null;
  };
  const declarable = <T extends { name: string; file: string }>(
    items: T[],
    tsNames: (item: T) => string[]
  ) =>
    items.filter((item) => {
      const names = tsNames(item);
      const problem = names.map(nameProblem).find((message) => message !== null);
      if (problem) {
        warnings.push({ kind: 'skipped', file: item.file, location: item.name, message: problem });
        return false;
      }
      for (const name of names) {
        declaredNames.add(name);
      }
      return true;
    });
  const enums = declarable(surface.enums, (enumeration) => [typeName(enumeration.name)]);
  const records = declarable(surface.records, (record) => [typeName(record.name)]);
  const unions = declarable(surface.unions, (union) => [typeName(union.name)]);
  const sharedObjects = declarable(surface.sharedObjects, (sharedObject) => [sharedObject.jsName]);
  const classes = declarable(surface.classes, (jsClass) => [jsClass.jsName]);
  const modules = declarable(surface.modules, (module) => [module.jsName]);
  const views = declarable(surface.views, (view) => [
    view.jsName,
    viewRefName(view),
    viewPropsName(view),
  ]);

  // Qualified Swift type name -> the TS name it is declared under in this file. The scanner reports
  // a resolved ref under the qualified name of its declaration.
  const refs = new Map<string, string>();
  for (const enumeration of enums) {
    refs.set(enumeration.name, typeName(enumeration.name));
  }
  for (const record of records) {
    refs.set(record.name, typeName(record.name));
  }
  for (const union of unions) {
    refs.set(union.name, typeName(union.name));
  }
  for (const sharedObject of sharedObjects) {
    refs.set(sharedObject.name, sharedObject.jsName);
  }
  for (const jsClass of classes) {
    refs.set(jsClass.name, jsClass.jsName);
  }
  for (const module of modules) {
    refs.set(module.name, module.jsName);
  }
  // Qualified Swift class name -> the TS name of a shared object or `@JSClass` class in this file.
  const classNames = new Map(
    [...sharedObjects, ...classes].map((jsClass) => [jsClass.name, jsClass.jsName])
  );

  // Module specifier -> rendered type import specifiers (`Foo` or `Foo as Bar`).
  const imports = new Map<string, Set<string>>();
  // Local identifier -> the type import binding that owns it.
  const importedBindings = new Map<string, { from: string; exported: string }>();
  const addImport = ({ name, from, as }: { name: string; from: string; as?: string }) => {
    const local = as ?? name;
    importedBindings.set(local, { from, exported: name });
    const specifier = local === name ? name : `${name} as ${local}`;
    const names = imports.get(from) ?? new Set<string>();
    names.add(specifier);
    imports.set(from, names);
  };
  const customTypes = options.types ?? {};
  const resolveCustomType = (
    swiftName: string,
    mapping: TypegenTypeMapping,
    warn: RenderContext['warn']
  ): string => {
    if (typeof mapping === 'string') {
      return mapping;
    }
    const exported = mapping.name ?? typeName(swiftName);
    const local = mapping.as ?? exported;
    const existingImport = importedBindings.get(local);
    if (existingImport) {
      if (existingImport.from === mapping.from && existingImport.exported === exported) {
        return local;
      }
      warn(
        'unknown',
        `mapped type '${swiftName}' imports '${local}' from '${mapping.from}', which conflicts ` +
          `with '${existingImport.exported}' imported from '${existingImport.from}'; set "as" in ` +
          'typegen.types to alias it, rendered as unknown'
      );
      return 'unknown';
    }
    const reservedViewImport = viewImportNames.get(local);
    if (reservedViewImport && (reservedViewImport !== mapping.from || exported !== local)) {
      warn(
        'unknown',
        `mapped type '${swiftName}' imports '${local}' from '${mapping.from}', which conflicts ` +
          `with '${local}' imported from '${reservedViewImport}'; set "as" in typegen.types to ` +
          'alias it, rendered as unknown'
      );
      return 'unknown';
    }
    if (declaredNames.has(local)) {
      warn(
        'unknown',
        `mapped type '${swiftName}' imports '${local}' from '${mapping.from}', which conflicts ` +
          'with a declaration in this file; set "as" in typegen.types to alias it, rendered as unknown'
      );
      return 'unknown';
    }
    if (GENERATED_GLOBAL_TYPES.has(local)) {
      warn(
        'unknown',
        `mapped type '${swiftName}' imports '${local}' from '${mapping.from}', which shadows the ` +
          `global '${local}' type used in generated code; set "as" in typegen.types to alias it, ` +
          'rendered as unknown'
      );
      return 'unknown';
    }
    addImport({ name: exported, from: mapping.from, as: local });
    declaredNames.add(local);
    return local;
  };
  if (modules.length > 0) {
    addImport(NATIVE_MODULE_BASE);
  }
  if (sharedObjects.length > 0) {
    addImport(SHARED_OBJECT_BASE);
  }
  const packageType = renderPackage(modules, sharedObjects, views);
  const hasPackageType = packageType !== null && !declaredNames.has(PACKAGE_TYPE_NAME);
  if (hasPackageType) {
    declaredNames.add(PACKAGE_TYPE_NAME);
  }

  const makeContext: ContextFactory = (file, location) => {
    const warn: RenderContext['warn'] = (kind, message) => {
      warnings.push({ kind, file, location, message });
    };
    return {
      warn,
      resolveRef: (name: string): string | undefined => {
        const local = refs.get(name);
        if (local) {
          return local;
        }
        if (Object.hasOwn(customTypes, name)) {
          return resolveCustomType(name, customTypes[name]!, warn);
        }
        const coreType = Object.hasOwn(CORE_TYPES, name) ? CORE_TYPES[name] : undefined;
        if (coreType?.from) {
          const existingImport = importedBindings.get(coreType.name);
          if (
            existingImport &&
            (existingImport.from !== coreType.from || existingImport.exported !== coreType.name)
          ) {
            warn(
              'unknown',
              `core type '${name}' imports '${coreType.name}' from '${coreType.from}', which ` +
                `conflicts with '${existingImport.exported}' imported from '${existingImport.from}'; ` +
                'set "as" on the conflicting entry in typegen.types to alias it, rendered as unknown'
            );
            return 'unknown';
          }
          if (!existingImport && declaredNames.has(coreType.name)) {
            warn(
              'unknown',
              `core type '${name}' imports '${coreType.name}' from '${coreType.from}', which ` +
                'conflicts with a declaration in this file, rendered as unknown'
            );
            return 'unknown';
          }
          addImport({ name: coreType.name, from: coreType.from });
        }
        return coreType?.name;
      },
    };
  };

  // The events type of a class takes a name derived from the class; when a scanned declaration
  // already owns that name, the map is inlined into the `extends` clause instead.
  const claimTypeName = (name: string): boolean => {
    if (declaredNames.has(name)) {
      return false;
    }
    declaredNames.add(name);
    return true;
  };

  const eventsTypes = new Map<string, string>();
  const declarations = [
    ...enums.map((enumeration) => renderEnum(enumeration, makeContext)),
    ...records.map((record) => renderRecord(record, makeContext)),
    ...unions.map((union) => renderUnion(union, makeContext)),
    ...sharedObjects.flatMap((sharedObject) =>
      renderSharedObject(sharedObject, makeContext, claimTypeName, eventsTypes)
    ),
    ...classes.map((jsClass) => renderJSClass(jsClass, makeContext)),
    ...modules.flatMap((module) =>
      renderModule(module, makeContext, claimTypeName, eventsTypes, classNames)
    ),
    ...views.flatMap((view) => renderView(view, makeContext, addImport)),
  ];
  const counts: DeclarationCounts = {
    modules: modules.length,
    sharedObjects: sharedObjects.length,
    classes: classes.length,
    records: records.length,
    enums: enums.length,
    unions: unions.length,
    views: views.length,
  };
  const rendered: RenderedDeclaration[] = [
    ...enums.map((e) => ({
      kind: 'enum' as const,
      name: typeName(e.name),
      nativeName: e.name,
      file: e.file,
    })),
    ...records.map((r) => ({
      kind: 'record' as const,
      name: typeName(r.name),
      nativeName: r.name,
      file: r.file,
    })),
    ...unions.map((u) => ({
      kind: 'union' as const,
      name: typeName(u.name),
      nativeName: u.name,
      file: u.file,
    })),
    ...sharedObjects.map((so) => ({
      kind: 'shared object' as const,
      name: so.jsName,
      nativeName: so.name,
      file: so.file,
    })),
    ...classes.map((c) => ({
      kind: 'class' as const,
      name: c.jsName,
      nativeName: c.name,
      file: c.file,
    })),
    ...modules.map((m) => ({
      kind: 'module' as const,
      name: m.jsName,
      nativeName: m.name,
      file: m.file,
    })),
    ...views.map((v) => ({
      kind: 'view' as const,
      name: v.jsName,
      nativeName: v.name,
      file: v.file,
    })),
  ];
  if (hasPackageType && packageType) {
    declarations.push(packageType);
  } else if (packageType) {
    const owner = rendered.find((declaration) => declaration.name === PACKAGE_TYPE_NAME);
    warnings.push({
      kind: 'skipped',
      file: owner?.file ?? '',
      location: PACKAGE_TYPE_NAME,
      message: `another declaration already uses the TypeScript name '${PACKAGE_TYPE_NAME}', so the package type was skipped`,
    });
  }
  const scope: RenderedScope = {
    enums,
    records,
    unions,
    sharedObjects,
    classes,
    modules,
    views,
    eventsTypes,
  };
  if (declarations.length === 0) {
    return { source: null, warnings, counts, declarations: rendered, scope };
  }
  const importBlock = [...imports.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(
      ([from, names]) =>
        `import type { ${[...names].sort().join(', ')} } from ${stringLiteral(from)};\n`
    )
    .join('');
  const sections = importBlock ? [HEADER, importBlock, ...declarations] : [HEADER, ...declarations];
  return { source: sections.join('\n'), warnings, counts, declarations: rendered, scope };
}

/**
 * An `Enumerable` enum crosses the boundary as its raw value, so it renders as a union of those
 * literal values. Integer cases without a written value follow Swift's rule: `0` for the first
 * case and one more than the predecessor for each next one.
 */
function renderEnum(enumeration: ExportedEnum, makeContext: ContextFactory): string {
  const { file, rawType, cases } = enumeration;
  const name = typeName(enumeration.name);
  const ctx = makeContext(file, enumeration.name);
  if (!rawType) {
    ctx.warn(
      'unknown',
      'the enum has no raw type, so its JS representation is not known and it was rendered as unknown'
    );
    return `export type ${name} = unknown;\n`;
  }
  let members: string[];
  if (rawType.kind === 'primitive' && rawType.typeof === 'string') {
    // A string case without a written value takes its own name; the scanner already applied that.
    members = cases.map((enumCase) => stringLiteral(enumCase.rawValue ?? enumCase.name));
  } else if (rawType.kind === 'primitive' && rawType.typeof === 'number') {
    const rendered = renderNumericMembers(enumeration, makeContext);
    if (rendered === null) {
      return `export type ${name} = number;\n`;
    }
    members = rendered;
  } else {
    ctx.warn(
      'unknown',
      `raw type '${rawType.kind === 'primitive' ? rawType.name : rawType.kind}' is neither a string ` +
        'nor a number, so the enum was rendered as unknown'
    );
    return `export type ${name} = unknown;\n`;
  }
  if (members.length === 0) {
    return `export type ${name} = never;\n`;
  }
  return `export type ${name} = ${members.join(' | ')};\n`;
}

/**
 * An integer or floating-point literal as Swift spells it: optional minus, then decimal, `0x`, `0b`,
 * or `0o` digits with optional `_` separators, or a decimal with a fraction.
 */
const NUMERIC_LITERAL =
  /^\s*(-?)(?:(0[xX][0-9a-fA-F][0-9a-fA-F_]*|0[bB][01][01_]*|0[oO][0-7][0-7_]*)|(\d[\d_]*)(\.\d[\d_]*)?)\s*$/;

/**
 * A numeric enum's raw values normalized to decimal literals, filling in implicit integer cases
 * (`0` for the first, then predecessor + 1), or `null` when a value cannot be evaluated without
 * compiling, which the caller renders as `number`. Only literals pass: Swift reads `0123` as
 * decimal while TS rejects it, and JS bitwise operators and shifts work on 32 bits, so `1 << 40`
 * would silently change value.
 */
function renderNumericMembers(
  enumeration: ExportedEnum,
  makeContext: ContextFactory
): string[] | null {
  const members: string[] = [];
  let nextImplicit: bigint | null = 0n;
  for (const enumCase of enumeration.cases) {
    if (enumCase.rawValue === undefined) {
      if (nextImplicit === null) {
        makeContext(enumeration.file, `${enumeration.name}.${enumCase.name}`).warn(
          'loosened',
          'implicit raw value after a non-integer raw value cannot be evaluated, so the enum was ' +
            'rendered as number'
        );
        return null;
      }
      members.push(nextImplicit.toString());
      nextImplicit += 1n;
      continue;
    }
    const literal = normalizeNumericLiteral(enumCase.rawValue);
    if (literal === null) {
      makeContext(enumeration.file, `${enumeration.name}.${enumCase.name}`).warn(
        'loosened',
        `raw value '${enumCase.rawValue}' cannot be evaluated without compiling, so the enum was ` +
          'rendered as number'
      );
      return null;
    }
    members.push(literal.text);
    nextImplicit = literal.integer !== null ? literal.integer + 1n : null;
  }
  return members;
}

/**
 * The decimal spelling of a Swift numeric literal and its exact integer value when it is an
 * integer, or `null` when the text is not a numeric literal.
 */
export function normalizeNumericLiteral(
  text: string
): { text: string; integer: bigint | null } | null {
  const match = NUMERIC_LITERAL.exec(text);
  if (!match) {
    return null;
  }
  const [, sign, prefixed, integer, fraction] = match;
  if (prefixed) {
    const value = BigInt(prefixed.replace(/_/g, ''));
    const signed = sign === '-' ? -value : value;
    return { text: signed.toString(), integer: signed };
  }
  const digits = (integer ?? '').replace(/_/g, '');
  if (fraction) {
    const num = Number(`${digits}${fraction.replace(/_/g, '')}`);
    if (!Number.isFinite(num)) {
      return null;
    }
    return { text: sign === '-' && num !== 0 ? `-${num}` : `${num}`, integer: null };
  }
  const value = BigInt(digits);
  const signed = sign === '-' ? -value : value;
  return { text: signed.toString(), integer: signed };
}

/** A single-quoted TypeScript string literal with escapes for quotes, backslashes, and line breaks. */
export function stringLiteral(value: string): string {
  const escaped = JSON.stringify(value).slice(1, -1).replace(/\\"/g, '"').replace(/'/g, "\\'");
  return `'${escaped}'`;
}

/**
 * A `@Union` decodes from whichever member payload matches first, so in TS it is the union of the
 * member types. Member names are Swift-side only and do not appear.
 */
function renderUnion(union: ExportedUnion, makeContext: ContextFactory): string {
  const name = typeName(union.name);
  const ctx = makeContext(union.file, union.name);
  if (union.members.length === 0) {
    ctx.warn('loosened', 'the union has no members, so it was rendered as never');
    return `export type ${name} = never;\n`;
  }
  const members = union.members.map((member) =>
    renderType(member.type, makeContext(union.file, `${union.name}.${member.name}`))
  );
  const rendered = members.length > 1 ? members.map(wrapForUnion) : members;
  return `export type ${name} = ${rendered.join(' | ')};\n`;
}

function renderRecord(record: ExportedRecord, makeContext: ContextFactory): string {
  const names = new MemberNames();
  const members: string[] = [];
  for (const property of record.properties) {
    const ctx = makeContext(record.file, `${record.name}.${property.name}`);
    if (!names.claimProperty(property.name)) {
      ctx.warn('skipped', memberTakenWarning(`JS name '${property.name}'`));
      continue;
    }
    const type = renderType(property.type, ctx);
    members.push(`${memberName(property.name)}${property.required ? '' : '?'}: ${type};`);
  }
  return block(`export type ${typeName(record.name)} = {`, members, '};');
}

/** The events type (when it got its own declaration) and the class, in that order. */
function renderSharedObject(
  sharedObject: ExportedSharedObject,
  makeContext: ContextFactory,
  claimTypeName: (name: string) => boolean,
  eventsTypes: Map<string, string>
): string[] {
  const members = renderClassMembers(sharedObject, makeContext);
  const events = renderEvents(sharedObject, sharedObject.jsName, makeContext, claimTypeName);
  if (events.typeName) {
    eventsTypes.set(sharedObject.jsName, events.typeName);
  }
  const base = `${SHARED_OBJECT_BASE.name}${events.typeArgument}`;
  const declaration = block(
    `export declare class ${sharedObject.jsName} extends ${base} {`,
    members,
    '}'
  );
  return events.declaration ? [events.declaration, declaration] : [declaration];
}

/**
 * A `@JSClass` class has the members of a shared object, but no events and no base class. The
 * members that it inherits from a `@JSClass` superclass are among its own, as for a shared object.
 */
function renderJSClass(jsClass: ExportedJSClass, makeContext: ContextFactory): string {
  return block(
    `export declare class ${jsClass.jsName} {`,
    renderClassMembers(jsClass, makeContext),
    '}'
  );
}

/** The constructor, properties, and functions of a shared object or `@JSClass` class. */
function renderClassMembers(jsClass: ExportedJSClass, makeContext: ContextFactory): string[] {
  const members: string[] = [];
  const names = new MemberNames();
  if (jsClass.initializer) {
    const parameters = renderParameters(
      jsClass.initializer.parameters,
      jsClass.file,
      `${jsClass.name}.init`,
      makeContext
    );
    members.push(`constructor(${parameters});`);
  } else {
    // Without a `@JS init`, JS cannot construct the object. A private constructor tells TypeScript
    // the same, instead of the implied public no-argument one.
    members.push('private constructor();');
  }
  for (const property of jsClass.properties) {
    const rendered = renderProperty(property, jsClass, makeContext, names, {
      includeStatic: true,
    });
    if (rendered) {
      members.push(rendered);
    }
  }
  for (const fn of jsClass.functions) {
    const rendered = renderFunction(fn, jsClass, makeContext, names, { includeStatic: true });
    if (rendered) {
      members.push(rendered);
    }
  }
  return members;
}

/**
 * The events type (when it got its own declaration) and the class, in that order. Like the module
 * object in the main runtime, the class has the classes of `@ExpoModule(classes:)` that this file
 * declares as members, after the properties and functions.
 */
function renderModule(
  module: ExportedModule,
  makeContext: ContextFactory,
  claimTypeName: (name: string) => boolean,
  eventsTypes: Map<string, string>,
  classNames: Map<string, string>
): string[] {
  // JS only ever sees the module instance that `requireNativeModule` returns, so a member the Swift
  // side declares `static` is still an instance member of that class in TS.
  const names = new MemberNames();
  const members = [
    ...module.properties.map((property) =>
      renderProperty(property, module, makeContext, names, { includeStatic: false })
    ),
    ...module.functions.map((fn) =>
      renderFunction(fn, module, makeContext, names, { includeStatic: false })
    ),
  ].filter((member): member is string => member !== null);
  const classMembers = moduleClassMembers(
    module,
    (qualifiedName) => classNames.get(qualifiedName),
    names,
    (location, message) => makeContext(module.file, location).warn('skipped', message)
  );
  for (const { jsName, className } of classMembers) {
    members.push(`${memberName(jsName)}: typeof ${className};`);
  }
  const events = renderEvents(module, module.jsName, makeContext, claimTypeName);
  if (events.typeName) {
    eventsTypes.set(module.jsName, events.typeName);
  }
  const base = `${NATIVE_MODULE_BASE.name}${events.typeArgument}`;
  const declaration = block(
    `export declare class ${module.jsName} extends ${base} {`,
    members,
    '}'
  );
  return events.declaration ? [events.declaration, declaration] : [declaration];
}

/** The name of the type of the ref of a view: `<JsName>Ref`. */
function viewRefName(view: ExportedView): string {
  return `${view.jsName}Ref`;
}

/** The name of the props type of a view: `<JsName>Props`. */
function viewPropsName(view: ExportedView): string {
  return `${view.jsName}Props`;
}

/**
 * The ref type, the props type, and the component type of a view, in that order. The ref gets the
 * host instance of the view with the `@JS` properties and functions of the view in its prototype
 * chain. The props are the props of `ViewProps`, then the value props and the events of the
 * `@ViewProps` struct, then `ref`. JS can omit every prop, because native code resets a prop that
 * React leaves out to its default. An event handler gets the payload in the `nativeEvent` of the
 * event, and an event without a payload gets an empty object. The component type, under the JS
 * name of the view, is the type of the component that JS reads from the module or package.
 */
function renderView(
  view: ExportedView,
  makeContext: ContextFactory,
  addImport: (type: { name: string; from: string }) => void
): string[] {
  addImport(HOST_INSTANCE);
  addImport(VIEW_PROPS_BASE);
  const refName = viewRefName(view);

  const names = new MemberNames();
  const refMembers = [
    ...view.properties.map((property) =>
      renderProperty(property, view, makeContext, names, { includeStatic: false })
    ),
    ...view.functions.map((fn) =>
      renderFunction(fn, view, makeContext, names, { includeStatic: false })
    ),
  ].filter((member): member is string => member !== null);
  const ref =
    refMembers.length > 0
      ? block(`export type ${refName} = ${HOST_INSTANCE.name} & {`, refMembers, '};')
      : `export type ${refName} = ${HOST_INSTANCE.name};\n`;

  const propNames = new MemberNames();
  propNames.claimProperty('ref');
  const props: string[] = [];
  if (!view.props) {
    makeContext(view.file, view.name).warn(
      'unknown',
      `the scan declares no @ViewProps struct named '${view.propsType}', so every prop of the view ` +
        'was rendered as unknown'
    );
    props.push('[prop: string]: unknown;');
  }
  for (const prop of view.props ?? []) {
    const ctx = makeContext(view.file, `${view.name}.${prop.name}`);
    if (!propNames.claimProperty(prop.name)) {
      ctx.warn('skipped', memberTakenWarning(`prop name '${prop.name}'`));
      continue;
    }
    props.push(`${memberName(prop.name)}?: ${renderType(prop.type, ctx)};`);
  }
  for (const event of view.events ?? []) {
    const ctx = makeContext(view.file, `${view.name}.${event.name}`);
    if (!propNames.claimProperty(event.name)) {
      ctx.warn('skipped', memberTakenWarning(`prop name '${event.name}'`));
      continue;
    }
    addImport(NATIVE_SYNTHETIC_EVENT);
    const payload = event.payload ? renderType(event.payload, ctx) : 'Record<string, never>';
    props.push(
      `${memberName(event.name)}?: (event: ${NATIVE_SYNTHETIC_EVENT.name}<${payload}>) => void;`
    );
  }
  props.push(`ref?: ${REF_TYPE}<${refName}>;`);
  const propsName = viewPropsName(view);
  const propsDeclaration = block(
    `export type ${propsName} = ${VIEW_PROPS_BASE.name} & {`,
    props,
    '};'
  );
  const component = `export type ${view.jsName} = ${COMPONENT_TYPE}<${propsName}>;\n`;
  return [ref, propsDeclaration, component];
}

/**
 * The type of the object that `requireNative` returns for the package: its modules, its top-level
 * shared object classes, and its views, under their JS names. Autolinking registers only the ones
 * that are `public` or `open`, because the modules provider in the app target references them, and
 * only top-level shared objects, because `scan-packages` reports no nested ones. `null` when the
 * package has none.
 */
function renderPackage(
  modules: ExportedModule[],
  sharedObjects: ExportedSharedObject[],
  views: ExportedView[]
): string | null {
  const members = [
    ...modules.filter(isPublic).map((module) => `${module.jsName}: ${module.jsName};`),
    ...sharedObjects
      .filter((sharedObject) => isPublic(sharedObject) && !sharedObject.name.includes('.'))
      .map((sharedObject) => `${sharedObject.jsName}: typeof ${sharedObject.jsName};`),
    ...views.filter(isPublic).map((view) => `${view.jsName}: ${view.jsName};`),
  ];
  if (members.length === 0) {
    return null;
  }
  return block(`export type ${PACKAGE_TYPE_NAME} = {`, members, '};');
}

export function isPublic({ accessLevel }: ExportedAccess): boolean {
  return accessLevel === 'public' || accessLevel === 'open';
}

/**
 * Whether the JS name of the member starts with two underscores, which makes it private to the package,
 * like the `__expo_ui_shared_object__` property of `@expo/ui`. The types and the mocks leave these
 * members out.
 */
export function isPrivateMember({ jsName }: { jsName?: string }): boolean {
  return jsName?.startsWith('__') ?? false;
}

type Owner = { name: string; file: string };
type EventOwner = Owner & { events: ExportedEvent[] };

type RenderedEvents = {
  /** `export type XEvents = { ... };`, or absent when the map was inlined or there are no events. */
  declaration?: string;
  /** The name of the type in `declaration`. */
  typeName?: string;
  /** The type argument for the base class: `<XEvents>`, `<{ ... }>`, or empty without events. */
  typeArgument: string;
};

/**
 * The events map of a module or shared object: one listener signature per event under its JS name,
 * declared as `export type <JsName>Events` and passed to the base class, the way hand-written
 * modules do. When a scanned declaration already owns that name, the map is inlined into the type
 * argument instead. A repeated JS name is skipped with a warning, since the map holds one signature
 * per name.
 */
function renderEvents(
  owner: EventOwner,
  jsName: string,
  makeContext: ContextFactory,
  claimTypeName: (name: string) => boolean
): RenderedEvents {
  const taken = new Set<string>();
  const listeners: string[] = [];
  for (const event of owner.events) {
    const ctx = makeContext(owner.file, `${owner.name}.${event.name}`);
    if (taken.has(event.jsName)) {
      ctx.warn(
        'skipped',
        `another event already uses the JS name '${event.jsName}', so this one was skipped`
      );
      continue;
    }
    taken.add(event.jsName);
    const payload = event.payload ? `payload: ${renderType(event.payload, ctx)}` : '';
    listeners.push(`${memberName(event.jsName)}(${payload}): void;`);
  }
  if (listeners.length === 0) {
    return { typeArgument: '' };
  }
  const typeName = `${jsName}Events`;
  if (!claimTypeName(typeName)) {
    makeContext(owner.file, owner.name).warn(
      'inlined',
      `another declaration already uses the TypeScript name '${typeName}', so the events map was inlined`
    );
    return { typeArgument: `<{\n${listeners.map((listener) => `  ${listener}\n`).join('')}}>` };
  }
  return {
    declaration: block(`export type ${typeName} = {`, listeners, '};'),
    typeName,
    typeArgument: `<${typeName}>`,
  };
}

type MemberOptions = { includeStatic: boolean };

/** Renders one property, or `null` when it's private or its name is already taken in the body. */
function renderProperty(
  property: ExportedProperty,
  owner: Owner,
  makeContext: ContextFactory,
  names: MemberNames,
  { includeStatic }: MemberOptions
): string | null {
  if (isPrivateMember(property)) {
    return null;
  }
  const ctx = makeContext(owner.file, `${owner.name}.${property.name}`);
  const name = memberKeyName(property, ctx);
  if (name === null) {
    return null;
  }
  if (!names.claimProperty(memberKey(name.key, includeStatic && property.static))) {
    ctx.warn('skipped', memberTakenWarning(name.label));
    return null;
  }
  let type: string;
  if (property.type) {
    type = renderType(property.type, ctx);
  } else {
    ctx.warn('unknown', 'type could not be determined from the declaration, rendered as unknown');
    type = 'unknown';
  }
  const modifiers = `${includeStatic && property.static ? 'static ' : ''}${property.readonly ? 'readonly ' : ''}`;
  return `${modifiers}${name.declared}: ${type};`;
}

/** Renders one function, or `null` when it's private or a property already owns its name in the body. */
function renderFunction(
  fn: ExportedFunction,
  owner: Owner,
  makeContext: ContextFactory,
  names: MemberNames,
  { includeStatic }: MemberOptions
): string | null {
  if (isPrivateMember(fn)) {
    return null;
  }
  const location = `${owner.name}.${fn.name}`;
  const name = memberKeyName(fn, makeContext(owner.file, location));
  if (name === null) {
    return null;
  }
  if (!names.claimFunction(memberKey(name.key, includeStatic && fn.static))) {
    makeContext(owner.file, location).warn('skipped', memberTakenWarning(name.label));
    return null;
  }
  const parameters = renderParameters(fn.parameters, owner.file, location, makeContext);
  const returns =
    iteratorReturnType(fn) ??
    renderReturnType(fn.returns, fn.async, makeContext(owner.file, `${location}()`));
  return `${includeStatic && fn.static ? 'static ' : ''}${name.declared}(${parameters}): ${returns};`;
}

/**
 * The JavaScript value types that a native function returns unconverted. `renderType` can't resolve
 * them, so they render as `unknown`.
 */
const JAVASCRIPT_VALUE_TYPES = new Set(['JavaScriptValue', 'JavaScriptObject']);

/**
 * The return type of a synchronous `[Symbol.iterator]` or `[Symbol.asyncIterator]` method that
 * returns a JavaScript value: `Iterator<unknown>` or `AsyncIterator<unknown>`, so that TypeScript
 * accepts the class in `for...of`, spread and `for await...of`. The element type isn't known. `null`
 * for any other function.
 */
export function iteratorReturnType(fn: ExportedFunction): string | null {
  if (
    fn.symbol?.kind !== 'wellKnown' ||
    fn.async ||
    fn.returns?.kind !== 'ref' ||
    !JAVASCRIPT_VALUE_TYPES.has(fn.returns.name)
  ) {
    return null;
  }
  switch (fn.symbol.name) {
    case 'iterator':
      return `${ITERATOR_TYPE}<unknown>`;
    case 'asyncIterator':
      return `${ASYNC_ITERATOR_TYPE}<unknown>`;
    default:
      return null;
  }
}

/** How a function or property is declared, and the key it claims in its body. */
type MemberKeyName = {
  /** The member name as declared: the JS name, or a computed name such as `[Symbol.iterator]`. */
  declared: string;
  /** The key the member claims, which a JS name and a symbol never share. */
  key: string;
  /** How a warning names the key. */
  label: string;
};

/**
 * The declared name and the key of a function or property: its JS name, or for a member bound
 * under a well-known symbol, the computed name `[Symbol.iterator]`. `null` for a member bound under
 * a registered symbol, which TypeScript can't declare in a class: a computed member name needs a
 * `unique symbol` type, and `Symbol.for()` returns `symbol`.
 */
export function memberKeyName(
  member: ExportedFunction | ExportedProperty,
  ctx: RenderContext
): MemberKeyName | null {
  const { jsName, symbol } = member;
  if (jsName !== undefined) {
    return { declared: memberName(jsName), key: jsNameKey(jsName), label: `JS name '${jsName}'` };
  }
  if (symbol?.kind === 'wellKnown') {
    const expression = `${SYMBOL_GLOBAL}.${symbol.name}`;
    return {
      declared: `[${expression}]`,
      key: `symbol ${expression}`,
      label: `symbol '${expression}'`,
    };
  }
  const expression = symbol ? `Symbol.for(${JSON.stringify(symbol.name)})` : 'an unknown key';
  ctx.warn(
    'skipped',
    `TypeScript can't declare a class member under '${expression}', so this one was skipped`
  );
  return null;
}

export function renderParameters(
  parameters: ExportedParameter[],
  file: string,
  location: string,
  makeContext: ContextFactory
): string {
  const lastRequiredIndex = parameters.findLastIndex((parameter) => !parameter.optional);
  const names = parameterNames(parameters.map((parameter) => parameter.name));
  return parameters
    .map((parameter, index) => {
      const name = names[index];
      // The warning names the parameter as Swift declares it, even when TS needs another name.
      const type = renderType(parameter.type, makeContext(file, `${location}(${parameter.name})`));
      if (!parameter.optional) {
        return `${name}: ${type}`;
      }
      // TypeScript only allows optional parameters at the end of the list. Swift allows a defaulted
      // parameter before a required one, so such a parameter accepts `undefined` explicitly instead.
      return index < lastRequiredIndex
        ? `${name}: ${wrapForUnion(type)} | undefined`
        : `${name}?: ${type}`;
    })
    .join(', ');
}

/**
 * The TypeScript name of an enum, record, or union: its Swift name without the types it is nested
 * in (`Encoding` for `Options.Encoding`), the way JS sees a nested shared object by default.
 */
export function typeName(qualifiedName: string): string {
  return qualifiedName.slice(qualifiedName.lastIndexOf('.') + 1);
}

/** The key that a member with the JS name claims in its body. A symbol member claims another key. */
export function jsNameKey(jsName: string): string {
  return `name ${jsName}`;
}

/** The namespace-qualified key a member occupies in its body. */
export function memberKey(jsName: string, isStatic: boolean): string {
  return isStatic ? `static ${jsName}` : jsName;
}

/** Lays out a declaration body with two-space indentation and a trailing newline. */
function block(open: string, members: string[], close: string): string {
  if (members.length === 0) {
    return `${open}${close}\n`;
  }
  return `${open}\n${members.map((member) => `  ${member}`).join('\n')}\n${close}\n`;
}

/**
 * The surface with Swift backticks removed from every declaration, member, event, case, and
 * parameter name, so `` `default` `` renders as `default`.
 */
function withoutBackticks(surface: ExportedSurface): ExportedSurface {
  const parameter = (p: ExportedParameter): ExportedParameter => ({
    ...p,
    label: stripBackticks(p.label),
    name: stripBackticks(p.name),
  });
  const fn = (f: ExportedFunction): ExportedFunction => ({
    ...f,
    name: stripBackticks(f.name),
    jsName: f.jsName && stripBackticks(f.jsName),
    parameters: f.parameters.map(parameter),
  });
  const property = (p: ExportedProperty): ExportedProperty => ({
    ...p,
    name: stripBackticks(p.name),
    jsName: p.jsName && stripBackticks(p.jsName),
  });
  const event = (e: ExportedEvent): ExportedEvent => ({
    ...e,
    name: stripBackticks(e.name),
    jsName: stripBackticks(e.jsName),
  });
  const jsClass = (c: ExportedJSClass): ExportedJSClass => ({
    ...c,
    name: stripBackticks(c.name),
    jsName: stripBackticks(c.jsName),
    initializer: c.initializer && {
      ...c.initializer,
      parameters: c.initializer.parameters.map(parameter),
    },
    functions: c.functions.map(fn),
    properties: c.properties.map(property),
    events: c.events.map(event),
  });
  return {
    ...surface,
    enums: surface.enums.map((e) => ({
      ...e,
      name: stripBackticks(e.name),
      cases: e.cases.map((c) => ({ ...c, name: stripBackticks(c.name) })),
    })),
    records: surface.records.map((r) => ({
      ...r,
      name: stripBackticks(r.name),
      properties: r.properties.map((p) => ({ ...p, name: stripBackticks(p.name) })),
    })),
    unions: surface.unions.map((u) => ({
      ...u,
      name: stripBackticks(u.name),
      members: u.members.map((m) => ({ ...m, name: stripBackticks(m.name) })),
    })),
    sharedObjects: surface.sharedObjects.map(jsClass),
    classes: surface.classes.map(jsClass),
    modules: surface.modules.map((m) => ({
      ...m,
      name: stripBackticks(m.name),
      jsName: stripBackticks(m.jsName),
      functions: m.functions.map(fn),
      properties: m.properties.map(property),
      events: m.events.map(event),
    })),
    views: surface.views.map((v) => ({
      ...v,
      name: stripBackticks(v.name),
      jsName: stripBackticks(v.jsName),
      props: v.props?.map((p) => ({ ...p, name: stripBackticks(p.name) })),
      events: v.events?.map((e) => ({ ...e, name: stripBackticks(e.name) })),
      functions: v.functions.map(fn),
      properties: v.properties.map(property),
    })),
  };
}

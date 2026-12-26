import type {
  ExportedEnum,
  ExportedFunction,
  ExportedJSClass,
  ExportedModule,
  ExportedProperty,
  ExportedRecord,
  ExportedView,
  TypeNode,
} from 'expo-modules-macros';

import { memberName, parameterNames } from './identifiers';
import {
  CORE_TYPES,
  GENERATED_HEADER_PREFIX,
  isPrivateMember,
  isPublic,
  iteratorReturnType,
  jsNameKey,
  memberKey,
  memberKeyName,
  MemberNames,
  memberTakenWarning,
  normalizeNumericLiteral,
  renderParameters,
  stringLiteral,
  typeName,
  type ContextFactory,
  type RenderedScope,
  type RenderWarning,
} from './renderSurface';
import { renderReturnType, renderType, type RenderContext } from './renderType';

export type RenderMocksOptions = {
  /**
   * The module that the mocks import the generated types from, relative to the file of the mocks,
   * for example `../src/package.generated`.
   */
  typesModule: string;
};

export type RenderedMocks = {
  /** The contents of the file of the mocks, or `null` when the package has nothing to mock. */
  source: string | null;
  warnings: RenderWarning[];
  /** How many mocks of each kind the source holds. */
  counts: MockCounts;
  /** Whether the source imports types from the types file. */
  importsTypes: boolean;
};

export type MockCounts = {
  modules: number;
  sharedObjects: number;
  classes: number;
  views: number;
};

const HEADER =
  `${GENERATED_HEADER_PREFIX} Don't edit it: change the mocks in \`mocks/native.ts\`.\n` +
  `// Regenerate with \`expo-modules mockgen\`.\n`;

/** The export that holds the views of the package, which jest-expo reads. */
const VIEWS_EXPORT = 'views';

/** The JavaScript classes of the core types that `CORE_TYPES` maps, for their default values. */
const CORE_TYPE_DEFAULTS: Record<string, string> = {
  ArrayBuffer: 'new ArrayBuffer(0)',
  TypedArray: 'new Uint8Array()',
};

/** The default value of each `typeof` a primitive can report. */
const PRIMITIVE_DEFAULTS: Record<string, string> = {
  boolean: 'false',
  number: '0',
  string: "''",
  bigint: '0n',
  symbol: 'Symbol()',
  undefined: 'undefined',
  object: '{}',
};

/** The value for a type that has no default value, which TypeScript accepts for any type. */
const NO_VALUE = 'undefined as never';

type MockClass = {
  jsClass: ExportedJSClass;
  kind: 'sharedObject' | 'class';
};

type Owner = { name: string; file: string };

/** A property of a mock: `declared: type = value`. */
type Field = { declared: string; type: string; value: string };

/**
 * Renders the Jest mocks of a rendered surface as one TypeScript file, for jest-expo to load from the
 * `mocks/native` file of the package. Each module becomes a class that extends `NativeModule`, which
 * jest-expo creates one instance of. Each shared object and `@JSClass` class becomes a class, which
 * extends the mock of its superclass, or `SharedObject` or `SharedRef` for a shared object, and has the
 * constructor of its `@JS init` with optional parameters. The public
 * views become the `views` export, with their `@JS` functions and properties. A function returns a
 * default value of its result type, such as `false`, `0`, `''`, `null` for an optional, the first case
 * of an enum, or a new instance of a mock class, and an `async` function returns a promise of it. A
 * property starts with such a value, and a test can assign another one. A property whose value would
 * create an instance of its own class again, or of a class that the file declares later, starts as
 * `undefined` with a warning.
 *
 * The file declares the members with the types of the types file, and imports the types of records,
 * enums, unions and events from it, as `import type`, because the types file declares only types.
 */
export function renderMocks(
  scope: RenderedScope,
  { typesModule }: RenderMocksOptions
): RenderedMocks {
  const warnings: RenderWarning[] = [];
  const views = scope.views.filter(isPublic);

  // jest-expo reads the `views` export as the views of the package, also when the package has none.
  const withoutViewsName = <T extends { name: string; jsName: string; file: string }>(items: T[]) =>
    items.filter((item) => {
      if (item.jsName !== VIEWS_EXPORT) {
        return true;
      }
      warnings.push({
        kind: 'skipped',
        file: item.file,
        location: item.name,
        message: `jest-expo reads the '${VIEWS_EXPORT}' export as the views of the package, so the mock of this one was skipped`,
      });
      return false;
    });
  const sharedObjects = sortBySuperclass(withoutViewsName(scope.sharedObjects));
  const classes = sortBySuperclass(withoutViewsName(scope.classes));
  // Like the views, only the public modules are in the package, because autolinking registers only these.
  const modules = withoutViewsName(scope.modules.filter(isPublic));

  const mockClasses = new Map<string, MockClass>([
    ...sharedObjects.map((jsClass): [string, MockClass] => [
      jsClass.name,
      { jsClass, kind: 'sharedObject' },
    ]),
    ...classes.map((jsClass): [string, MockClass] => [jsClass.name, { jsClass, kind: 'class' }]),
  ]);
  /** The classes in the order that the file declares them. */
  const declarationOrder = [...mockClasses.keys()];
  const modulesByName = new Map(modules.map((module) => [module.name, module]));
  const enumsByName = new Map(scope.enums.map((enumeration) => [enumeration.name, enumeration]));
  const recordsByName = new Map(scope.records.map((record) => [record.name, record]));
  const unionsByName = new Map(scope.unions.map((union) => [union.name, union]));

  // Module specifier -> type names to import from it.
  const imports = new Map<string, Set<string>>();
  const addImport = (name: string, from: string) => {
    const names = imports.get(from) ?? new Set<string>();
    names.add(name);
    imports.set(from, names);
  };

  const resolveRef = (name: string): string | undefined => {
    const local = mockClasses.get(name)?.jsClass.jsName ?? modulesByName.get(name)?.jsName;
    if (local) {
      return local;
    }
    const declared = enumsByName.get(name) ?? recordsByName.get(name) ?? unionsByName.get(name);
    if (declared) {
      addImport(typeName(declared.name), typesModule);
      return typeName(declared.name);
    }
    const coreType = CORE_TYPES[name];
    if (coreType?.from) {
      addImport(coreType.name, coreType.from);
    }
    return coreType?.name;
  };
  // The types file renders the same types and reports their warnings, so they aren't repeated here.
  const makeContext: ContextFactory = (): RenderContext => ({ resolveRef, warn: () => {} });
  const ctx = makeContext('', '');

  /**
   * The qualified names of the classes that the default value of the type creates. `visited` has the
   * records and unions whose values are being created, which the value doesn't create again.
   */
  const createdClasses = (node: TypeNode, visited = new Set<string>()): string[] => {
    switch (node.kind) {
      case 'ref': {
        if (mockClasses.has(node.name)) {
          return [node.name];
        }
        const record = recordsByName.get(node.name);
        if (record && !visited.has(record.name)) {
          const nested = new Set(visited).add(record.name);
          return record.properties
            .filter((property) => property.required)
            .flatMap((property) => createdClasses(property.type, nested));
        }
        const union = unionsByName.get(node.name);
        if (union?.members[0] && !visited.has(union.name)) {
          return createdClasses(union.members[0].type, new Set(visited).add(union.name));
        }
        return [];
      }
      case 'promise':
        return createdClasses(node.value, visited);
      case 'tuple':
        return node.elements.flatMap((element) => createdClasses(element, visited));
      case 'object':
        return node.properties.flatMap((property) => createdClasses(property.type, visited));
      default:
        return [];
    }
  };

  /** The types of the instance properties that `new` sets, also those of the mock superclasses. */
  const instancePropertyTypes = (className: string): TypeNode[] => {
    const types: TypeNode[] = [];
    for (
      let current = mockClasses.get(className);
      current;
      current = superclassMock(current.jsClass, mockClasses)
    ) {
      for (const property of current.jsClass.properties) {
        if (!property.static && property.type && !isPrivateMember(property)) {
          types.push(property.type);
        }
      }
    }
    return types;
  };

  /** The classes that creating an instance of each of the classes creates, with these classes. */
  const allCreatedClasses = (classNames: string[]): Set<string> => {
    const created = new Set<string>();
    const add = (className: string) => {
      if (created.has(className)) {
        return;
      }
      created.add(className);
      // `new` also runs the field initializers of the mock superclasses.
      const mockClass = mockClasses.get(className);
      const superclass = mockClass && superclassMock(mockClass.jsClass, mockClasses);
      if (superclass) {
        add(superclass.jsClass.name);
      }
      for (const type of instancePropertyTypes(className)) {
        createdClasses(type).forEach(add);
      }
    };
    classNames.forEach(add);
    return created;
  };

  /**
   * A value of the type, as a JavaScript expression. `visited` has the records and unions whose values
   * are being created: the value of one of them inside its own value is `undefined`.
   */
  const defaultValue = (node: TypeNode, visited = new Set<string>()): string => {
    switch (node.kind) {
      case 'primitive':
        return PRIMITIVE_DEFAULTS[node.typeof] ?? 'undefined';
      case 'optional':
        return 'null';
      case 'array':
        return '[]';
      case 'dictionary':
        // `Record<K, V>` with the keys of an enum or a union requires every key.
        return node.key.kind === 'primitive' ? '{}' : '{} as never';
      case 'promise':
        return `Promise.resolve(${defaultValue(node.value, visited)})`;
      case 'tuple':
        return `[${node.elements.map((element) => defaultValue(element, visited)).join(', ')}]`;
      case 'object':
        return objectLiteral(
          node.properties.map(
            (property) => `${memberName(property.name)}: ${defaultValue(property.type, visited)}`
          )
        );
      case 'function':
        return closureValue(node, visited);
      case 'ref':
        return refValue(node.name, visited);
      case 'sharedRef':
      case 'unknown':
        return 'undefined';
    }
  };

  /** A closure that returns the default value of the result of the function type. */
  const closureValue = (
    node: Extract<TypeNode, { kind: 'function' }>,
    visited: Set<string>
  ): string => {
    if (!node.returns) {
      return node.async ? 'async () => {}' : '() => {}';
    }
    if (node.async) {
      const value = node.returns.kind === 'promise' ? node.returns.value : node.returns;
      return `async () => ${arrowBody(defaultValue(value, visited))}`;
    }
    return `() => ${arrowBody(defaultValue(node.returns, visited))}`;
  };

  const refValue = (name: string, visited: Set<string>): string => {
    const mockClass = mockClasses.get(name);
    if (mockClass) {
      return `new ${mockClass.jsClass.jsName}()`;
    }
    const enumeration = enumsByName.get(name);
    if (enumeration) {
      return enumValue(enumeration);
    }
    const record = recordsByName.get(name);
    if (record) {
      return recordValue(record, visited);
    }
    const union = unionsByName.get(name);
    if (union) {
      if (!union.members[0] || visited.has(union.name)) {
        return NO_VALUE;
      }
      return defaultValue(union.members[0].type, new Set(visited).add(union.name));
    }
    // Only native code creates the instance of a module.
    if (modulesByName.has(name)) {
      return NO_VALUE;
    }
    if (CORE_TYPE_DEFAULTS[name]) {
      return CORE_TYPE_DEFAULTS[name];
    }
    return CORE_TYPES[name] ? `new ${CORE_TYPES[name].name}()` : 'undefined';
  };

  /** The raw value of the first case, like the types file renders the enum. */
  const enumValue = (enumeration: ExportedEnum): string => {
    const name = typeName(enumeration.name);
    const [first] = enumeration.cases;
    const { rawType } = enumeration;
    if (
      rawType?.kind !== 'primitive' ||
      (rawType.typeof !== 'string' && rawType.typeof !== 'number')
    ) {
      return 'undefined';
    }
    if (!first) {
      return NO_VALUE;
    }
    addImport(name, typesModule);
    if (rawType.typeof === 'string') {
      return `${stringLiteral(first.rawValue ?? first.name)} as ${name}`;
    }
    const value =
      first.rawValue === undefined ? '0' : normalizeNumericLiteral(first.rawValue)?.text;
    return `${value ?? '0'} as ${name}`;
  };

  /** An object with the default values of the properties that JavaScript must pass. */
  const recordValue = (record: ExportedRecord, visited: Set<string>): string => {
    if (visited.has(record.name)) {
      return NO_VALUE;
    }
    const nested = new Set(visited).add(record.name);
    return objectLiteral(
      record.properties
        .filter((property) => property.required)
        .map((property) => `${memberName(property.name)}: ${defaultValue(property.type, nested)}`)
    );
  };

  /**
   * The statement that returns the default value of the function's result, or `null` for a function
   * without one.
   */
  const returnStatement = (fn: ExportedFunction): string | null => {
    if (fn.symbol?.kind === 'wellKnown' && iteratorReturnType(fn)) {
      return fn.symbol.name === 'iterator'
        ? 'return [][Symbol.iterator]();'
        : 'return (async function* () {})();';
    }
    if (!fn.returns) {
      return null;
    }
    if (fn.async) {
      const value = fn.returns.kind === 'promise' ? fn.returns.value : fn.returns;
      return `return ${defaultValue(value)};`;
    }
    return `return ${defaultValue(fn.returns)};`;
  };

  /** One function with a body that returns the default value, or `null` when it can't be declared. */
  const renderMethod = (
    fn: ExportedFunction,
    owner: Owner,
    names: MemberNames,
    declaredFunctions: Set<string>,
    includeStatic: boolean
  ): string | null => {
    if (isPrivateMember(fn)) {
      return null;
    }
    const location = `${owner.name}.${fn.name}`;
    const name = memberKeyName(fn, ctx);
    if (name === null) {
      return null;
    }
    const isStatic = includeStatic && fn.static;
    const key = memberKey(name.key, isStatic);
    // Unlike a type, a class has one implementation of a function, so an overload is left out.
    if (declaredFunctions.has(key) || !names.claimFunction(key)) {
      return null;
    }
    declaredFunctions.add(key);
    const parameters = renderParameters(fn.parameters, owner.file, location, makeContext);
    const returns = iteratorReturnType(fn) ?? renderReturnType(fn.returns, fn.async, ctx);
    const signature = `${isStatic ? 'static ' : ''}${fn.async ? 'async ' : ''}${name.declared}(${parameters}): ${returns}`;
    const statement = returnStatement(fn);
    return statement ? `${signature} {\n  ${statement}\n}` : `${signature} {}`;
  };

  /**
   * The parts of one property with its default value, or `null` when it can't be declared. The value
   * of an instance property doesn't create an instance of `owningClass` again, which would never end.
   * The value of a static property is created when the file loads, so it creates instances of the
   * classes that the file declares before `owningClass` only. Without `typed`, the field has no type,
   * so the file doesn't import the type for it.
   */
  const renderField = (
    property: ExportedProperty,
    owner: Owner,
    names: MemberNames,
    {
      includeStatic,
      owningClass,
      typed = true,
    }: { includeStatic: boolean; owningClass?: string; typed?: boolean }
  ): Field | null => {
    if (isPrivateMember(property)) {
      return null;
    }
    const name = memberKeyName(property, ctx);
    if (name === null) {
      return null;
    }
    const isStatic = includeStatic && property.static;
    if (!names.claimProperty(memberKey(name.key, isStatic))) {
      return null;
    }
    const type = typed && property.type ? renderType(property.type, ctx) : 'unknown';
    if (!property.type) {
      return { declared: `${isStatic ? 'static ' : ''}${name.declared}`, type, value: 'undefined' };
    }
    let problem: string | false = false;
    if (owningClass) {
      const created = allCreatedClasses(createdClasses(property.type));
      const ownIndex = declarationOrder.indexOf(owningClass);
      problem = isStatic
        ? [...created].some((className) => declarationOrder.indexOf(className) > ownIndex) &&
          'the file declares the class of its value after this class'
        : created.has(owningClass) && 'its value would create an instance of this class again';
    }
    if (problem) {
      warnings.push({
        kind: 'loosened',
        file: owner.file,
        location: `${owner.name}.${property.name}`,
        message: `${problem}, so the mock starts it as undefined. Set it in mocks/native.ts if a test reads it`,
      });
    }
    // The default value is rendered only when it's used, so it imports no unused type.
    const value = problem ? NO_VALUE : defaultValue(property.type);
    return { declared: `${isStatic ? 'static ' : ''}${name.declared}`, type, value };
  };

  const renderClass = ({ jsClass, kind }: MockClass): string => {
    const superclass = superclassMock(jsClass, mockClasses);
    const eventsType = scope.eventsTypes.get(jsClass.jsName);
    if (eventsType && !superclass) {
      addImport(eventsType, typesModule);
    }
    let heritage = '';
    if (superclass) {
      heritage = ` extends ${superclass.jsClass.jsName}`;
    } else if (kind === 'sharedObject' && jsClass.sharedRef) {
      const nativeRefType = stringLiteral(jsClass.sharedRef.nativeRefType ?? 'unknown');
      heritage = ` extends globalThis.expo.SharedRef<${nativeRefType}${eventsType ? `, ${eventsType}` : ''}>`;
    } else if (kind === 'sharedObject') {
      heritage = ` extends globalThis.expo.SharedObject${eventsType ? `<${eventsType}>` : ''}`;
    }
    // The mock of the superclass declares the members that the class inherits from it.
    const isOwn = (member: { inheritedFrom?: string }) => !superclass || !member.inheritedFrom;
    const owner = { name: jsClass.name, file: jsClass.file };
    const names = new MemberNames();
    const declaredFunctions = new Set<string>();
    const members: string[] = [];
    // A subclass inherits the `nativeRefType` of the mock of its superclass, unless it changes it.
    const nativeRefType = jsClass.sharedRef?.nativeRefType;
    if (nativeRefType && nativeRefType !== superclass?.jsClass.sharedRef?.nativeRefType) {
      members.push(`override nativeRefType = ${stringLiteral(nativeRefType)};`);
    }
    if (jsClass.initializer) {
      // The parameters are optional, so the mock of a subclass, and a class in `mocks/native.ts` that
      // replaces the mock, call `super()` without arguments and can take other parameters.
      const { parameters: initializerParameters } = jsClass.initializer;
      const uniqueNames = parameterNames(initializerParameters.map((parameter) => parameter.name));
      const parameters = initializerParameters
        .map((parameter, index) => `${uniqueNames[index]}?: ${renderType(parameter.type, ctx)}`)
        .join(', ');
      members.push(`constructor(${parameters}) {${heritage ? '\n  super();\n' : ''}}`);
    }
    for (const property of jsClass.properties.filter(isOwn)) {
      const field = renderField(property, owner, names, {
        includeStatic: true,
        owningClass: jsClass.name,
      });
      if (field) {
        members.push(`${field.declared}: ${field.type} = ${field.value};`);
      }
    }
    for (const fn of jsClass.functions.filter(isOwn)) {
      const method = renderMethod(fn, owner, names, declaredFunctions, true);
      if (method) {
        members.push(method);
      }
    }
    return body(`export class ${jsClass.jsName}${heritage} {`, members, '}');
  };

  // JavaScript only sees the instance of a module, so a `static` member is an instance member.
  const renderModule = (module: ExportedModule): string => {
    const eventsType = scope.eventsTypes.get(module.jsName);
    if (eventsType) {
      addImport(eventsType, typesModule);
    }
    const owner = { name: module.name, file: module.file };
    const names = new MemberNames();
    const declaredFunctions = new Set<string>();
    const members: string[] = [];
    for (const property of module.properties) {
      const field = renderField(property, owner, names, { includeStatic: false });
      if (field) {
        members.push(`${field.declared}: ${field.type} = ${field.value};`);
      }
    }
    for (const fn of module.functions) {
      const method = renderMethod(fn, owner, names, declaredFunctions, false);
      if (method) {
        members.push(method);
      }
    }
    // Like native, the classes in `@ExpoModule(classes:)` are members of the module.
    for (const moduleClass of module.classes) {
      const mockClass = mockClasses.get(moduleClass.name);
      if (!mockClass || !moduleClass.jsName) {
        continue;
      }
      if (!names.claimProperty(jsNameKey(moduleClass.jsName))) {
        warnings.push({
          kind: 'skipped',
          file: module.file,
          location: `${module.name}.${moduleClass.jsName}`,
          message: memberTakenWarning(`JS name '${moduleClass.jsName}'`),
        });
        continue;
      }
      members.push(`${memberName(moduleClass.jsName)} = ${mockClass.jsClass.jsName};`);
    }
    const base = `globalThis.expo.NativeModule${eventsType ? `<${eventsType}>` : ''}`;
    return body(`export class ${module.jsName} extends ${base} {`, members, '}');
  };

  /** The `@JS` properties and functions of a view, which jest-expo puts on the ref of the view. */
  const renderView = (view: ExportedView): string => {
    const owner = { name: view.name, file: view.file };
    const names = new MemberNames();
    const declaredFunctions = new Set<string>();
    const members: string[] = [];
    for (const property of view.properties) {
      const field = renderField(property, owner, names, { includeStatic: false, typed: false });
      if (field) {
        // An object literal has no type annotations.
        members.push(`${field.declared}: ${field.value},`);
      }
    }
    for (const fn of view.functions) {
      const method = renderMethod(fn, owner, names, declaredFunctions, false);
      if (method) {
        members.push(`${method},`);
      }
    }
    return body(`${memberName(view.jsName)}: {`, members, '},');
  };

  const declarations = [
    ...[...mockClasses.values()].map(renderClass),
    ...modules.map(renderModule),
  ];
  if (views.length > 0) {
    declarations.push(body(`export const ${VIEWS_EXPORT} = {`, views.map(renderView), '};'));
  }
  const counts: MockCounts = {
    modules: modules.length,
    sharedObjects: sharedObjects.length,
    classes: classes.length,
    views: views.length,
  };
  if (declarations.length === 0) {
    return { source: null, warnings, counts, importsTypes: false };
  }
  // Packages first, then the relative types file.
  const importBlock = [...imports.keys()]
    .sort((a, b) => Number(a.startsWith('.')) - Number(b.startsWith('.')) || a.localeCompare(b))
    .map((from) => `import type { ${[...imports.get(from)!].sort().join(', ')} } from '${from}';\n`)
    .join('');
  const sections = importBlock ? [HEADER, importBlock] : [HEADER];
  return {
    source: [...sections, ...declarations.map((declaration) => `${declaration}\n`)].join('\n'),
    warnings,
    counts,
    importsTypes: imports.has(typesModule),
  };
}

/** The mock of the superclass of a class, when the file declares one. */
function superclassMock(
  jsClass: ExportedJSClass,
  mockClasses: Map<string, MockClass>
): MockClass | undefined {
  return jsClass.superclass?.jsName ? mockClasses.get(jsClass.superclass.name) : undefined;
}

/**
 * The classes with each superclass before its subclasses, because a class must be declared before a
 * class extends it. Otherwise in the order of the scan.
 */
function sortBySuperclass(classes: ExportedJSClass[]): ExportedJSClass[] {
  const byName = new Map(classes.map((jsClass) => [jsClass.name, jsClass]));
  const sorted: ExportedJSClass[] = [];
  const added = new Set<string>();
  const add = (jsClass: ExportedJSClass, path: Set<string>) => {
    if (added.has(jsClass.name) || path.has(jsClass.name)) {
      return;
    }
    const superclass = jsClass.superclass && byName.get(jsClass.superclass.name);
    if (superclass) {
      add(superclass, new Set(path).add(jsClass.name));
    }
    added.add(jsClass.name);
    sorted.push(jsClass);
  };
  for (const jsClass of classes) {
    add(jsClass, new Set());
  }
  return sorted;
}

/** Lays out a body with two-space indentation, also for the lines of multi-line members. */
function body(open: string, members: string[], close: string): string {
  if (members.length === 0) {
    return `${open}${close}`;
  }
  const lines = members.flatMap((member) => member.split('\n').map((line) => `  ${line}`));
  return [open, ...lines, close].join('\n');
}

/** An object literal on one line. */
function objectLiteral(properties: string[]): string {
  return properties.length === 0 ? '{}' : `{ ${properties.join(', ')} }`;
}

/** The body of an arrow function that returns the value, with parentheses around an object literal. */
function arrowBody(value: string): string {
  return value.startsWith('{') ? `(${value})` : value;
}

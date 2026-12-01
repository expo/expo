import type { JsTransformOptions } from '@expo/metro/metro-transform-worker';
import path from 'node:path';
import type {
  DefinedNativePlugin,
  SourceLocation,
  NodeView,
  NativePipeline,
  NativeTransformResult,
  PipelinePhase,
  PreflightPlan,
  PreflightTransforms,
  Code,
  NodePathView,
  PluginContext,
  ScopedNodePath,
  TransformResult,
} from 'noxcturnal';

import type { CacheVaryDim } from '../../cache-vary/ambient';
import type { Dependency } from '../collect-dependencies';
import { mayContainReactNativeCodegen } from './codegen';
import { getHermesV0PreflightConfig } from './configs/hermes-v0';
import { getHermesV1PreflightConfig } from './configs/hermes-v1';
import type { ProfilePreflightFacts } from './configs/types';
import { getWebPreflightConfig } from './configs/web';
import { getWebViewPreflightConfig } from './configs/webview';
import { createCacheVaryMetadataPlugin } from './plugins/cache-vary';
import { createCjsDetectionPlugin } from './plugins/cjs-detection';
import { createClientServerReferenceProxyPlugin } from './plugins/client-server-reference-proxy';
import { createDeepReactNativeImportWarningsPlugin } from './plugins/deep-react-native-import-warnings';
import { createDefinePlugin } from './plugins/define';
import { createDevelopmentPublicEnvPlugin } from './plugins/development-public-env';
import { createEnvironmentRestrictedImportsPlugin } from './plugins/environment-restricted-imports';
import { createEnvironmentRestrictedReactApisPlugin } from './plugins/environment-restricted-react-apis';
import { createExpoDomComponentPlugin } from './plugins/expo-dom-component';
import { createExpoInlineManifestPlugin } from './plugins/expo-inline-manifest';
import { createExpoRouterServerExportsPlugin } from './plugins/expo-router-server-exports';
import { createExpoUiPlugin } from './plugins/expo-ui';
import {
  createExpoWidgetsPlugin,
  createExpoWidgetPreparationPlugin,
  hasExpoWidgets,
} from './plugins/expo-widgets';
import { createFixHermesV1AsyncArrowRestPatternPlugin } from './plugins/fix-hermes-v1-async-arrow-rest-pattern';
import { createImportMetaPlugin } from './plugins/import-meta';
import { createInlineRequiresPhases } from './plugins/inline-requires';
import {
  createMetroDependencyPlugin,
  createMetroDependencyDiagnosticsPlugin,
} from './plugins/metro-dependency';
import type { MetroDependencyState } from './plugins/metro-dependency';
import { createMetroEsmGlobalsPlugin } from './plugins/metro-esm-globals';
import { createMetroLiveBindingsPlugin } from './plugins/metro-live-bindings';
import { createNativeEsmEligibilityPlugin } from './plugins/native-esm-eligibility';
import { createPlatformSelectPlugin } from './plugins/platform-select';
import { createProcessEnvPlugin } from './plugins/process-env';
import { createReactDisplayNamePlugin } from './plugins/react-display-name';
import { createReactNativeCodegenEligibilityPlugin } from './plugins/react-native-codegen';
import { createReactNativeWebPlugin } from './plugins/react-native-web';
import { createReactServerClientProxyPlugin } from './plugins/react-server-client-proxy';
import { createReactServerModuleActionsPlugin } from './plugins/react-server-module-actions';

export type Noxcturnal = typeof import('noxcturnal');

// Published Noxcturnal types predate the projectRoot diagnostic option.
type NoxcturnalTransformOptions = NonNullable<Parameters<Noxcturnal['transform']>[3]> & {
  projectRoot: string;
};

export interface MetroDependencyShared {
  state?: MetroDependencyState;
  sawImportSyntax?: boolean;
  importedBindings?: Map<string, string>;
}

/** Boundary facts the React Server plugins share for one file.
 *
 * The environment-restricted plugins must know whether the file became a client proxy. Keeping
 * that on per-file plugin data rather than in a closure lets every plugin be defined once and
 * interned, so its plan and routes compile once for the process. */
export interface ServerBoundaryShared {
  clientProxy: boolean;
}

export interface ExpoTransformPluginData {
  input: NoxcturnalTransformInput;
  sourceFacts: NoxcturnalSourceFacts;
  dependencyDiagnostics: Map<string, SourceLocation[]>;
  serverBoundary: ServerBoundaryShared;
  cacheVary: CacheVaryDim[];
}

export function sortedUniqueCaptureNames(captures: readonly NodeView[]): string[] {
  return [...new Set(captures.map((capture) => String(capture.name)))].sort();
}

export const CONFLICTING_DIRECTIVES_ERROR =
  'Could not compile the file: it has both a "use client" and a "use server" directive. Keep one directive, and move the other code to its own file.';

/**
 * Whether the local of `export { local }` or `export default local` in a "use server" file may be a
 * React Server Function. Module namespace objects, types, and ambient declarations never are.
 */
export function isServerFunctionLocal(path: ScopedNodePath, name: string): boolean {
  const binding = path.scope.getBinding(name);
  if (!binding || binding.global) return true;
  return (
    binding.spaces.includes('value') &&
    !binding.ambient &&
    binding.importKind !== 'type' &&
    binding.path?.node.type !== 'ImportNamespaceSpecifier'
  );
}

/** The program bindings that an exported declaration declares, such as `a` and `c` in `const { a, b: [c] } = obj`. */
export function getDeclaredNames(path: NodePathView, declaration: NodePathView): string[] {
  return path.context
    .query({ bindings: [{ declarationId: declaration.id }] })
    .bindings.map(({ name }) => name);
}

/** Join code with a separator, keeping structured fragments. */
export function joinCode(path: NodePathView, items: readonly Code[], separator = ', '): Code {
  const strings = Object.assign(
    items.length ? ['', ...items.slice(1).map(() => separator), ''] : [''],
    { raw: [] as string[] }
  );
  strings.raw = [...strings];
  return path.context.code.template(strings as unknown as TemplateStringsArray, ...items);
}

export interface MetroPseudoGlobals {
  global: string;
  module: string;
  exports: string;
}

export interface MetroTransformPluginData extends ExpoTransformPluginData {
  input: NoxcturnalMetroTransformInput;
  shared: MetroDependencyShared;
  collectOnly: boolean;
  normalizePseudoGlobals: boolean;
  pseudoGlobals: MetroPseudoGlobals;
}

export function expoPluginInput(context: { pluginData: unknown }): NoxcturnalTransformInput {
  return (context.pluginData as ExpoTransformPluginData).input;
}

export function serverBoundary(context: { pluginData: unknown }): ServerBoundaryShared {
  return (context.pluginData as ExpoTransformPluginData).serverBoundary;
}

export function expoPluginData(context: { pluginData: unknown }): ExpoTransformPluginData {
  return context.pluginData as ExpoTransformPluginData;
}

function createExpoTransformPluginData(
  input: NoxcturnalTransformInput,
  sourceFacts = input.sourceFacts ?? createNoxcturnalSourceFacts(input.source)
): ExpoTransformPluginData {
  return {
    input,
    sourceFacts,
    dependencyDiagnostics: new Map(),
    cacheVary: [],
    serverBoundary: {
      clientProxy: false,
    },
  };
}

export function metroPluginData(context: { pluginData: unknown }): MetroTransformPluginData {
  return context.pluginData as MetroTransformPluginData;
}

function createMetroTransformPluginData(
  input: NoxcturnalMetroTransformInput,
  sourceFacts = input.sourceFacts ?? createNoxcturnalSourceFacts(input.source),
  collectOnly = false
): MetroTransformPluginData {
  const hermesBytecode =
    getBaseProfile(input) === 'hermes-v1' && input.options.customTransformOptions?.bytecode === '1';
  return {
    ...createExpoTransformPluginData(input, sourceFacts),
    input,
    shared: {},
    collectOnly,
    normalizePseudoGlobals:
      input.options.minify &&
      !hermesBytecode &&
      input.config.unstable_disableNormalizePseudoGlobals !== true &&
      input.config.unstable_disableModuleWrapping !== true &&
      input.source.length <= (input.config.optimizationSizeLimit ?? Number.POSITIVE_INFINITY) &&
      !sourceFacts.hasPseudoGlobals,
    pseudoGlobals: {
      global: 'g',
      module: 'm',
      exports: 'e',
    },
  };
}

function needsServerExportsPhase(
  input: NoxcturnalTransformInput,
  sourceFacts: NoxcturnalSourceFacts
): boolean {
  // `"use client"` is metadata only in an ordinary client graph. React Server
  // graphs remain unconditional below, where the directive creates a proxy.
  // Client-side `"use server"`/`"use dom"` references still require this phase.
  const hasActionableClientDirective = sourceFacts.hasActionableClientDirective;
  const isLoaderBundle = String(input.options.customTransformOptions?.isLoaderBundle) === 'true';
  const hasRouterServerExport =
    isInExpoRouterAppDirectory(input) &&
    sourceFacts.hasExport &&
    (isLoaderBundle || sourceFacts.hasRouterServerExport);
  // React Server transforms also enforce restricted-import and restricted-API
  // boundaries for ordinary modules, even when no directive is present.
  return (
    input.options.customTransformOptions?.environment === 'react-server' ||
    hasActionableClientDirective ||
    hasRouterServerExport
  );
}

export interface MetroLiveModule {
  source: string;
  requiredLocal: string;
  requireCall: string;
  defaultLocal?: string;
  namespaceLocal?: string;
  afterImport: (
    | { kind: 'statement'; code: string }
    | { kind: 'default-interop'; code: string }
    | { kind: 'namespace-interop'; code: string }
  )[];
  exportAll: boolean;
  referenced: boolean;
  defaultReferenced: boolean;
  namespaceReferenced: boolean;
  sideEffect: boolean;
}

export interface MetroLiveBindingsState {
  sawEsm: boolean;
  modules: Map<string, MetroLiveModule>;
  moduleOrder: MetroLiveModule[];
  importedBindings: Map<string, string>;
  legacyImports: string[];
  legacyDefaultExports: string[];
  legacyExportAll: boolean;
  exportStatements: string[];
  deferredExports: (
    | { kind: 'specifier'; local: string; exported: string }
    | { kind: 'declaration'; name: string; assign: boolean }
  )[];
}

export type NoxcturnalTransformAttempt =
  | { status: 'complete'; result: NativeTransformResult }
  | { status: 'fallback'; reason: string };

export type NoxcturnalMetroTransformAttempt =
  | {
      status: 'complete';
      result: NativeTransformResult;
      dependencies: readonly Dependency[];
      dependencyMapName: string;
    }
  | { status: 'fallback'; reason: string };

export interface NoxcturnalTransformInput {
  filename: string;
  source: string;
  projectRoot: string;
  options: JsTransformOptions;
  /** Exact semver exposed to Babel as its caller's `babelRuntimeVersion`. */
  enableBabelRuntime?: boolean | string;
  /** Optional precomputed source classification. */
  sourceFacts?: NoxcturnalSourceFacts;
}

export interface NoxcturnalBabelConfig {
  /** False when Metro is invoking a custom Babel transformer. */
  isDefaultExpoTransformer: boolean;
  /**
   * True when Babel's resolved project configuration differs from Expo's default
   * preset recipe. Config filenames and source text are deliberately irrelevant.
   */
  hasNonDefaultBabelConfig?: boolean;
}

export interface NoxcturnalSourceFacts {
  directive?: 'client' | 'server' | 'dom';
  hasActionableClientDirective: boolean;
  hasFlowPragma: boolean;
  hasExport: boolean;
  hasRouterServerExport: boolean;
  hasPseudoGlobals: boolean;
  hasDefineCandidate: boolean;
  hasPublicEnv: boolean;
  hasProcess: boolean;
  hasPlatform: boolean;
  hasSelect: boolean;
  hasClass: boolean;
  hasAsync: boolean;
  hasLetOrConst: boolean;
  hasStaticBlock: boolean;
  hasAsyncGenerator: boolean;
  hasPrivateSyntax: boolean;
  hasFor: boolean;
  hasOf: boolean;
  hasSpread: boolean;
  hasSlash: boolean;
  hasJsxCandidate: boolean;
}

const SOURCE_SIGNAL =
  /["']use (?:server|dom)["']|@flow\b|\bexport\b|\b(?:loader|generateMetadata)\b|\b(?:global|module|exports)\b|\b(?:process|Platform|__DEV__)\b|\btypeof\s+window\b|EXPO_PUBLIC_|select|\bclass\b|\basync(?:\s+function)?\s*\*|\basync\b|\bstatic\s*\{|#[A-Za-z_$][\w$]*/g;

export function createNoxcturnalSourceFacts(source: string): NoxcturnalSourceFacts {
  const facts: NoxcturnalSourceFacts = {
    directive: source.match(/^[\t ]*["']use (client|server|dom)["']/m)?.[1] as
      | NoxcturnalSourceFacts['directive']
      | undefined,
    hasActionableClientDirective: false,
    hasFlowPragma: false,
    hasExport: false,
    hasRouterServerExport: false,
    hasPseudoGlobals: false,
    hasDefineCandidate: false,
    hasPublicEnv: false,
    hasProcess: false,
    hasPlatform: false,
    hasSelect: false,
    hasClass: false,
    hasAsync: false,
    hasLetOrConst: /\b(?:let|const)\b/.test(source),
    hasStaticBlock: false,
    hasAsyncGenerator: false,
    hasPrivateSyntax: false,
    hasFor: source.includes('for'),
    hasOf: source.includes('of'),
    hasSpread: source.includes('...'),
    hasSlash: source.includes('/'),
    hasJsxCandidate: source.includes('<'),
  };
  for (const match of source.matchAll(SOURCE_SIGNAL)) {
    const signal = match[0];
    if (signal.includes('use server') || signal.includes('use dom'))
      facts.hasActionableClientDirective = true;
    else if (signal === '@flow') facts.hasFlowPragma = true;
    else if (signal === 'export') facts.hasExport = true;
    else if (signal === 'loader' || signal === 'generateMetadata')
      facts.hasRouterServerExport = true;
    else if (signal === 'global' || signal === 'module' || signal === 'exports')
      facts.hasPseudoGlobals = true;
    else if (signal === 'process') {
      facts.hasProcess = true;
      facts.hasDefineCandidate = true;
    } else if (signal === 'Platform') {
      facts.hasPlatform = true;
      facts.hasDefineCandidate = true;
    } else if (signal === '__DEV__' || signal.startsWith('typeof')) facts.hasDefineCandidate = true;
    else if (signal === 'EXPO_PUBLIC_') facts.hasPublicEnv = true;
    else if (signal === 'select') facts.hasSelect = true;
    else if (signal === 'class') facts.hasClass = true;
    else if (signal.startsWith('async')) {
      facts.hasAsync = true;
      if (signal.includes('*')) facts.hasAsyncGenerator = true;
    } else if (signal.startsWith('static')) facts.hasStaticBlock = true;
    else if (signal.startsWith('#')) facts.hasPrivateSyntax = true;
  }
  return facts;
}

export interface NoxcturnalMetroTransformInput extends NoxcturnalTransformInput {
  config: {
    allowOptionalDependencies: boolean | { exclude: string[] };
    asyncRequireModulePath: string;
    globalPrefix: string;
    dynamicDepsInPackages?: 'reject' | 'throwAtRuntime';
    unstable_compactOutput: boolean;
    unstable_dependencyMapReservedName?: string | null;
    unstable_disableNormalizePseudoGlobals?: boolean;
    optimizationSizeLimit?: number;
    minifierConfig?: { output?: { comments?: boolean } };
    unstable_disableModuleWrapping?: boolean;
    unstable_allowRequireContext?: boolean;
  };
}

/** The native compiler always lowers ESM; this selector only chooses Babel transforms. */
export function getNoxcturnalTransformOptions(options: JsTransformOptions): JsTransformOptions {
  return options.experimentalImportSupport === true
    ? options
    : { ...options, experimentalImportSupport: true };
}

let noxcturnal: Noxcturnal | undefined;

function loadNoxcturnal(): Noxcturnal {
  // Keep native initialization off the legacy and early-fallback paths.
  if (!noxcturnal) {
    const loaded = require('noxcturnal') as Noxcturnal;
    noxcturnal = loaded;
  }
  return noxcturnal;
}

function literal(value: unknown): string {
  if (value === undefined) return 'undefined';
  const result = JSON.stringify(value);
  return result === undefined ? 'undefined' : result;
}

export function mappedLiteral(context: PluginContext, value: unknown) {
  if (value === undefined) return context.code.parseExpression('undefined');
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    return {
      ...context.code.literal(value),
      mapping: 'anchor-boundaries' as const,
    };
  }
  return context.code.parseExpression(literal(value));
}

export function isNodeModule(filename: string): boolean {
  return filename.includes('node_modules');
}

type BaseProfile = 'hermes-v0' | 'hermes-v1' | 'web' | 'webview';

function getBaseProfile(input: NoxcturnalTransformInput): BaseProfile {
  const environment = input.options.customTransformOptions?.environment;
  if (input.options.customTransformOptions?.dom != null) return 'webview';
  if (
    input.options.platform === 'web' ||
    environment === 'node' ||
    environment === 'react-server'
  ) {
    return 'web';
  }
  if (
    input.options.unstable_transformProfile === 'hermes-stable' ||
    input.options.unstable_transformProfile === 'hermes-canary'
  ) {
    return 'hermes-v1';
  }
  return 'hermes-v0';
}

export function usesPublicEnvPlugin(input: NoxcturnalTransformInput): boolean {
  const environment = input.options.customTransformOptions?.environment;
  return !isNodeModule(input.filename) && environment !== 'node' && environment !== 'react-server';
}

export function resolveInputFilename(
  input: Pick<NoxcturnalTransformInput, 'projectRoot' | 'filename'>
): string {
  return path.resolve(input.projectRoot, input.filename);
}

export function isPathInsideRoot(
  root: string,
  candidate: string,
  pathImplementation: Pick<typeof path, 'relative' | 'isAbsolute' | 'sep'> = path
): boolean {
  const relative = pathImplementation.relative(root, candidate);
  return (
    relative !== '' &&
    relative !== '..' &&
    !relative.startsWith(`..${pathImplementation.sep}`) &&
    !pathImplementation.isAbsolute(relative)
  );
}

function isInExpoRouterAppDirectory(input: NoxcturnalTransformInput): boolean {
  const routerRootOption = input.options.customTransformOptions?.routerRoot;
  const routerRoot = typeof routerRootOption === 'string' ? decodeURI(routerRootOption) : 'app';
  const absoluteRouterRoot = path.isAbsolute(routerRoot)
    ? routerRoot
    : path.join(input.projectRoot, routerRoot);
  return isPathInsideRoot(absoluteRouterRoot, resolveInputFilename(input));
}

function isSupportedJavaScriptSource(filename: string): boolean {
  return (
    /\.(?:[cm]?[jt]s|jsx|tsx)$/.test(filename) ||
    filename.startsWith('\0polyfill:') ||
    /(?:^|[/\\])[^/\\?]+\?ctx=[^/\\]+$/.test(filename)
  );
}

function getEarlyFallbackReason(
  input: NoxcturnalTransformInput & NoxcturnalBabelConfig,
  allowProductionAppSource = false,
  sourceFacts = input.sourceFacts ?? createNoxcturnalSourceFacts(input.source)
): string | null {
  const { filename, options, source } = input;
  const isDependency = isNodeModule(filename);
  if (!isDependency && !allowProductionAppSource) {
    return 'not-node-modules';
  }
  if (!isDependency) {
    const reactCompiler = options.customTransformOptions?.reactCompiler as
      | 'true'
      | true
      | undefined;
    if (reactCompiler === true || reactCompiler === 'true') {
      if (sourceFacts.hasFlowPragma) {
        return 'react-compiler-flow-source';
      }
    }
  }
  if (!input.isDefaultExpoTransformer) return 'custom-babel-transformer';
  if (input.hasNonDefaultBabelConfig) return 'non-default-babel-config';
  if (options.type === 'asset') return 'asset';
  if (!isSupportedJavaScriptSource(filename)) return 'unsupported-source-extension';
  if (source.includes('worklet') && WORKLET_DIRECTIVE.test(source)) return 'worklets';
  if (mayAutoWorkletize(source)) {
    return 'worklets-candidate';
  }
  return null;
}

/** A function the worklets plugin workletizes because it says so itself. */
const WORKLET_DIRECTIVE = /^[\t ]*["']worklet["']/m;

/**
 * Calls whose function arguments the worklets plugin workletizes without a
 * directive, taken from the plugin's own `reanimatedFunctionHooks` and
 * `reanimatedObjectHooks`. Matching the call rather than the bare name keeps a
 * barrel file that merely re-exports `withTiming` out of the gate.
 */
const REANIMATED_AUTOWORKLETIZED =
  /\b(?:useFrameCallback|useAnimatedStyle|useAnimatedProps|createAnimatedPropAdapter|useDerivedValue|useAnimatedScrollHandler|useAnimatedReaction|withTiming|withSpring|withDecay|withRepeat|runOnUI|executeOnUIRuntimeSync|scheduleOnUI|runOnUISync|runOnUIAsync|runOnRuntime|runOnRuntimeSync|runOnRuntimeAsync|scheduleOnRuntime|runOnRuntimeSyncWithId|scheduleOnRuntimeWithId)\s*[(<]/;

/** The plugin's `gestureHandlerObjectHooks`, which workletize a config object. */
const GESTURE_HANDLER_OBJECT_HOOK =
  /\b(?:useTapGesture|usePanGesture|usePinchGesture|useRotationGesture|useFlingGesture|useLongPressGesture|useNativeGesture|useManualGesture|useHoverGesture)\s*[(<]/;

/**
 * The plugin's `gestureHandlerBuilderMethods`, which are ordinary callback names
 * and say nothing on their own. The plugin only acts on one whose receiver is a
 * `Gesture.<Kind>()` chain, so both have to be present — otherwise every
 * `onStart(` in the graph matches, including the gesture library's own source.
 */
const GESTURE_HANDLER_BUILDER_CALL =
  /\.(?:onBegin|onStart|onEnd|onFinalize|onUpdate|onChange|onTouchesDown|onTouchesMove|onTouchesUp|onTouchesCancelled)\s*\(/;
const GESTURE_HANDLER_OBJECT_CALL =
  /\bGesture\s*\.\s*(?:Tap|Pan|Pinch|Rotation|Fling|LongPress|ForceTouch|Native|Manual|Race|Simultaneous|Exclusive|Hover)\s*\(/;

/**
 * Whether the worklets Babel plugin could rewrite this file with no `'worklet'`
 * directive to point at.
 *
 * This used to be a substring match on `react-native-reanimated` or
 * `react-native-worklets`, which was wrong in both directions. Measured against
 * the plugin itself over a 5.5k-module graph — running it on every file and
 * comparing with a plain reprint — the package-name match missed 3 of the 246
 * files the plugin changes and gated 48 (185 KB) it does not. The three it
 * missed reach gesture APIs without naming either package, so they were
 * transformed natively and their callbacks silently never workletized.
 *
 * Deriving the test from the plugin's own trigger sets, and matching call sites
 * rather than names, catches all 246 and gates 15 (55 KB).
 */
function mayAutoWorkletize(source: string): boolean {
  return (
    ((source.includes('use') ||
      source.includes('runOn') ||
      source.includes('scheduleOn') ||
      source.includes('with')) &&
      REANIMATED_AUTOWORKLETIZED.test(source)) ||
    (source.includes('Gesture') &&
      (GESTURE_HANDLER_OBJECT_HOOK.test(source) ||
        (source.includes('.on') &&
          GESTURE_HANDLER_OBJECT_CALL.test(source) &&
          GESTURE_HANDLER_BUILDER_CALL.test(source))))
  );
}

function helperPolicy(input: NoxcturnalTransformInput): PreflightPlan['helpers'] {
  const babelRuntimeVersion =
    typeof input.enableBabelRuntime === 'string' ? input.enableBabelRuntime : undefined;
  return input.enableBabelRuntime === false
    ? { mode: 'inline' }
    : {
        mode: 'runtime',
        moduleName: '@babel/runtime',
        version: babelRuntimeVersion,
      };
}

function getProfilePreflightConfig(
  input: NoxcturnalTransformInput,
  facts: ProfilePreflightFacts
): PreflightTransforms {
  switch (getBaseProfile(input)) {
    case 'webview':
      return getWebViewPreflightConfig(facts);
    case 'web':
      return getWebPreflightConfig(facts);
    case 'hermes-v1':
      return getHermesV1PreflightConfig(facts);
    case 'hermes-v0':
      return getHermesV0PreflightConfig(facts);
  }
}

function createProfilePreflight(
  input: NoxcturnalTransformInput,
  sourceFacts: NoxcturnalSourceFacts
): PreflightPlan | null {
  const { options } = input;
  // These are generated, already-lowered development bundles. Their diagnostic
  // strings and comments contain JSX-looking `<Component>` text, while the
  // DevTools bundle also contains URL fragments and colours that resemble
  // private names (`#sourceloc`, `#ee78e6`). The cheap source facts therefore
  // select a language preflight that parses the entire 600–700 KiB file only to
  // return it unchanged. Keep the native Metro phase (dependency collection and
  // module wrapping), but do not run this redundant language phase.
  if (
    /(?:^|[/\\])react-devtools-core[/\\]dist[/\\]backend\.js$/.test(input.filename) ||
    /(?:^|[/\\])react-native[/\\]Libraries[/\\]Renderer[/\\]implementations[/\\]ReactFabric-dev\.js$/.test(
      input.filename
    )
  ) {
    return null;
  }
  const enableReactRefresh =
    options.dev &&
    !isNodeModule(input.filename) &&
    options.customTransformOptions?.environment == null;
  const isTypeScript = /\.(?:[cm]?ts|tsx)$/.test(input.filename);
  const hasExplicitJsxExtension = /\.(?:jsx|tsx)$/.test(input.filename);
  const allowsJsx = /\.(?:[cm]?js|jsx|tsx)$/.test(input.filename);
  // Every JSX form contains `<`. This is only a lossless prerequisite for
  // avoiding a native call; the native preflight decides from the parsed AST
  // whether JSX is actually present.
  const mayContainJsx = !hasExplicitJsxExtension && allowsJsx && sourceFacts.hasJsxCandidate;
  const hasStaticBlock = sourceFacts.hasStaticBlock;
  const hasAsyncGenerator = sourceFacts.hasAsyncGenerator;
  const hasBlockScopedDeclaration = sourceFacts.hasLetOrConst;
  const hasClassSyntax = sourceFacts.hasClass;
  const hasForOfCandidate = sourceFacts.hasFor && sourceFacts.hasOf;
  const hasSpreadCandidate = sourceFacts.hasSpread;
  const hasAsyncCandidate = sourceFacts.hasAsync;
  const hasRegexpLiteralCandidate = sourceFacts.hasSlash;
  const hasDecoratorCandidate = /@\w/.test(input.source);
  const profileTransforms = getProfilePreflightConfig(input, {
    hasAsync: hasAsyncCandidate,
    hasAsyncGenerator,
    hasBlockScopedDeclaration,
    hasClass: hasClassSyntax,
    hasForOf: hasForOfCandidate,
    hasPrivateSyntax: sourceFacts.hasPrivateSyntax,
    hasRegexpLiteral: hasRegexpLiteralCandidate,
    hasSpread: hasSpreadCandidate,
    hasStaticBlock,
  });
  const hasProfileWork = Object.values(profileTransforms).some(Boolean);
  const hasOtherLanguageWork =
    isTypeScript || enableReactRefresh || hasProfileWork || hasDecoratorCandidate;
  // Avoid a parse/codegen boundary for the overwhelmingly common file that has
  // none of this recipe's language work. Flow without JSX is already rendered by
  // its focused native erasure and does not need a second print.
  if (
    !isTypeScript &&
    !hasExplicitJsxExtension &&
    !mayContainJsx &&
    !hasProfileWork &&
    !hasDecoratorCandidate &&
    !enableReactRefresh
  ) {
    return null;
  }
  return {
    transforms: {
      ...profileTransforms,
      legacyDecorators: hasDecoratorCandidate,
    },
    // Expo owns this recipe. These choices mirror its Hermes-v1 and React configs
    // without exposing either config name through Noxcturnal's capability API.
    typescript: isTypeScript ? 'strip' : undefined,
    reactRefresh: enableReactRefresh ? {} : undefined,
    // babel-preset-expo deliberately uses the ordinary automatic runtime in
    // both modes; development only changes purity/Refresh policy outside this
    // native language phase.
    jsx: hasExplicitJsxExtension
      ? 'automatic'
      : mayContainJsx
        ? hasOtherLanguageWork
          ? 'automatic'
          : 'automatic-if-present'
        : undefined,
    jsxImportSource: hasExplicitJsxExtension || mayContainJsx ? 'react' : undefined,
    helpers: helperPolicy(input),
    injectedDependencies: 'require',
    // Metro's dependency pass still needs ordinary string literals. Compacting at
    // this boundary can turn them into template literals, so output compaction
    // remains a later consumer concern.
    compact: false,
    comments: true,
  };
}

function createReactCompilerPreflight(input: NoxcturnalTransformInput): PreflightPlan | null {
  const reactCompiler = input.options.customTransformOptions?.reactCompiler as
    | 'true'
    | true
    | undefined;
  const environment = input.options.customTransformOptions?.environment;
  if (
    (reactCompiler !== true && reactCompiler !== 'true') ||
    isNodeModule(input.filename) ||
    environment === 'node' ||
    environment === 'react-server'
  ) {
    return null;
  }
  return {
    injectedDependencies: 'require',
    reactCompiler: {
      compilationMode: 'infer',
      panicThreshold: 'none',
      target: '19',
      enableResetCacheOnSourceFileChanges: input.options.dev,
      // Noxcturnal adds the compiler's `use no memo` and `use no forget`
      // defaults, matching Babel preset Expo's merged directive list.
      customOptOutDirectives: ['widget'],
    },
    jsx: 'preserve',
    comments: true,
    compact: false,
  };
}

function parserMode(
  input: NoxcturnalTransformInput,
  sourceFacts = input.sourceFacts ?? createNoxcturnalSourceFacts(input.source)
): 'auto' | 'jsx' | 'tsx' {
  // Flow must first reach Noxcturnal's native Flow erasure. For otherwise plain
  // JavaScript files, Babel accepts JSX regardless of whether the extension
  // spells `.jsx`. JSX parsing is therefore an extension policy, not a
  // source-text guess. TypeScript keeps Babel's `.ts`/`.tsx` distinction.
  if (sourceFacts.hasFlowPragma) return 'auto';
  if (mayContainReactNativeCodegen(input.source)) return 'tsx';
  return /\.(?:[cm]?js|jsx)$/.test(input.filename) ||
    input.filename.startsWith('\0polyfill:') ||
    /(?:^|[/\\])[^/\\?]+\?ctx=[^/\\]+$/.test(input.filename)
    ? 'jsx'
    : 'auto';
}

function fallbackReason(reason: string): string {
  return reason.endsWith(':react-native-codegen') ? 'react-native-codegen' : reason;
}

const stableSourcePlugins = new Map<string, DefinedNativePlugin<any>>();
const stableSourcePhases = new Map<string, PipelinePhase>();
let metroInlineRequiresPhases: readonly PipelinePhase[] | undefined;

function stableSourcePlugin(
  key: string,
  create: () => DefinedNativePlugin<any>
): DefinedNativePlugin<any> {
  const cached = stableSourcePlugins.get(key);
  if (cached) return cached;
  const plugin = create();
  stableSourcePlugins.set(key, plugin);
  return plugin;
}

function stableSourcePhase(
  nox: Noxcturnal,
  keys: readonly string[],
  plugins: readonly DefinedNativePlugin<any>[],
  name = 'expo-source'
): PipelinePhase {
  const key = [name, ...keys].join('\u001f');
  const cached = stableSourcePhases.get(key);
  if (cached) return cached;
  const phase = nox.definePipelinePhase({ name, plugins });
  if (stableSourcePhases.size < 128) stableSourcePhases.set(key, phase);
  return phase;
}

function getMetroInlineRequiresPhases(nox: Noxcturnal): readonly PipelinePhase[] {
  return (metroInlineRequiresPhases ??= createInlineRequiresPhases(nox));
}

const metroDependencyDiagnosticsPhases = new Map<string, PipelinePhase>();

function needsDeepImportWarnings(input: NoxcturnalTransformInput): boolean {
  return (
    input.options.dev &&
    !isNodeModule(input.filename) &&
    String(input.options.customTransformOptions?.disableDeepImportWarnings ?? 'false') !== 'true'
  );
}

function getMetroDependencyDiagnosticsPhase(
  nox: Noxcturnal,
  input: NoxcturnalTransformInput
): PipelinePhase | undefined {
  const warnings = needsDeepImportWarnings(input);
  // These signals only disable subscriptions. Escaped identifiers remain candidates,
  // and native AST/scope checks still decide which requests receive diagnostics.
  const escaped = input.source.includes('\\u');
  const kinds = {
    imports: escaped || input.source.includes('import') || input.source.includes('from'),
    requires:
      escaped || input.source.includes('require') || input.source.includes('__prefetchImport'),
    workers: escaped || (input.source.includes('Worker') && input.source.includes('URL')),
  };
  const dependencies = kinds.imports || kinds.requires || kinds.workers;
  if (!dependencies && !warnings) return;
  const key = `${warnings}:${kinds.imports}:${kinds.requires}:${kinds.workers}`;
  let phase = metroDependencyDiagnosticsPhases.get(key);
  if (!phase) {
    phase = nox.definePipelinePhase({
      name: `metro-source-dependency-diagnostics:${key}`,
      plugins: [
        ...(dependencies ? [createMetroDependencyDiagnosticsPlugin(nox, kinds)] : []),
        ...(warnings ? [createDeepReactNativeImportWarningsPlugin(nox)] : []),
      ],
    });
    metroDependencyDiagnosticsPhases.set(key, phase);
  }
  return phase;
}

function createPipeline(
  nox: Noxcturnal,
  input: NoxcturnalTransformInput,
  pluginData: ExpoTransformPluginData,
  standalone = true
): NativePipeline {
  const { options } = input;
  const { sourceFacts } = pluginData;
  const sourceDiagnostics = standalone ? getMetroDependencyDiagnosticsPhase(nox, input) : undefined;
  const baseProfile = getBaseProfile(input);
  const isHermesV1 = baseProfile === 'hermes-v1';
  const supportsModernSyntax = isHermesV1 || baseProfile === 'web';
  const plugins: DefinedNativePlugin<any>[] = [];
  const sourcePluginKeys: string[] = [];
  const addPlugin = (key: string, create: () => DefinedNativePlugin<any>) => {
    sourcePluginKeys.push(key);
    plugins.push(stableSourcePlugin(key, create));
  };
  // The complete Metro path folds the two read-only policy plugins into its
  // existing dependency batch. The isolated source-pipeline test adapter needs them here.
  if (standalone) {
    addPlugin(`eligibility:${supportsModernSyntax}:native-esm`, () =>
      createNativeEsmEligibilityPlugin(nox, supportsModernSyntax)
    );
    addPlugin('cjs-detection', () => createCjsDetectionPlugin(nox));
  }
  if (isHermesV1 && sourceFacts.hasAsync && sourceFacts.hasSpread) {
    addPlugin('fix-hermes-v1-async-arrow-rest-pattern', () =>
      createFixHermesV1AsyncArrowRestPatternPlugin(nox)
    );
  }
  if (baseProfile === 'hermes-v0' || baseProfile === 'webview') {
    addPlugin('display-name', () => createReactDisplayNamePlugin(nox));
  }
  if (sourceFacts.hasDefineCandidate) {
    addPlugin('define-globals', () => createDefinePlugin(nox));
  }
  if (sourceFacts.hasProcess) {
    addPlugin('process-env', () => createProcessEnvPlugin(nox));
  }
  if (sourceFacts.hasDefineCandidate || sourceFacts.hasProcess) {
    addPlugin('cache-vary-metadata', () => createCacheVaryMetadataPlugin(nox));
  }
  if (!options.dev && sourceFacts.hasPlatform && sourceFacts.hasSelect) {
    addPlugin(`platform-select:${options.platform ?? ''}`, () =>
      createPlatformSelectPlugin(nox, options.platform)
    );
  }
  if (input.source.includes('APP_MANIFEST')) {
    addPlugin('inline-manifest', () => createExpoInlineManifestPlugin(nox));
  }
  if (input.source.includes('@expo/ui') && /from\s*["']@expo\/ui["']/.test(input.source)) {
    addPlugin(`expo-ui:${options.platform ?? ''}`, () => createExpoUiPlugin(nox, options.platform));
  }
  const widgetsEnabled = hasExpoWidgets(input.projectRoot);
  if (widgetsEnabled) {
    addPlugin('expo-widgets', () => createExpoWidgetsPlugin(nox));
  }
  if (
    options.customTransformOptions?.environment !== 'react-server' &&
    input.source.includes('server-only') &&
    /["']server-only["']/.test(input.source)
  ) {
    addPlugin('restricted-imports:server-only', () =>
      createEnvironmentRestrictedImportsPlugin(nox, 'server-only')
    );
  }
  if (
    options.platform === 'web' &&
    input.source.includes('react-native') &&
    /["']react-native(?:-web)?["']/.test(input.source)
  ) {
    addPlugin('react-native-web', () => createReactNativeWebPlugin(nox));
  }
  if (
    options.dev &&
    usesPublicEnvPlugin(input) &&
    sourceFacts.hasProcess &&
    sourceFacts.hasPublicEnv
  ) {
    addPlugin('development-public-env', () => createDevelopmentPublicEnvPlugin(nox));
  }
  if (
    String(options.customTransformOptions?.transformImportMeta) !== 'false' &&
    input.source.includes('import.meta')
  ) {
    addPlugin('import-meta', () => createImportMetaPlugin(nox));
  }
  const native = createProfilePreflight(input, sourceFacts);
  const reactCompiler = createReactCompilerPreflight(input);
  const reactNativeCodegenEligibility =
    baseProfile !== 'web' && mayContainReactNativeCodegen(input.source)
      ? stableSourcePlugin('react-native-codegen-eligibility', () =>
          createReactNativeCodegenEligibilityPlugin(nox)
        )
      : null;
  // This phase handles directive-based server boundaries and a very small set
  // of Expo Router exports. Most dependencies contain neither. Omitting it
  // avoids an otherwise wasted JS dispatch and, when a native language phase
  // follows, an AST parse whose unchanged result cannot be reused.
  const includeServerExportsPhase = needsServerExportsPhase(input, sourceFacts);
  const isReactServer = options.customTransformOptions?.environment === 'react-server';
  // These plugins read the current file and their shared boundary facts from
  // plugin data, so each is defined once for the process and interned. Their plans
  // and routes therefore compile once rather than once per file.
  const reactServerPlugins = isReactServer
    ? [
        stableSourcePlugin('react-server-client-proxy', () =>
          createReactServerClientProxyPlugin(nox)
        ),
        stableSourcePlugin('react-server-module-actions', () =>
          createReactServerModuleActionsPlugin(nox)
        ),
        stableSourcePlugin('restricted-imports:client-only', () =>
          createEnvironmentRestrictedImportsPlugin(
            nox,
            'client-only',
            (context) => serverBoundary(context).clientProxy
          )
        ),
        stableSourcePlugin('restricted-react-apis', () =>
          createEnvironmentRestrictedReactApisPlugin(
            nox,
            (context) => serverBoundary(context).clientProxy
          )
        ),
      ]
    : [];
  const clientServerPlugins = isReactServer
    ? []
    : [
        stableSourcePlugin('client-server-reference-proxy', () =>
          createClientServerReferenceProxyPlugin(nox)
        ),
      ];
  // Apply defines before select discards ranges that may contain define edits.
  const selectIndex = sourcePluginKeys.findIndex((key) => key.startsWith('platform-select:'));
  const sourcePhases =
    selectIndex <= 0
      ? plugins.length === 0
        ? []
        : [stableSourcePhase(nox, sourcePluginKeys, plugins)]
      : [
          stableSourcePhase(
            nox,
            sourcePluginKeys.slice(0, selectIndex),
            plugins.slice(0, selectIndex),
            'expo-source-defines'
          ),
          stableSourcePhase(nox, sourcePluginKeys.slice(selectIndex), plugins.slice(selectIndex)),
        ];
  return nox.defineNativePipeline({
    phases: [
      ...(reactNativeCodegenEligibility == null
        ? []
        : [
            {
              name: 'react-native-codegen-eligibility',
              plugins: [reactNativeCodegenEligibility],
            },
          ]),
      ...(sourceDiagnostics ? [sourceDiagnostics] : []),
      ...(reactCompiler == null ? [] : [{ name: 'react-compiler', native: reactCompiler }]),
      ...(includeServerExportsPhase
        ? [
            {
              name: 'expo-router-server-exports',
              editEffect: 'bindings' as const,
              plugins: [
                ...reactServerPlugins,
                ...clientServerPlugins,
                ...(isReactServer
                  ? []
                  : [stableSourcePlugin('dom-component', () => createExpoDomComponentPlugin(nox))]),
                ...(isInExpoRouterAppDirectory(input)
                  ? [
                      stableSourcePlugin('router-server-exports', () =>
                        createExpoRouterServerExportsPlugin(nox)
                      ),
                    ]
                  : []),
              ],
            },
          ]
        : []),
      ...(native == null ? [] : [{ name: 'expo-language', native }]),
      ...(widgetsEnabled
        ? [
            stableSourcePhase(
              nox,
              ['widget-preparation'],
              [
                stableSourcePlugin('widget-preparation', () =>
                  createExpoWidgetPreparationPlugin(nox)
                ),
              ],
              'expo-widget-preparation'
            ),
          ]
        : []),
      // Type syntax must be erased before ordinary Expo visitors run. Besides
      // matching Babel's ordering, this lets the native language plan lower
      // the JavaScript emitted from TypeScript before Expo visitors observe it.
      ...sourcePhases,
      ...(standalone && options.inlineRequires ? getMetroInlineRequiresPhases(nox) : []),
    ],
  });
}

const metroModulePhases = new Map<string, PipelinePhase>();
const metroEsmSourcePhases = new Map<boolean, PipelinePhase>();

function getMetroEsmSourcePhase(
  nox: Noxcturnal,
  input: NoxcturnalMetroTransformInput
): PipelinePhase {
  const liveBindings = input.options.customTransformOptions?.liveBindings !== 'false';
  let phase = metroEsmSourcePhases.get(liveBindings);
  if (!phase) {
    phase = nox.definePipelinePhase({
      name: 'metro-esm-before-inline-requires',
      plugins: [createMetroLiveBindingsPlugin(nox, liveBindings, true)],
    });
    metroEsmSourcePhases.set(liveBindings, phase);
  }
  return phase;
}

let metroScriptPhase: PipelinePhase | undefined;
const metroBindingPreparationPhases = new Map<boolean, PipelinePhase>();

function getMetroBindingPreparationPhase(nox: Noxcturnal, collectOnly: boolean): PipelinePhase {
  let phase = metroBindingPreparationPhases.get(collectOnly);
  if (!phase) {
    phase = nox.definePipelinePhase({
      name: `metro-module-bindings:${collectOnly}`,
      editEffect: collectOnly ? 'none' : 'bindings',
      plugins: [
        stableSourcePlugin('cjs-detection', () => createCjsDetectionPlugin(nox)),
        ...(!collectOnly ? [createMetroEsmGlobalsPlugin(nox)] : []),
      ],
    });
    metroBindingPreparationPhases.set(collectOnly, phase);
  }
  return phase;
}

function getMetroModulePhase(nox: Noxcturnal, input: NoxcturnalMetroTransformInput): PipelinePhase {
  const baseProfile = getBaseProfile(input);
  const supportsModernSyntax = baseProfile === 'hermes-v1' || baseProfile === 'web';
  const liveBindings = input.options.customTransformOptions?.liveBindings !== 'false';
  const key = `${supportsModernSyntax}:${liveBindings}`;
  const cached = metroModulePhases.get(key);
  if (cached) return cached;
  const phase = nox.definePipelinePhase({
    name: 'module-and-dependencies',
    // These visitors are routed by parsed node kinds, so installing them
    // unconditionally is both cheap and correct for comment-prefixed,
    // shebang-prefixed, and otherwise non-regex-detectable modules.
    plugins: [
      stableSourcePlugin(`eligibility:${supportsModernSyntax}:native-esm`, () =>
        createNativeEsmEligibilityPlugin(nox, supportsModernSyntax)
      ),
      createMetroDependencyPlugin(nox),
      createMetroLiveBindingsPlugin(nox, liveBindings),
    ],
  });
  metroModulePhases.set(key, phase);
  return phase;
}

function getMetroScriptPhase(nox: Noxcturnal): PipelinePhase {
  if (metroScriptPhase) return metroScriptPhase;
  metroScriptPhase = nox.definePipelinePhase({
    name: 'script',
    plugins: [
      nox.defineNativePlugin({
        name: 'metro-native-script',
        contract: {
          metadata: { writes: ['dependencies', 'dependencyMapName'] },
        },
        visitors: [
          nox.defineVisitor('ImportDeclaration', {}, (path) => path.unsupported('script-import')),
          nox.defineVisitor('ExportAllDeclaration', {}, (path) =>
            path.unsupported('script-export')
          ),
          nox.defineVisitor('ExportDefaultDeclaration', {}, (path) =>
            path.unsupported('script-export')
          ),
          nox.defineVisitor('ExportNamedDeclaration', {}, (path) =>
            path.unsupported('script-export')
          ),
        ],
        post(context) {
          context.metadata.set('dependencies', []);
          context.metadata.set('dependencyMapName', '');
          context.editor.prepend('(function (global) {\n');
          context.editor.append(
            `${context.source.endsWith('\n') ? '' : '\n'}})(typeof globalThis !== 'undefined' ? globalThis : typeof global !== 'undefined' ? global : typeof window !== 'undefined' ? window : this);`
          );
        },
      }),
    ],
  });
  return metroScriptPhase;
}

function createFullMetroPipeline(
  nox: Noxcturnal,
  input: NoxcturnalMetroTransformInput,
  pluginData: MetroTransformPluginData
): NativePipeline {
  const inlineRequires = input.options.inlineRequires && !pluginData.collectOnly;
  const isModule = input.options.type === 'module';
  const sourcePhases = [...createPipeline(nox, input, pluginData, false).phases];
  if (isModule || needsDeepImportWarnings(input)) {
    const position = sourcePhases[0]?.name === 'react-native-codegen-eligibility' ? 1 : 0;
    const diagnostics = getMetroDependencyDiagnosticsPhase(nox, input);
    if (diagnostics) sourcePhases.splice(position, 0, diagnostics);
  }
  if (!input.options.dev) {
    sourcePhases.push({
      name: 'metro-optimization',
      native: {
        optimize: {
          constantFolding: true,
          deadCodeElimination: true,
          moduleContext: true,
        },
        comments: true,
      },
    });
  }
  if (isModule) {
    sourcePhases.push(getMetroBindingPreparationPhase(nox, pluginData.collectOnly));
  }
  if (inlineRequires) {
    if (isModule) sourcePhases.push(getMetroEsmSourcePhase(nox, input));
    sourcePhases.push(...getMetroInlineRequiresPhases(nox));
  }
  sourcePhases.push(
    input.options.type === 'script' ? getMetroScriptPhase(nox) : getMetroModulePhase(nox, input)
  );
  return createMetroOutputPipeline(nox, input, sourcePhases);
}

function createMetroOutputPipeline(
  nox: Noxcturnal,
  input: NoxcturnalMetroTransformInput,
  phases: NativePipeline['phases']
): NativePipeline {
  return nox.defineNativePipeline({
    phases: [
      ...phases,
      // `comments: false` strips. The default keeps them.
      ...(input.options.minify
        ? [{ name: 'metro-strip-comments', native: { comments: false } }]
        : []),
      ...(input.config.unstable_compactOutput
        ? [{ name: 'metro-compact-output', native: { compact: true } }]
        : []),
    ],
  });
}

/**
 * Transform a conservative Metro module or script entirely in Noxcturnal. Modules include
 * dependency collection and `__d` wrapping; scripts use Metro's dependency-free polyfill
 * wrapper. A fallback never exposes partially edited source.
 */
export function transformFileFullyWithNoxcturnalSync(
  input: NoxcturnalMetroTransformInput & NoxcturnalBabelConfig
): NoxcturnalMetroTransformAttempt {
  input = { ...input, options: getNoxcturnalTransformOptions(input.options) };
  const sourceFacts = input.sourceFacts ?? createNoxcturnalSourceFacts(input.source);
  const earlyReason = getEarlyFallbackReason(input, true, sourceFacts);
  if (earlyReason) return { status: 'fallback', reason: earlyReason };
  if (input.options.type !== 'module' && input.options.type !== 'script') {
    return { status: 'fallback', reason: 'unsupported-input-type' };
  }
  if (input.options.type === 'script' && input.source.startsWith('#!')) {
    return { status: 'fallback', reason: 'script-hashbang' };
  }
  const nox = loadNoxcturnal();
  const pluginData = createMetroTransformPluginData(
    input,
    sourceFacts,
    String(input.options.customTransformOptions?.optimize) === 'true'
  );
  const pipeline = createFullMetroPipeline(nox, input, pluginData);
  const transformOptions: NoxcturnalTransformOptions = {
    projectRoot: input.projectRoot,
    parser: parserMode(input, sourceFacts),
    sourceMapMode: 'boundary',
    functionMap: true,
    pluginData,
  };
  const result = nox.transform(input.source, input.filename, pipeline, transformOptions);
  if (result.status !== 'complete') {
    return { status: 'fallback', reason: fallbackReason(result.reason) };
  }
  return completeMetroTransform(nox, result);
}

export function transformAssetWithNoxcturnalSync(
  input: NoxcturnalMetroTransformInput
): Extract<NoxcturnalMetroTransformAttempt, { status: 'complete' }> {
  const nox = loadNoxcturnal();
  const pipeline = createMetroOutputPipeline(nox, input, [getMetroModulePhase(nox, input)]);
  const transformOptions: NoxcturnalTransformOptions = {
    projectRoot: input.projectRoot,
    parser: 'jsx',
    sourceMapMode: 'boundary',
    functionMap: false,
    pluginData: createMetroTransformPluginData(input),
  };
  const result = nox.transform(input.source, input.filename, pipeline, transformOptions);
  if (result.status !== 'complete') {
    throw new Error(
      `Noxcturnal could not transform asset ${input.filename} because its generated module is unsupported (${result.reason}). Disable unstable_noxcturnalTransformWorker and report this error to Expo.`
    );
  }

  // Generated JavaScript has no source locations in the original binary asset.
  result.map = { ...result.map, mappings: '', names: [] };
  const complete = completeMetroTransform(nox, result);
  return {
    ...complete,
    dependencies: complete.dependencies.map((dependency) => ({
      ...dependency,
      data: { ...dependency.data, locs: [] },
    })),
  };
}

function completeMetroTransform(
  nox: Noxcturnal,
  result: NativeTransformResult
): Extract<NoxcturnalMetroTransformAttempt, { status: 'complete' }> {
  const dependencies = result.metadata.dependencies;
  const dependencyMapName = result.metadata.dependencyMapName;
  if (!Array.isArray(dependencies) || typeof dependencyMapName !== 'string') {
    throw new nox.NativeTransformError(
      'A complete full-Metro transform returned invalid dependency metadata',
      [
        {
          code: 'native-transform-error',
          message: 'Missing or malformed dependencies or dependencyMapName',
          phase: 'metro-module',
        },
      ],
      ['metro-module'],
      { phase: 'metro-module', reason: 'invalid-metro-metadata' }
    );
  }
  return {
    status: 'complete',
    result,
    dependencies: dependencies as readonly Dependency[],
    dependencyMapName,
  };
}

export async function transformFileFullyWithNoxcturnal(
  input: NoxcturnalMetroTransformInput & NoxcturnalBabelConfig
): Promise<NoxcturnalMetroTransformAttempt> {
  return transformFileFullyWithNoxcturnalSync(input);
}

/**
 * Low-level source-pipeline adapter for focused plugin tests.
 * The production worker only uses the complete Metro pipeline above.
 */
export function transformNodeModuleWithNoxcturnalSync(
  input: NoxcturnalTransformInput & NoxcturnalBabelConfig
): NoxcturnalTransformAttempt {
  input = { ...input, options: getNoxcturnalTransformOptions(input.options) };
  const sourceFacts = input.sourceFacts ?? createNoxcturnalSourceFacts(input.source);
  const earlyReason = getEarlyFallbackReason(input, true, sourceFacts);
  if (earlyReason) return { status: 'fallback', reason: earlyReason };

  const nox = loadNoxcturnal();
  const pluginData = createExpoTransformPluginData(input, sourceFacts);
  const transformOptions: NoxcturnalTransformOptions = {
    projectRoot: input.projectRoot,
    parser: parserMode(input, sourceFacts),
    sourceMapMode: 'boundary',
    functionMap: true,
    pluginData,
  };
  const result: TransformResult = nox.transform(
    input.source,
    input.filename,
    createPipeline(nox, input, pluginData),
    transformOptions
  );
  return result.status === 'complete'
    ? { status: 'complete', result }
    : { status: 'fallback', reason: fallbackReason(result.reason) };
}

export async function transformNodeModuleWithNoxcturnal(
  input: NoxcturnalTransformInput & NoxcturnalBabelConfig
): Promise<NoxcturnalTransformAttempt> {
  return transformNodeModuleWithNoxcturnalSync(input);
}

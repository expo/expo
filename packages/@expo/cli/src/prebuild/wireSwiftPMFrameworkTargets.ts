import { IOSConfig } from '@expo/config-plugins';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

import { getSwiftPMPbxprojPath, parseSwiftPMPbxproj } from './swiftPMProject';

const INHERIT_SETTING = 'EXPO_SPM_INHERIT_APP_WIRING';
const MODULES_PROVIDER_FILE_NAME = 'ExpoModulesProvider.swift';
const GENERATED_XCCONFIG_PATH = 'ReactNativeSPM/ReactNativeSPM.xcconfig';

interface MirroredScriptPhase {
  name: string;
  position: 'beforeSources' | 'end';
}

/**
 * The phases from `expo/scripts/spm/script-phases.js`, placed as that file places them on the app
 * target. The resource phases write into the target's own resources, where expo-constants and
 * expo-updates look up their bundles next to their classes, so the framework needs its own copy.
 */
export const MIRRORED_SCRIPT_PHASES: MirroredScriptPhase[] = [
  { name: 'Build ExpoModulesJSI', position: 'beforeSources' },
  { name: 'Generate updates resources for expo-updates', position: 'beforeSources' },
  // Must run after "Bundle React Native code and images".
  { name: 'Generate Expo app.config', position: 'end' },
];

/**
 * The phases from `expo/scripts/spm/script-phases.js` that framework targets do not get.
 * ExpoLogBox looks up ExpoLogBox.bundle in `Bundle.main`, which is the host app, so a copy in
 * the framework is never found.
 */
export const UNMIRRORED_SCRIPT_PHASES: readonly string[] = [
  'Build ExpoLogBox Bundle',
  'Prepare ExpoLogBox Resources',
];

interface Ref {
  value: string;
  comment?: string;
}
interface NativeTarget {
  name: string;
  productType: string;
  buildConfigurationList: string;
  buildPhases: Ref[];
  packageProductDependencies?: Ref[];
}
interface BuildPhase {
  isa: string;
  name?: string;
  files?: Ref[];
  [key: string]: unknown;
}
interface BuildFile {
  isa: 'PBXBuildFile';
  fileRef?: string;
  fileRef_comment?: string;
  productRef?: string;
  productRef_comment?: string;
}
interface ProductDependency {
  package: string;
  productName: string;
}
interface BuildConfiguration {
  name: string;
  buildSettings: Record<string, unknown>;
  baseConfigurationReference?: string;
  baseConfigurationReference_comment?: string;
}

type Objects = Record<string, Record<string, unknown>>;

/**
 * Gives every framework target that sets `EXPO_SPM_INHERIT_APP_WIRING = YES` the Swift Package
 * Manager wiring that React Native's `setup-apple-spm.js` adds to the app target only: the package
 * products, the base xcconfig, the Expo modules provider, and the Expo script phases: `Build
 * ExpoModulesJSI` and the phases that generate the expo-constants and expo-updates resources.
 * Each run makes the copies match the app target again and leaves the project unchanged when
 * they already match.
 */
export function wireSwiftPMFrameworkTargets(projectRoot: string): void {
  const pbxprojPath = getSwiftPMPbxprojPath(projectRoot);
  if (!mentionsInheritAppWiring(pbxprojPath)) {
    return;
  }
  const project = parseSwiftPMPbxproj(projectRoot, pbxprojPath);
  const objects: Objects = project.hash.project.objects;
  const before = project.writeSync();

  const targets = entriesOf<NativeTarget>(objects, 'PBXNativeTarget');
  const inheritingTargets = targets.filter(
    ([, target]) =>
      unquote(target.productType) === 'com.apple.product-type.framework' &&
      configurationsOf(objects, target).some(
        (configuration) => unquote(configuration.buildSettings[INHERIT_SETTING]) === 'YES'
      )
  );
  if (!inheritingTargets.length) {
    return;
  }
  const app = findAppTarget(
    targets,
    readInjectedTargetName(IOSConfig.SwiftPackageManager.getSwiftPMMarkerPath(projectRoot))
  );

  for (const [targetId, target] of inheritingTargets) {
    const wiring: Wiring = {
      objects,
      app,
      target,
      sources: findPhase(objects, target, 'PBXSourcesBuildPhase') ?? throwNoSources(target),
      deriveId: (...parts) =>
        crypto
          .createHash('sha1')
          .update([targetId, ...parts].join('\0'))
          .digest('hex')
          .slice(0, 24)
          .toUpperCase(),
    };
    mirrorPackageProducts(wiring);
    mirrorBaseConfiguration(wiring);
    mirrorModulesProvider(wiring);
    for (const phase of MIRRORED_SCRIPT_PHASES) {
      mirrorScriptPhase(wiring, phase);
    }
  }

  const after = project.writeSync();
  if (after !== before) {
    fs.writeFileSync(project.filepath, after);
  }
}

interface Wiring {
  objects: Objects;
  app: NativeTarget;
  target: NativeTarget;
  sources: Ref & { phase: BuildPhase };
  /**
   * Every object this module creates gets an ID derived from the target and from what the object
   * points to, so a later run recognizes its own copies and can remove the stale ones. React
   * Native's IDs are never reused: `setup-apple-spm.js` strips them from every array in the file.
   */
  deriveId: (...parts: string[]) => string;
}

function mirrorPackageProducts({ objects, app, target, sources, deriveId }: Wiring): void {
  const productId = (product: ProductDependency) => deriveId('product', productKey(product));
  const isCopy = (id: string) => {
    const product = getObject<ProductDependency>(objects, 'XCSwiftPackageProductDependency', id);
    return !!product && id === productId(product);
  };
  const products = target.packageProductDependencies ?? [];
  const linkedElsewhere = new Set(
    products
      .filter((ref) => !isCopy(ref.value))
      .map((ref) =>
        getObject<ProductDependency>(objects, 'XCSwiftPackageProductDependency', ref.value)
      )
      .map((product) => product && productKey(product))
  );
  const wanted = new Map<string, { product: ProductDependency; comment: string }>();
  for (const ref of app.packageProductDependencies ?? []) {
    const product = getObject<ProductDependency>(
      objects,
      'XCSwiftPackageProductDependency',
      ref.value
    );
    if (product && !linkedElsewhere.has(productKey(product))) {
      wanted.set(productId(product), { product, comment: ref.comment ?? product.productName });
    }
  }

  let frameworks = findPhase(objects, target, 'PBXFrameworksBuildPhase');
  const createdFrameworksId = deriveId('PBXFrameworksBuildPhase');
  const kept = products.filter((ref) => !isCopy(ref.value) || wanted.has(ref.value));
  for (const { value: id } of products.filter((ref) => !kept.includes(ref))) {
    removeObject(objects, 'XCSwiftPackageProductDependency', id);
    removeObject(objects, 'PBXBuildFile', deriveId('productRef', id));
    if (frameworks) {
      frameworks.phase.files = frameworks.phase.files?.filter(
        (file) => file.value !== deriveId('productRef', id)
      );
    }
  }

  for (const [id, { product, comment }] of wanted) {
    setObject(objects, 'XCSwiftPackageProductDependency', id, { ...product }, comment);
    if (!kept.some((ref) => ref.value === id)) {
      kept.push({ value: id, comment });
    }
    if (!frameworks) {
      frameworks = {
        value: createdFrameworksId,
        comment: 'Frameworks',
        phase: {
          isa: 'PBXFrameworksBuildPhase',
          buildActionMask: 2147483647,
          files: [],
          runOnlyForDeploymentPostprocessing: 0,
        },
      };
      setObject(
        objects,
        'PBXFrameworksBuildPhase',
        frameworks.value,
        frameworks.phase,
        'Frameworks'
      );
      const sourcesIndex = target.buildPhases.findIndex((ref) => ref.value === sources.value);
      target.buildPhases.splice(sourcesIndex + 1, 0, {
        value: frameworks.value,
        comment: frameworks.comment,
      });
    }
    const buildFileId = deriveId('productRef', id);
    const buildFile: BuildFile = {
      isa: 'PBXBuildFile',
      productRef: id,
      productRef_comment: comment,
    };
    setObject(objects, 'PBXBuildFile', buildFileId, buildFile, `${comment} in Frameworks`);
    frameworks.phase.files ??= [];
    if (!frameworks.phase.files.some((file) => file.value === buildFileId)) {
      frameworks.phase.files.push({ value: buildFileId, comment: `${comment} in Frameworks` });
    }
  }

  if (kept.length) {
    target.packageProductDependencies = kept;
  } else {
    delete target.packageProductDependencies;
  }
  if (frameworks?.value === createdFrameworksId && !frameworks.phase.files?.length) {
    removeObject(objects, 'PBXFrameworksBuildPhase', createdFrameworksId);
    target.buildPhases = target.buildPhases.filter((ref) => ref.value !== createdFrameworksId);
  }
}

/**
 * Bases every configuration on the xcconfig that React Native generates, not on the app's base
 * configuration: React Native keeps an app xcconfig that already includes the generated one.
 */
function mirrorBaseConfiguration({ objects, app, target }: Wiring): void {
  const [xcconfigId] =
    entriesOf<{ path?: string; sourceTree?: string }>(objects, 'PBXFileReference').find(
      ([, file]) =>
        file.path &&
        unquote(file.path) === GENERATED_XCCONFIG_PATH &&
        unquote(file.sourceTree ?? '') === 'SOURCE_ROOT'
    ) ?? [];
  if (!xcconfigId) {
    throw new Error(
      `The framework target "${unquote(target.name)}" sets ${INHERIT_SETTING}, but the Xcode project has no reference to ${GENERATED_XCCONFIG_PATH}, the xcconfig that React Native's setup-apple-spm.js generates, so the framework target cannot be based on it. Run \`npx expo prebuild --clean --platform ios\` to set up the project again.`
    );
  }
  const xcconfigName = path.posix.basename(GENERATED_XCCONFIG_PATH);
  const appConfigurationNames = configurationsOf(objects, app).map((configuration) =>
    unquote(configuration.name)
  );
  for (const configuration of configurationsOf(objects, target)) {
    if (!appConfigurationNames.includes(unquote(configuration.name))) {
      throw new Error(
        `The framework target "${unquote(target.name)}" sets ${INHERIT_SETTING}, but the app target "${unquote(app.name)}" has no "${unquote(configuration.name)}" configuration, and ${xcconfigName} sets build settings only for the app target's configurations: ${appConfigurationNames.join(', ')}. Add a "${unquote(configuration.name)}" configuration to the app target, or rename the framework target's configuration to match one of the app target's.`
      );
    }
    const current = configuration.baseConfigurationReference;
    if (current && current !== xcconfigId) {
      throw new Error(
        `The framework target "${unquote(target.name)}" sets ${INHERIT_SETTING}, but its "${unquote(configuration.name)}" configuration already has its own base configuration (${unquote(configuration.baseConfigurationReference_comment ?? current)}), which prebuild does not replace with ${xcconfigName}. Remove the base configuration from that configuration so prebuild can set ${xcconfigName}, or remove ${INHERIT_SETTING} from the target and include ${GENERATED_XCCONFIG_PATH} from your own xcconfig.`
      );
    }
    configuration.baseConfigurationReference = xcconfigId;
    configuration.baseConfigurationReference_comment = xcconfigName;
  }
}

function mirrorModulesProvider({ objects, app, sources, deriveId }: Wiring): void {
  const buildFileOf = (ref: Ref) => getObject<BuildFile>(objects, 'PBXBuildFile', ref.value);
  const provider = findPhase(objects, app, 'PBXSourcesBuildPhase')
    ?.phase.files?.map(buildFileOf)
    .find((buildFile) => buildFile?.fileRef && isModulesProvider(objects, buildFile.fileRef));
  const wantedId = provider?.fileRef ? deriveId('fileRef', provider.fileRef) : null;

  const files = (sources.phase.files ?? []).filter((ref) => {
    const fileRef = buildFileOf(ref)?.fileRef;
    const isStaleCopy =
      !!fileRef && ref.value === deriveId('fileRef', fileRef) && ref.value !== wantedId;
    if (isStaleCopy) {
      removeObject(objects, 'PBXBuildFile', ref.value);
    }
    return !isStaleCopy;
  });
  sources.phase.files = files;

  if (!provider?.fileRef || !wantedId) {
    return;
  }
  const compiledElsewhere = files.some(
    (ref) => ref.value !== wantedId && buildFileOf(ref)?.fileRef === provider.fileRef
  );
  if (compiledElsewhere) {
    return;
  }
  const comment = provider.fileRef_comment ?? MODULES_PROVIDER_FILE_NAME;
  const buildFile: BuildFile = {
    isa: 'PBXBuildFile',
    fileRef: provider.fileRef,
    fileRef_comment: comment,
  };
  setObject(objects, 'PBXBuildFile', wantedId, buildFile, `${comment} in Sources`);
  if (!files.some((ref) => ref.value === wantedId)) {
    files.push({ value: wantedId, comment: `${comment} in Sources` });
  }
}

function mirrorScriptPhase(
  { objects, app, target, sources, deriveId }: Wiring,
  { name, position }: MirroredScriptPhase
): void {
  const id = deriveId('PBXShellScriptBuildPhase', name);
  target.buildPhases = target.buildPhases.filter((ref) => ref.value !== id);
  const appPhase = app.buildPhases
    .map((ref) => ({
      ref,
      phase: getObject<BuildPhase>(objects, 'PBXShellScriptBuildPhase', ref.value),
    }))
    .find(({ ref, phase }) => phase && unquote(phase.name ?? ref.comment) === name)?.phase;
  if (!appPhase) {
    removeObject(objects, 'PBXShellScriptBuildPhase', id);
    return;
  }
  setObject(objects, 'PBXShellScriptBuildPhase', id, structuredClone(appPhase), name);
  const index =
    position === 'beforeSources'
      ? target.buildPhases.findIndex((ref) => ref.value === sources.value)
      : target.buildPhases.length;
  target.buildPhases.splice(index, 0, { value: id, comment: name });
}

function findAppTarget(
  targets: [string, NativeTarget][],
  injectedName: string | null
): NativeTarget {
  const apps = targets
    .map(([, target]) => target)
    .filter((target) => unquote(target.productType) === 'com.apple.product-type.application');
  const app =
    apps.find((target) => injectedName != null && unquote(target.name) === injectedName) ??
    (apps.length === 1 ? apps[0] : undefined);
  if (!app) {
    throw new Error(
      `Could not find the app target that React Native set up for Swift Package Manager${injectedName ? ` (${injectedName})` : ''}, so the framework targets that set ${INHERIT_SETTING} cannot copy its wiring. Keep one application target in the Xcode project, or run \`npx expo prebuild --clean --platform ios\` to set up the project again.`
    );
  }
  return app;
}

/**
 * Returns whether the project text contains `EXPO_SPM_INHERIT_APP_WIRING`, a quick check that
 * skips parsing the project when no target can opt in.
 */
export function mentionsInheritAppWiring(pbxprojPath: string): boolean {
  return fs.readFileSync(pbxprojPath, 'utf8').includes(INHERIT_SETTING);
}

/** The marker names the app target that `setup-apple-spm.js` wired. */
function readInjectedTargetName(markerPath: string | null): string | null {
  if (!markerPath) {
    return null;
  }
  try {
    const { target } = JSON.parse(fs.readFileSync(markerPath, 'utf8'));
    return typeof target === 'string' ? target : null;
  } catch {
    return null;
  }
}

function throwNoSources(target: NativeTarget): never {
  throw new Error(
    `The framework target "${unquote(target.name)}" has no Sources build phase, so it cannot compile the Expo modules provider that ${INHERIT_SETTING} adds to it. Add a Sources build phase to the target, or remove ${INHERIT_SETTING} from its build settings.`
  );
}

function isModulesProvider(objects: Objects, fileRef: string): boolean {
  const file = getObject<{ path?: string }>(objects, 'PBXFileReference', fileRef);
  return !!file?.path && path.posix.basename(unquote(file.path)) === MODULES_PROVIDER_FILE_NAME;
}

function findPhase(
  objects: Objects,
  target: NativeTarget,
  isa: string
): (Ref & { phase: BuildPhase }) | undefined {
  for (const ref of target.buildPhases) {
    const phase = getObject<BuildPhase>(objects, isa, ref.value);
    if (phase) {
      return { ...ref, phase };
    }
  }
  return undefined;
}

function configurationsOf(objects: Objects, target: NativeTarget): BuildConfiguration[] {
  const list = getObject<{ buildConfigurations: Ref[] }>(
    objects,
    'XCConfigurationList',
    target.buildConfigurationList
  );
  return (list?.buildConfigurations ?? [])
    .map((ref) => getObject<BuildConfiguration>(objects, 'XCBuildConfiguration', ref.value))
    .filter((configuration): configuration is BuildConfiguration => !!configuration);
}

const productKey = (product: ProductDependency) => `${product.package}\0${product.productName}`;

const unquote = (value: unknown) => String(value).replace(/^"(.*)"$/, '$1');

// Sections pair each ID with an `<id>_comment` string, which is not an object.
function entriesOf<T>(objects: Objects, isa: string): [string, T][] {
  return Object.entries(objects[isa] ?? {}).filter(([id]) => !id.endsWith('_comment')) as [
    string,
    T,
  ][];
}

function getObject<T>(objects: Objects, isa: string, id: string): T | undefined {
  return objects[isa]?.[id] as T | undefined;
}

function setObject(
  objects: Objects,
  isa: string,
  id: string,
  value: object,
  comment: string
): void {
  objects[isa] ??= {};
  objects[isa][id] = value;
  objects[isa][`${id}_comment`] = comment;
}

function removeObject(objects: Objects, isa: string, id: string): void {
  delete objects[isa]?.[id];
  delete objects[isa]?.[`${id}_comment`];
}

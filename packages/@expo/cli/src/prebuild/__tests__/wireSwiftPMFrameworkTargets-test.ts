import { IOSConfig } from '@expo/config-plugins';
import fs from 'fs';
import { vol } from 'memfs';
import path from 'path';

import { wireSwiftPMFrameworkTargets } from '../wireSwiftPMFrameworkTargets';

const projectRoot = '/app';
const pbxprojPath = `${projectRoot}/ios/HelloWorld.xcodeproj/project.pbxproj`;
const markerPath = `${projectRoot}/ios/HelloWorld.xcodeproj/.spm-injected.json`;
const fixture = jest
  .requireActual<typeof import('fs')>('fs')
  .readFileSync(path.join(__dirname, 'fixtures/swiftpm-framework-targets.pbxproj'), 'utf8');

const appTarget = '13B07F861A680F5B00A75B9A';
const brownfieldTarget = '8F89F350E5A047998642F9BE';
const otherTarget = '2A3B4C5D6E7F8091A2B3C4D5';
const brownfieldMembersInFixture = [
  '00DD1BFF1BD5951E006B06BC',
  'ECB98CA00B6D45549880350B',
  'C67ED8C976C74818BCE3CA6C',
  '229A9235DE80458785484C33',
];
const xcframeworksPackage = '27BDE9D743CB351F53154525';
const autolinkingPackage = 'C2FECF1430FDAAE3BF355839';
const xcconfigFile = '074F3370C5D61C114F081477';
const modulesProviderFile = 'D9B1260B8C895208DCA7BD36';
const messagingFile = '648BE5C95D544CD6BB0FBAAE';

interface Ref {
  value: string;
  comment: string;
}
interface Target {
  buildConfigurationList: string;
  buildPhases: Ref[];
  packageProductDependencies?: Ref[];
}
interface Phase {
  isa: string;
  files?: Ref[];
  shellScript?: string;
}

type Objects = Record<string, Record<string, unknown>>;

const readProject = () => viewOf(IOSConfig.XcodeUtils.getPbxproj(projectRoot).hash.project.objects);

function viewOf(objects: Objects) {
  const get = <T>(section: string, id: string) => objects[section]?.[id] as T;
  const target = (id: string) => get<Target>('PBXNativeTarget', id);
  const phaseObject = (id: string) =>
    get<Phase>(Object.keys(objects).find((section) => objects[section]![id])!, id);
  const phases = (targetId: string) =>
    target(targetId).buildPhases.map((ref) => ({ ...ref, ...phaseObject(ref.value) }));
  const phase = (targetId: string, isa: string) =>
    target(targetId)
      .buildPhases.map((ref) => phaseObject(ref.value))
      .find((candidate) => candidate.isa === isa)!;
  const buildFiles = (targetId: string, isa: string) =>
    (phase(targetId, isa).files ?? []).map((ref) =>
      get<{ fileRef?: string; productRef?: string }>('PBXBuildFile', ref.value)
    );
  const configurations = (targetId: string) =>
    get<{ buildConfigurations: Ref[] }>(
      'XCConfigurationList',
      target(targetId).buildConfigurationList
    ).buildConfigurations.map((ref) =>
      get<{ baseConfigurationReference?: string }>('XCBuildConfiguration', ref.value)
    );
  const products = (targetId: string) =>
    (target(targetId).packageProductDependencies ?? []).map((ref) => ({
      id: ref.value,
      ...get<{ package: string; productName: string }>(
        'XCSwiftPackageProductDependency',
        ref.value
      ),
    }));
  return { objects, get, target, phases, phase, buildFiles, configurations, products };
}

/** Changes the app target the way a later `setup-apple-spm.js update` run would. */
function editProject(edit: (project: ReturnType<typeof viewOf>) => void) {
  const project = IOSConfig.XcodeUtils.getPbxproj(projectRoot);
  edit(viewOf(project.hash.project.objects));
  vol.writeFileSync(pbxprojPath, project.writeSync());
}

function removeObject(objects: Objects, section: string, id: string) {
  delete objects[section]![id];
  delete objects[section]![`${id}_comment`];
}

const readPbxproj = () => vol.readFileSync(pbxprojPath, 'utf8') as string;
const wire = () => wireSwiftPMFrameworkTargets(projectRoot);

beforeEach(() => {
  vol.fromJSON({
    [pbxprojPath]: fixture,
    [markerPath]: JSON.stringify({ target: 'HelloWorld' }),
  });
});

afterEach(() => {
  vol.reset();
});

describe(wireSwiftPMFrameworkTargets, () => {
  it(`adds the app's package products to the marked framework target and links them`, () => {
    wire();

    const project = readProject();
    const products = project.products(brownfieldTarget);
    expect(products.map(({ package: pkg, productName }) => [pkg, productName])).toEqual([
      [xcframeworksPackage, 'ReactHeaders'],
      [autolinkingPackage, 'Autolinked'],
    ]);
    expect(
      project.buildFiles(brownfieldTarget, 'PBXFrameworksBuildPhase').map((file) => file.productRef)
    ).toEqual(products.map((product) => product.id));
  });

  it(`bases every configuration of the marked framework target on the app's xcconfig`, () => {
    wire();

    const configurations = readProject().configurations(brownfieldTarget);
    expect(configurations).toHaveLength(2);
    for (const configuration of configurations) {
      expect(configuration.baseConfigurationReference).toBe(xcconfigFile);
    }
  });

  it(`throws instead of replacing a base configuration that the framework target sets itself`, () => {
    editProject(({ configurations }) => {
      Object.assign(configurations(brownfieldTarget)[0]!, {
        baseConfigurationReference: 'F00DF00DF00DF00DF00DF00D',
        baseConfigurationReference_comment: 'Brownfield.xcconfig',
      });
    });
    const before = readPbxproj();

    expect(wire).toThrow(
      /"Brownfield".*"Debug".*own base configuration.*EXPO_SPM_INHERIT_APP_WIRING/s
    );
    expect(readPbxproj()).toBe(before);
  });

  it(`throws when the app target has no configuration with the framework configuration's name`, () => {
    editProject(({ objects }) => {
      Object.assign(objects.XCBuildConfiguration!['1B2C3D4E5F60718293A4B5C6']!, {
        name: 'Staging',
      });
    });

    expect(wire).toThrow(/"Brownfield".*"Staging".*Debug, Release/s);
  });

  it(`removes the copied base configuration when the app configuration no longer has one`, () => {
    wire();
    editProject(({ configurations }) => {
      delete configurations(appTarget)[0]!.baseConfigurationReference;
    });

    wire();

    expect(
      readProject()
        .configurations(brownfieldTarget)
        .map((configuration) => configuration.baseConfigurationReference)
    ).toEqual([undefined, xcconfigFile]);
  });

  it(`compiles the app's modules provider in the marked framework target`, () => {
    wire();

    expect(
      readProject()
        .buildFiles(brownfieldTarget, 'PBXSourcesBuildPhase')
        .map((file) => file.fileRef)
    ).toEqual([messagingFile, modulesProviderFile]);
  });

  it(`copies the Build ExpoModulesJSI phase directly before Sources`, () => {
    wire();

    const project = readProject();
    expect(project.phases(brownfieldTarget).map((phase) => phase.comment)).toEqual([
      'Bundle React Native code and images',
      'Build ExpoModulesJSI',
      'Sources',
      'Frameworks',
      'Resources',
    ]);
    expect(project.phases(brownfieldTarget)[1]!.shellScript).toBe(
      project.phases(appTarget)[1]!.shellScript
    );
  });

  it(`does not copy the other React Native phases`, () => {
    wire();

    const pbxproj = readPbxproj();
    for (const name of [
      'Sync SPM Autolinking',
      'Embed React Native Flavored Frameworks',
      'Generate Expo app.config',
    ]) {
      expect(pbxproj.split(`/* ${name} */ = {`)).toHaveLength(2);
    }
  });

  it(`gives every object it adds to the framework target a new ID`, () => {
    const fixtureIds = new Set(fixture.match(/\b[0-9A-F]{24}\b/g));

    wire();

    const project = readProject();
    const members = [
      ...project.target(brownfieldTarget).buildPhases,
      ...(project.target(brownfieldTarget).packageProductDependencies ?? []),
      ...project.phases(brownfieldTarget).flatMap((phase) => phase.files ?? []),
    ]
      .map((ref) => ref.value)
      .filter((id) => !brownfieldMembersInFixture.includes(id));
    expect(members).toHaveLength(7);
    for (const id of members) {
      expect(id).toMatch(/^[0-9A-F]{24}$/);
      expect(fixtureIds.has(id)).toBe(false);
    }
  });

  it(`writes the same file when it runs again`, () => {
    wire();
    const firstRun = readPbxproj();

    wire();

    expect(readPbxproj()).toBe(firstRun);
  });

  it(`does not change a framework target without the marker`, () => {
    const before = readProject();
    const snapshot = (project: typeof before) => ({
      target: project.target(otherTarget),
      phases: project.phases(otherTarget),
      configurations: project.configurations(otherTarget),
    });
    const expected = snapshot(before);

    wire();

    expect(snapshot(readProject())).toEqual(expected);
  });

  it(`removes the copy of a product that the app no longer has`, () => {
    wire();
    editProject(({ objects, target, phase }) => {
      const app = target(appTarget);
      app.packageProductDependencies = app.packageProductDependencies!.filter(
        (ref) => ref.comment !== 'Autolinked'
      );
      const frameworks = phase(appTarget, 'PBXFrameworksBuildPhase');
      frameworks.files = frameworks.files!.filter(
        (ref) => ref.comment !== 'Autolinked in Frameworks'
      );
      removeObject(objects, 'XCSwiftPackageProductDependency', '3AFDEFB917B01458307FDE0A');
      removeObject(objects, 'PBXBuildFile', 'D6BD17EA9023C9F39246B71F');
    });

    wire();

    const project = readProject();
    expect(project.products(brownfieldTarget).map((product) => product.productName)).toEqual([
      'ReactHeaders',
    ]);
    expect(project.buildFiles(brownfieldTarget, 'PBXFrameworksBuildPhase')).toHaveLength(1);
    expect(readPbxproj()).not.toContain('Autolinked');
  });

  it(`removes the copied provider and JSI phase when the app no longer has them`, () => {
    wire();
    editProject(({ objects, target, phase }) => {
      const app = target(appTarget);
      app.buildPhases = app.buildPhases.filter((ref) => ref.comment !== 'Build ExpoModulesJSI');
      removeObject(objects, 'PBXShellScriptBuildPhase', '17125DCDC8949A362F78988B');
      const sources = phase(appTarget, 'PBXSourcesBuildPhase');
      sources.files = sources.files!.filter(
        (ref) => ref.comment !== 'ExpoModulesProvider.swift in Sources'
      );
      removeObject(objects, 'PBXBuildFile', '50E95CE9435AC128E87E7923');
    });

    wire();

    const project = readProject();
    expect(project.phases(brownfieldTarget).map((phase) => phase.comment)).toEqual([
      'Bundle React Native code and images',
      'Sources',
      'Frameworks',
      'Resources',
    ]);
    expect(
      project.buildFiles(brownfieldTarget, 'PBXSourcesBuildPhase').map((file) => file.fileRef)
    ).toEqual([messagingFile]);
    expect(readPbxproj()).not.toContain('Build ExpoModulesJSI');
    expect(readPbxproj()).not.toContain('ExpoModulesProvider.swift in Sources');
  });

  it(`wires the project that React Native set up when ios/ has two projects`, () => {
    const otherPbxprojPath = `${projectRoot}/ios/App.xcodeproj/project.pbxproj`;
    vol.fromJSON({ [otherPbxprojPath]: fixture });

    wire();

    expect(vol.readFileSync(otherPbxprojPath, 'utf8')).toBe(fixture);
    vol.rmSync(path.dirname(otherPbxprojPath), { recursive: true });
    expect(readProject().products(brownfieldTarget)).toHaveLength(2);
  });

  it(`does not write the project when no framework target has the marker`, () => {
    vol.writeFileSync(
      pbxprojPath,
      fixture.replace(/^\s*EXPO_SPM_INHERIT_APP_WIRING = YES;\n/gm, '')
    );
    const writeFileSync = jest.spyOn(fs, 'writeFileSync');

    wire();

    expect(writeFileSync).not.toHaveBeenCalled();
    writeFileSync.mockRestore();
  });
});

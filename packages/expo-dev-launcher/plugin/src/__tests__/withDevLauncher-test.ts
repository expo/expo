import { IOSConfig, type ExportedConfig, type XcodeProject } from 'expo/config-plugins';
import fs from 'fs';
import os from 'os';
import path from 'path';

import {
  addStripLocalNetworkKeysPhase,
  withStripLocalNetworkKeysForRelease,
} from '../withDevLauncher';

const STRIP_PHASE_NAME = '[Expo Dev Launcher] Strip Local Network Keys for Release';
const PROJECT_NAME = 'HelloWorld';

const templatePbxproj = path.join(
  __dirname,
  '../../../../../templates/expo-template-bare-minimum/ios/HelloWorld.xcodeproj/project.pbxproj'
);

let projectRoot: string;

beforeEach(() => {
  projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dev-launcher-plugin-'));
  const xcodeprojDir = path.join(projectRoot, 'ios', `${PROJECT_NAME}.xcodeproj`);
  fs.mkdirSync(xcodeprojDir, { recursive: true });
  fs.copyFileSync(templatePbxproj, path.join(xcodeprojDir, 'project.pbxproj'));
});

afterEach(() => {
  fs.rmSync(projectRoot, { recursive: true, force: true });
});

function getAppTargetPhaseNames(project: XcodeProject): string[] {
  const target = project.pbxNativeTargetSection()[project.findTargetKey(PROJECT_NAME)];
  return (target?.buildPhases ?? []).map((phase: { comment: string }) => phase.comment);
}

function addAppExtension(project: XcodeProject, copyPhaseName?: string) {
  const objects = project.hash.project.objects as Record<string, any>;
  objects.PBXTargetDependency ??= {};
  objects.PBXContainerItemProxy ??= {};
  project.addTarget('NotificationService', 'app_extension', 'NotificationService');
  if (!copyPhaseName) {
    return;
  }
  for (const [key, phase] of Object.entries<any>(objects.PBXCopyFilesBuildPhase)) {
    if (!key.endsWith('_comment') && phase.name === '"Copy Files"') {
      phase.name = `"${copyPhaseName}"`;
      objects.PBXCopyFilesBuildPhase[`${key}_comment`] = copyPhaseName;
    }
  }
  for (const target of Object.values<any>(project.pbxNativeTargetSection())) {
    for (const phase of target.buildPhases ?? []) {
      if (phase.comment === 'Copy Files') {
        phase.comment = copyPhaseName;
      }
    }
  }
}

describe(withStripLocalNetworkKeysForRelease, () => {
  it('places the strip phase after an app extension that a plugin listed before it embeds', async () => {
    const project = IOSConfig.XcodeUtils.getPbxproj(projectRoot);
    const config: ExportedConfig = {
      name: 'test',
      slug: 'test',
      mods: {
        ios: {
          async xcodeproj(config) {
            addAppExtension(config.modResults);
            return config;
          },
        },
      },
    };

    const { mods } = withStripLocalNetworkKeysForRelease(config) as ExportedConfig;
    await mods!.ios!.xcodeproj!({
      ...config,
      modResults: project,
      modRawConfig: { name: 'test', slug: 'test' },
      modRequest: {
        projectRoot,
        platformProjectRoot: path.join(projectRoot, 'ios'),
        modName: 'xcodeproj',
        platform: 'ios',
        projectName: PROJECT_NAME,
        introspect: false,
        ignoreExistingNativeFiles: false,
      },
    });

    const phases = getAppTargetPhaseNames(project);
    expect(phases.indexOf(STRIP_PHASE_NAME)).toBe(phases.indexOf('Copy Files') + 1);
  });
});

describe(addStripLocalNetworkKeysPhase, () => {
  it('places the strip phase after an app extension copy phase named "Embed Foundation Extensions"', () => {
    const project = IOSConfig.XcodeUtils.getPbxproj(projectRoot);
    addAppExtension(project, 'Embed Foundation Extensions');

    addStripLocalNetworkKeysPhase(project, PROJECT_NAME);

    const phases = getAppTargetPhaseNames(project);
    expect(phases.indexOf(STRIP_PHASE_NAME)).toBe(
      phases.indexOf('Embed Foundation Extensions') + 1
    );
  });

  it('places the strip phase after an app extension that another Xcode project builds', () => {
    const project = IOSConfig.XcodeUtils.getPbxproj(projectRoot);
    addAppExtension(project, 'Embed Foundation Extensions');
    const objects = project.hash.project.objects as Record<string, any>;
    objects.PBXReferenceProxy ??= {};
    for (const [key, reference] of Object.entries<any>(objects.PBXFileReference)) {
      if (!key.endsWith('_comment') && String(reference.path).includes('.appex')) {
        objects.PBXReferenceProxy[key] = { ...reference, isa: 'PBXReferenceProxy' };
        delete objects.PBXFileReference[key];
      }
    }

    addStripLocalNetworkKeysPhase(project, PROJECT_NAME);

    const phases = getAppTargetPhaseNames(project);
    expect(phases.indexOf(STRIP_PHASE_NAME)).toBe(
      phases.indexOf('Embed Foundation Extensions') + 1
    );
  });

  it('moves a strip phase from an earlier prebuild after an app extension copy phase', () => {
    const project = IOSConfig.XcodeUtils.getPbxproj(projectRoot);
    addStripLocalNetworkKeysPhase(project, PROJECT_NAME);
    addAppExtension(project);

    addStripLocalNetworkKeysPhase(project, PROJECT_NAME);

    const phases = getAppTargetPhaseNames(project);
    expect(phases.filter((phase) => phase === STRIP_PHASE_NAME)).toHaveLength(1);
    expect(phases.indexOf(STRIP_PHASE_NAME)).toBe(phases.indexOf('Copy Files') + 1);
  });
});

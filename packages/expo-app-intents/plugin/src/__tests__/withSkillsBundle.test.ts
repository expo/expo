import {
  compileModsAsync,
  IOSConfig,
  WarningAggregator,
  type XcodeProject,
} from 'expo/config-plugins';
import fs from 'fs';
import os from 'os';
import path from 'path';

import withAppIntents from '../withAppIntents';

jest.mock('expo/config-plugins', () => ({
  ...jest.requireActual('expo/config-plugins'),
  WarningAggregator: { addWarningIOS: jest.fn() },
}));

const templateProject = path.join(
  __dirname,
  '../../../../../templates/expo-template-bare-minimum/ios/HelloWorld.xcodeproj/project.pbxproj'
);

const PBXPROJ_PATH = 'ios/HelloWorld.xcodeproj/project.pbxproj';
const BUNDLE_PATH = 'ios/HelloWorld/Skills.skillsbundle';

let projectRoot: string;

function writeFile(relativePath: string, contents: string) {
  const filePath = path.join(projectRoot, relativePath);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, contents);
}

beforeEach(() => {
  jest.clearAllMocks();
  projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'expo-app-intents-skills-'));
  writeFile(PBXPROJ_PATH, fs.readFileSync(templateProject, 'utf8'));
  writeFile('ios/HelloWorld/AppDelegate.swift', '');
});

afterEach(() => {
  fs.rmSync(projectRoot, { recursive: true, force: true });
});

function writeSkill(name: string) {
  writeFile(
    `app-intents-skills/${name}/SKILL.md`,
    `---\nname: ${name}\ndescription: Does a thing.\n---\n`
  );
}

function appConfig(name = 'HelloWorld') {
  return {
    name,
    slug: 'hello-world',
    experiments: { inlineModules: { watchedDirectories: ['app-intents'] } },
    _internal: { projectRoot },
  };
}

async function prebuild(name?: string) {
  const config = withAppIntents(appConfig(name));
  await compileModsAsync(config, { projectRoot, platforms: ['ios'] });
}

function readProject(): XcodeProject {
  return IOSConfig.XcodeUtils.getPbxproj(projectRoot);
}

function skillsBundleReferences(project: XcodeProject) {
  const references = project.pbxFileReferenceSection();
  return Object.keys(references)
    .filter((key) => !key.endsWith('_comment'))
    .map((key) => ({ uuid: key, ...references[key] }))
    .filter((reference) => reference.path?.replace(/"/g, '').endsWith('Skills.skillsbundle'));
}

function resourceBuildFilesFor(project: XcodeProject, fileRef: string) {
  const buildFiles = project.pbxBuildFileSection();
  const resources = project.pbxResourcesBuildPhaseObj(
    project.getTarget('com.apple.product-type.application')!.uuid
  );
  return resources.files.filter(
    (entry: { value: string }) => buildFiles[entry.value]?.fileRef === fileRef
  );
}

function listFiles(relativeDirectory: string): string[] {
  const directory = path.join(projectRoot, relativeDirectory);
  return (fs.readdirSync(directory, { recursive: true }) as string[])
    .filter((entry) => fs.statSync(path.join(directory, entry)).isFile())
    .sort();
}

describe('Siri skills bundle', () => {
  it('copies each skill into the bundle and adds the bundle as one resource', async () => {
    writeSkill('find-notes');
    writeFile('app-intents-skills/find-notes/references/examples.md', '# Examples\n');

    await prebuild();

    expect(listFiles(BUNDLE_PATH)).toEqual([
      'Skills/find-notes/SKILL.md',
      'Skills/find-notes/references/examples.md',
    ]);

    const project = readProject();
    const references = skillsBundleReferences(project);
    expect(references).toHaveLength(1);
    expect(references[0]).toEqual({
      uuid: expect.any(String),
      isa: 'PBXFileReference',
      lastKnownFileType: 'wrapper.skillsbundle',
      name: '"Skills.skillsbundle"',
      path: '"HelloWorld/Skills.skillsbundle"',
      sourceTree: 'SOURCE_ROOT',
    });
    expect(resourceBuildFilesFor(project, references[0].uuid)).toHaveLength(1);
  });

  it('does not duplicate the reference or keep removed skills on a second prebuild', async () => {
    writeSkill('find-notes');
    writeSkill('add-note');
    await prebuild();

    fs.rmSync(path.join(projectRoot, 'app-intents-skills/add-note'), { recursive: true });
    await prebuild();

    expect(listFiles(BUNDLE_PATH)).toEqual(['Skills/find-notes/SKILL.md']);
    const project = readProject();
    const references = skillsBundleReferences(project);
    expect(references).toHaveLength(1);
    expect(resourceBuildFilesFor(project, references[0].uuid)).toHaveLength(1);
  });

  it('removes the bundle and its reference when the last skill is removed', async () => {
    // An app group can have a `path` and no `name`.
    const pbxprojPath = path.join(projectRoot, PBXPROJ_PATH);
    fs.writeFileSync(
      pbxprojPath,
      fs
        .readFileSync(pbxprojPath, 'utf8')
        .replace(
          /(13B07FAE1A68108700A75B9A \/\* HelloWorld \*\/ = \{[^}]*?)name = HelloWorld;/,
          '$1path = HelloWorld;'
        )
    );
    writeSkill('find-notes');
    await prebuild();

    fs.rmSync(path.join(projectRoot, 'app-intents-skills/find-notes'), { recursive: true });
    await prebuild();

    expect(fs.existsSync(path.join(projectRoot, BUNDLE_PATH))).toBe(false);
    expect(readProject().writeSync()).not.toContain('Skills.skillsbundle');
  });

  it('warns and keeps the bundle when the skills directory is missing', async () => {
    writeSkill('find-notes');
    await prebuild();
    expect(WarningAggregator.addWarningIOS).not.toHaveBeenCalled();

    fs.rmSync(path.join(projectRoot, 'app-intents-skills'), { recursive: true });
    await prebuild();

    expect(WarningAggregator.addWarningIOS).toHaveBeenCalledWith(
      'expo-app-intents',
      expect.stringContaining(`'${BUNDLE_PATH}'`)
    );
    expect(listFiles(BUNDLE_PATH)).toEqual(['Skills/find-notes/SKILL.md']);
  });

  it('finds the app folder when AppDelegate is directly in ios/', async () => {
    fs.rmSync(path.join(projectRoot, 'ios/HelloWorld/AppDelegate.swift'));
    writeFile('ios/AppDelegate.swift', '');
    writeSkill('find-notes');

    await prebuild('Hello World App');

    expect(listFiles(BUNDLE_PATH)).toEqual(['Skills/find-notes/SKILL.md']);
    const references = skillsBundleReferences(readProject());
    expect(references).toHaveLength(1);
    expect(references[0]!.path).toBe('"HelloWorld/Skills.skillsbundle"');
  });

  it('copies symlinks as real files and ignores a broken link and .DS_Store', async () => {
    writeFile('SKILL.md', '---\nname: find-notes\ndescription: Does a thing.\n---\n');
    writeFile('shared/.DS_Store', '');
    fs.symlinkSync(path.join(projectRoot, 'SKILL.md'), path.join(projectRoot, 'shared/SKILL.md'));
    const skillsDirectory = path.join(projectRoot, 'app-intents-skills');
    fs.mkdirSync(skillsDirectory);
    fs.symlinkSync(path.join(projectRoot, 'shared'), path.join(skillsDirectory, 'find-notes'));
    fs.symlinkSync(path.join(projectRoot, 'missing'), path.join(skillsDirectory, 'broken'));

    await prebuild();

    expect(listFiles(BUNDLE_PATH)).toEqual(['Skills/find-notes/SKILL.md']);
    const copiedSkill = path.join(projectRoot, BUNDLE_PATH, 'Skills/find-notes');
    expect(fs.lstatSync(copiedSkill).isDirectory()).toBe(true);
    expect(fs.lstatSync(path.join(copiedSkill, 'SKILL.md')).isFile()).toBe(true);
  });
});

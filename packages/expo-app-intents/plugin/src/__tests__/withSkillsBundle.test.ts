import { compileModsAsync, IOSConfig, type XcodeProject } from 'expo/config-plugins';
import fs from 'fs';
import os from 'os';
import path from 'path';

import withAppIntents from '../withAppIntents';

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
  projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'expo-app-intents-skills-'));
  writeFile(PBXPROJ_PATH, fs.readFileSync(templateProject, 'utf8'));
  writeFile('ios/HelloWorld/AppDelegate.swift', '');
});

afterEach(() => {
  fs.rmSync(projectRoot, { recursive: true, force: true });
});

function writeSkill(name: string, frontMatter = `name: ${name}\ndescription: Does a thing.`) {
  writeFile(`app-intents-skills/${name}/SKILL.md`, `---\n${frontMatter}\n---\n\n# ${name}\n`);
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
      sourceTree: '"<group>"',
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

  it('copies a symlinked skill as real files and ignores a broken link', async () => {
    writeFile('shared/SKILL.md', '---\nname: find-notes\ndescription: Does a thing.\n---\n');
    const skillsDirectory = path.join(projectRoot, 'app-intents-skills');
    fs.mkdirSync(skillsDirectory);
    fs.symlinkSync(path.join(projectRoot, 'shared'), path.join(skillsDirectory, 'find-notes'));
    fs.symlinkSync(path.join(projectRoot, 'missing'), path.join(skillsDirectory, 'broken'));

    await prebuild();

    expect(listFiles(BUNDLE_PATH)).toEqual(['Skills/find-notes/SKILL.md']);
    const copiedSkill = path.join(projectRoot, BUNDLE_PATH, 'Skills/find-notes');
    expect(fs.lstatSync(copiedSkill).isDirectory()).toBe(true);
  });

  it.each([
    ['values on the next line', 'name:\n  find-notes\ndescription:\n  Finds notes.'],
    ['a block scalar', 'name: find-notes\ndescription: >-\n  Finds notes.'],
    ['quotes and Windows line endings', 'name: "find-notes"\r\ndescription: \'Finds notes.\'\r'],
  ])('accepts front matter with %s', async (_, frontMatter) => {
    writeSkill('find-notes', frontMatter);

    await prebuild();

    expect(listFiles(BUNDLE_PATH)).toEqual(['Skills/find-notes/SKILL.md']);
  });

  it.each([
    ['has another name than its folder', 'find-notes', 'name: search\ndescription: Finds notes.'],
    ['has no description', 'find-notes', 'name: find-notes\ndescription:\nother: value'],
    ['has a name that Xcode does not allow', 'Find_Notes', undefined],
  ])('fails when a skill %s', async (_, folder, frontMatter) => {
    writeSkill(folder, frontMatter);

    await expect(prebuild()).rejects.toThrow(`'app-intents-skills/${folder}/SKILL.md'`);
  });

  it('fails when a skill folder has no SKILL.md', async () => {
    writeFile('app-intents-skills/find-notes/notes.md', '# Notes\n');

    await expect(prebuild()).rejects.toThrow("'app-intents-skills/find-notes/SKILL.md'");
  });
});

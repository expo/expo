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

async function prebuild(name?: string, directory?: string) {
  const config = withAppIntents(appConfig(name), directory ? { directory } : undefined);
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
    writeSkill('find-notes');
    await prebuild();

    fs.rmSync(path.join(projectRoot, 'app-intents-skills/find-notes'), { recursive: true });
    await prebuild();

    expect(fs.existsSync(path.join(projectRoot, BUNDLE_PATH))).toBe(false);
    const project = readProject();
    expect(skillsBundleReferences(project)).toHaveLength(0);
    expect(project.writeSync()).not.toContain('Skills.skillsbundle');
  });

  it('removes the bundle from an app group that has a path and no name', async () => {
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

    expect(readProject().writeSync()).not.toContain('Skills.skillsbundle');
  });

  it('reads skills from the sibling of the intents directory, not from inside it', async () => {
    writeSkill('find-notes');
    writeFile(
      'app-intents/skills/add-note/SKILL.md',
      '---\nname: add-note\ndescription: Adds.\n---\n'
    );

    await prebuild(undefined, './app-intents/');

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

  it('ignores a broken symlink in the skills directory', async () => {
    writeSkill('find-notes');
    fs.symlinkSync(
      path.join(projectRoot, 'missing'),
      path.join(projectRoot, 'app-intents-skills/broken')
    );

    await prebuild();

    expect(listFiles(BUNDLE_PATH)).toEqual(['Skills/find-notes/SKILL.md']);
  });

  it('copies a symlinked skill folder as real files', async () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'expo-app-intents-linked-skill-'));
    try {
      fs.writeFileSync(
        path.join(outside, 'SKILL.md'),
        '---\nname: find-notes\ndescription: Does a thing.\n---\n'
      );
      fs.mkdirSync(path.join(projectRoot, 'app-intents-skills'), { recursive: true });
      fs.symlinkSync(outside, path.join(projectRoot, 'app-intents-skills/find-notes'));

      await prebuild();

      const copiedSkill = path.join(projectRoot, BUNDLE_PATH, 'Skills/find-notes');
      expect(fs.lstatSync(copiedSkill).isDirectory()).toBe(true);
      expect(fs.lstatSync(path.join(copiedSkill, 'SKILL.md')).isFile()).toBe(true);
    } finally {
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  it.each([
    ['on the next line', 'description:\n  Finds notes\n  by title.'],
    ['as a block scalar', 'description: >-\n  Finds notes\n  by title.'],
  ])('accepts a description %s', async (_, description) => {
    writeSkill('find-notes', `name: find-notes\n${description}`);

    await prebuild();

    expect(listFiles(BUNDLE_PATH)).toEqual(['Skills/find-notes/SKILL.md']);
  });

  it('accepts a name on the next line', async () => {
    writeSkill('find-notes', 'name:\n  find-notes\ndescription: Does a thing.');

    await prebuild();

    expect(listFiles(BUNDLE_PATH)).toEqual(['Skills/find-notes/SKILL.md']);
  });

  it('fails when a block scalar description has no text', async () => {
    writeSkill('find-notes', 'name: find-notes\ndescription: |\nother: value');

    await expect(prebuild()).rejects.toThrow(/find-notes\/SKILL\.md.*description/s);
  });

  it('fails when the skill name does not match its folder', async () => {
    writeSkill('find-notes', 'name: search-notes\ndescription: Does a thing.');

    await expect(prebuild()).rejects.toThrow(
      /'app-intents-skills\/find-notes\/SKILL\.md'.*name 'search-notes'.*folder 'find-notes'/s
    );
  });

  it('fails when the skill has no description', async () => {
    writeSkill('find-notes', 'name: find-notes');

    await expect(prebuild()).rejects.toThrow(/find-notes\/SKILL\.md.*description/s);
  });

  it('fails when SKILL.md has no front matter', async () => {
    writeFile('app-intents-skills/find-notes/SKILL.md', '# Find notes\n');

    await expect(prebuild()).rejects.toThrow(/find-notes\/SKILL\.md.*front matter/s);
  });

  it('fails when a skill folder has no SKILL.md', async () => {
    writeFile('app-intents-skills/find-notes/notes.md', '# Notes\n');

    await expect(prebuild()).rejects.toThrow(/app-intents-skills\/find-notes.*SKILL\.md/s);
  });

  it('fails when the skill name is not a valid identifier', async () => {
    writeSkill('Find_Notes');

    await expect(prebuild()).rejects.toThrow(/'Find_Notes'.*lowercase/s);
  });

  it('accepts quoted values and Windows line endings', async () => {
    writeFile(
      'app-intents-skills/find-notes/SKILL.md',
      '---\r\nname: "find-notes"\r\ndescription: \'Does a thing.\'\r\n---\r\n\r\nBody\r\n'
    );

    await prebuild();

    expect(listFiles(BUNDLE_PATH)).toEqual(['Skills/find-notes/SKILL.md']);
  });
});

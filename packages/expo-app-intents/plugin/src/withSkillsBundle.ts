import { ConfigPlugin, IOSConfig, XcodeProject, withXcodeProject } from 'expo/config-plugins';
import fs from 'fs';
import path from 'path';

const SKILLS_BUNDLE = 'Skills.skillsbundle';

/**
 * The file type Xcode gives a `.skillsbundle`. The skills compiler (`appintentsskillsprocessor`)
 * only runs for a file reference of this type; a group or loose `SKILL.md` resources skip it.
 */
const SKILLS_BUNDLE_FILE_TYPE = 'wrapper.skillsbundle';

/** The rule that the skills compiler has for a skill name. */
const SKILL_NAME_PATTERN = /^(?=.{1,64}$)[a-z0-9]+(-[a-z0-9]+)*$/;

function findSkillFolders(skillsDirectory: string): string[] {
  // `statSync` follows symlinks, so a linked skill folder counts.
  return fs
    .readdirSync(skillsDirectory)
    .filter(
      (name) =>
        !name.startsWith('.') &&
        fs.statSync(path.join(skillsDirectory, name), { throwIfNoEntry: false })?.isDirectory()
    )
    .sort();
}

/** Xcode rejects the same skills, but its error does not say what to fix. */
function validateSkill(projectRoot: string, skillDirectory: string): void {
  const folder = path.basename(skillDirectory);
  const skillFile = path.join(skillDirectory, 'SKILL.md');
  const contents = fs.existsSync(skillFile) ? fs.readFileSync(skillFile, 'utf8') : '';
  const frontMatter = contents.match(/^\uFEFF?---\s*\n(.*?)\n---/s)?.[1] ?? '';
  const name = frontMatter.match(/^name:\s*(["']?)(.+?)\1\s*$/m)?.[2];
  // The text can start on the next line, indented.
  const hasDescription = /^description:[ \t]*(\r?\n[ \t]+)?\S/m.test(frontMatter);

  if (name !== folder || !hasDescription || !SKILL_NAME_PATTERN.test(folder)) {
    throw new Error(
      `expo-app-intents cannot add the Siri skill '${path.relative(projectRoot, skillFile)}', ` +
        `because the file is missing or its front matter is not valid. Start the file with:\n\n` +
        `---\nname: ${folder}\ndescription: <what the skill does, and when Siri should use it>\n---\n\n` +
        `The name must match the folder name, and can have 1-64 lowercase letters, digits and ` +
        `single hyphens.`
    );
  }
}

function addSkillsBundleReference(project: XcodeProject, projectName: string): XcodeProject {
  return IOSConfig.XcodeUtils.addFileToGroupAndLink({
    filepath: path.join(projectName, SKILLS_BUNDLE),
    groupName: projectName,
    project,
    addFileToProject({ project, file }) {
      file.lastKnownFileType = SKILLS_BUNDLE_FILE_TYPE;
      project.addToPbxFileReferenceSection(file);
      // The `xcode` package writes unset fields as the string `undefined`, and an
      // `explicitFileType` would take precedence over the file type set above.
      const reference = project.pbxFileReferenceSection()[file.fileRef]!;
      delete reference.fileEncoding;
      delete reference.explicitFileType;
      delete reference.includeInIndex;
      project.addToPbxBuildFileSection(file);
      project.addToPbxResourcesBuildPhase(file);
    },
  });
}

function removeSkillsBundleReference(project: XcodeProject, projectName: string): XcodeProject {
  const file = {
    basename: SKILLS_BUNDLE,
    group: 'Resources',
    path: path.join(projectName, SKILLS_BUNDLE),
    target: project.getTarget('com.apple.product-type.application')?.uuid,
  };
  project.removeFromPbxBuildFileSection(file);
  project.removeFromPbxFileReferenceSection(file);
  // The app group may have a `path` and no `name`, so search every group for the child.
  for (const group of Object.values(project.hash.project.objects.PBXGroup)) {
    if (typeof group === 'object' && Array.isArray(group.children)) {
      group.children = group.children.filter(
        (child: { comment?: string }) => child.comment !== SKILLS_BUNDLE
      );
    }
  }
  project.removeFromPbxResourcesBuildPhase(file);
  return project;
}

/**
 * Copies the Siri skills in `skillsDirectory` (`<name>/SKILL.md` each) into the app's skills bundle
 * at prebuild. A project without a skills directory is left unchanged.
 */
export const withSkillsBundle: ConfigPlugin<{ skillsDirectory: string }> = (
  config,
  { skillsDirectory }
) => {
  if (!fs.existsSync(skillsDirectory)) {
    return config;
  }
  return withXcodeProject(config, (config) => {
    const { projectRoot, platformProjectRoot } = config.modRequest;
    const projectName = path.basename(
      IOSConfig.Paths.getXcodeProjectPath(projectRoot),
      '.xcodeproj'
    );
    const skillFolders = findSkillFolders(skillsDirectory);
    for (const folder of skillFolders) {
      validateSkill(projectRoot, path.join(skillsDirectory, folder));
    }

    const bundlePath = path.join(platformProjectRoot, projectName, SKILLS_BUNDLE);
    fs.rmSync(bundlePath, { recursive: true, force: true });
    for (const folder of skillFolders) {
      // `dereference` copies files, not links that point to absolute paths on this machine.
      fs.cpSync(path.join(skillsDirectory, folder), path.join(bundlePath, 'Skills', folder), {
        recursive: true,
        dereference: true,
      });
    }
    config.modResults = skillFolders.length
      ? addSkillsBundleReference(config.modResults, projectName)
      : removeSkillsBundleReference(config.modResults, projectName);
    return config;
  });
};

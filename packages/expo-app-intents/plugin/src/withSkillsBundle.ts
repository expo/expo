import { ConfigPlugin, IOSConfig, XcodeProject, withXcodeProject } from 'expo/config-plugins';
import fs from 'fs';
import path from 'path';

const SKILLS_BUNDLE = 'Skills.skillsbundle';

/**
 * The file type Xcode gives a `.skillsbundle`. The skills compiler (`appintentsskillsprocessor`)
 * only runs for a file reference of this type; a group or loose `SKILL.md` resources skip it.
 */
const SKILLS_BUNDLE_FILE_TYPE = 'wrapper.skillsbundle';

/**
 * The identifier rule `appintentsskillsprocessor` enforces for a skill name.
 */
const SKILL_NAME_PATTERN = /^(?=.{1,64}$)[a-z0-9]+(-[a-z0-9]+)*$/;

function findSkillFolders(skillsDirectory: string): string[] {
  if (!fs.existsSync(skillsDirectory)) {
    return [];
  }
  return fs
    .readdirSync(skillsDirectory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort();
}

/**
 * Reads the `key: value` lines of the YAML front matter at the top of `contents`. Nested YAML is
 * not needed: the skills compiler only requires the top-level `name` and `description`.
 */
function parseFrontMatter(contents: string): Record<string, string> | null {
  const lines = contents.replace(/^\uFEFF/, '').split(/\r?\n/);
  const isDelimiter = (line: string | undefined) => line?.trim() === '---';
  if (!isDelimiter(lines[0])) {
    return null;
  }
  const end = lines.findIndex((line, index) => index > 0 && isDelimiter(line));
  if (end === -1) {
    return null;
  }

  const fields: Record<string, string> = {};
  for (const line of lines.slice(1, end)) {
    const [, key, value] = line.match(/^([\w-]+):(.*)$/) ?? [];
    if (key !== undefined && value !== undefined) {
      fields[key] = value.trim().replace(/^(["'])(.*)\1$/, '$2');
    }
  }
  return fields;
}

function skillError(folder: string, problem: string, fix: string): Error {
  return new Error(
    `expo-app-intents cannot add the Siri skill '${folder}': ${problem} Xcode's skills compiler ` +
      `rejects such a skill and stops the build. ${fix}`
  );
}

function validateSkill(projectRoot: string, skillDirectory: string): void {
  const folder = path.basename(skillDirectory);
  const skillFile = path.join(skillDirectory, 'SKILL.md');
  const displayPath = path.relative(projectRoot, skillFile);

  if (!fs.existsSync(skillFile)) {
    throw skillError(
      folder,
      `'${path.relative(projectRoot, skillDirectory)}' has no SKILL.md.`,
      `Add a SKILL.md to the folder, or move the folder out of the skills directory.`
    );
  }

  const fields = parseFrontMatter(fs.readFileSync(skillFile, 'utf8'));
  if (!fields) {
    throw skillError(
      folder,
      `'${displayPath}' does not start with YAML front matter.`,
      `Start the file with:\n\n---\nname: ${folder}\ndescription: <what the skill does, and when Siri should use it>\n---`
    );
  }
  for (const field of ['name', 'description']) {
    if (!fields[field]) {
      throw skillError(
        folder,
        `the front matter in '${displayPath}' has no ${field}.`,
        `Add a non-empty "${field}:" line between the --- lines.`
      );
    }
  }
  if (fields.name !== folder) {
    throw skillError(
      folder,
      `'${displayPath}' has name '${fields.name}', which does not match its folder '${folder}'.`,
      `Rename the folder or change the name so that they match.`
    );
  }
  if (!SKILL_NAME_PATTERN.test(folder)) {
    throw skillError(
      folder,
      `'${folder}' is not a valid skill name.`,
      `Use 1-64 lowercase letters, digits and single hyphens, with no hyphen at the start or ` +
        `end, and rename the folder to match.`
    );
  }
}

/**
 * Copies the skills in `skillsDirectory` into `ios/<projectName>/Skills.skillsbundle` and adds the
 * bundle to the app target's resources. The bundle is recreated, so removed skills do not remain.
 */
function setSkillsBundle(
  project: XcodeProject,
  {
    projectRoot,
    platformProjectRoot,
    skillsDirectory,
  }: { projectRoot: string; platformProjectRoot: string; skillsDirectory: string }
): XcodeProject {
  const skillDirectories = findSkillFolders(skillsDirectory).map((folder) =>
    path.join(skillsDirectory, folder)
  );
  if (!skillDirectories.length) {
    return project;
  }
  for (const skillDirectory of skillDirectories) {
    validateSkill(projectRoot, skillDirectory);
  }

  const projectName = IOSConfig.XcodeUtils.getProjectName(projectRoot);
  const bundlePath = path.join(platformProjectRoot, projectName, SKILLS_BUNDLE);
  fs.rmSync(bundlePath, { recursive: true, force: true });
  for (const skillDirectory of skillDirectories) {
    fs.cpSync(skillDirectory, path.join(bundlePath, 'Skills', path.basename(skillDirectory)), {
      recursive: true,
    });
  }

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

/**
 * Compiles the Siri skills in `skillsDirectory` (`<name>/SKILL.md` each) into the app's skills
 * bundle at prebuild. A project without skills is left unchanged.
 */
export const withSkillsBundle: ConfigPlugin<{ skillsDirectory: string }> = (
  config,
  { skillsDirectory }
) => {
  if (!findSkillFolders(skillsDirectory).length) {
    return config;
  }
  return withXcodeProject(config, (config) => {
    const { projectRoot, platformProjectRoot } = config.modRequest;
    config.modResults = setSkillsBundle(config.modResults, {
      projectRoot,
      platformProjectRoot,
      skillsDirectory,
    });
    return config;
  });
};

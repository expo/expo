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

/**
 * Matches a YAML block scalar indicator such as `>`, `|` or `>-`, whose text is on the next lines.
 */
const BLOCK_SCALAR_INDICATOR = /^[|>][1-9+-]*$/;

type FrontMatterField = {
  /** The text after `key:` on the same line, without quotes. */
  inline: string;
  /** The first indented line with text that follows, which YAML reads as part of the value. */
  next?: string;
};

function findSkillFolders(skillsDirectory: string): string[] {
  if (!fs.existsSync(skillsDirectory)) {
    return [];
  }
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

/**
 * Reads the top-level keys of the YAML front matter at the top of `contents`. Full YAML is not
 * needed: the skills compiler only requires a `name` and a `description`.
 */
function parseFrontMatter(contents: string): Record<string, FrontMatterField> | null {
  const lines = contents.replace(/^\uFEFF/, '').split(/\r?\n/);
  const isDelimiter = (line: string | undefined) => line?.trim() === '---';
  if (!isDelimiter(lines[0])) {
    return null;
  }
  const end = lines.findIndex((line, index) => index > 0 && isDelimiter(line));
  if (end === -1) {
    return null;
  }

  const fields: Record<string, FrontMatterField> = {};
  let current: FrontMatterField | undefined;
  for (const line of lines.slice(1, end)) {
    const [, key, inline] = line.match(/^([\w-]+):(.*)$/) ?? [];
    if (key !== undefined && inline !== undefined) {
      current = { inline: inline.trim().replace(/^(["'])(.*)\1$/, '$2') };
      fields[key] = current;
    } else if (current && /^\s+\S/.test(line)) {
      current.next ??= line.trim();
    } else if (line.trim()) {
      current = undefined;
    }
  }
  return fields;
}

function valueOf(field: FrontMatterField | undefined): string | undefined {
  if (!field) {
    return undefined;
  }
  const hasInlineText = field.inline !== '' && !BLOCK_SCALAR_INDICATOR.test(field.inline);
  return hasInlineText ? field.inline : field.next;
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
  const name = valueOf(fields.name);
  if (!name) {
    throw skillError(
      folder,
      `the front matter in '${displayPath}' has no name.`,
      `Add "name: ${folder}" between the --- lines.`
    );
  }
  if (!valueOf(fields.description)) {
    throw skillError(
      folder,
      `the front matter in '${displayPath}' has no description.`,
      `Add a "description:" that says what the skill does, and when Siri should use it.`
    );
  }
  if (name !== folder) {
    throw skillError(
      folder,
      `'${displayPath}' has name '${name}', which does not match its folder '${folder}'.`,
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
 * Copies the skills in `skillsDirectory` into `ios/<projectName>/Skills.skillsbundle` and adds the
 * bundle to the app target's resources. The bundle is recreated, so removed skills do not remain;
 * with no skills left, the bundle and its reference are removed.
 */
function setSkillsBundle(
  project: XcodeProject,
  {
    projectRoot,
    platformProjectRoot,
    projectName,
    skillsDirectory,
  }: {
    projectRoot: string;
    platformProjectRoot: string;
    projectName: string;
    skillsDirectory: string;
  }
): XcodeProject {
  const skillDirectories = findSkillFolders(skillsDirectory).map((folder) =>
    path.join(skillsDirectory, folder)
  );
  for (const skillDirectory of skillDirectories) {
    validateSkill(projectRoot, skillDirectory);
  }

  const bundlePath = path.join(platformProjectRoot, projectName, SKILLS_BUNDLE);
  fs.rmSync(bundlePath, { recursive: true, force: true });
  if (!skillDirectories.length) {
    return removeSkillsBundleReference(project, projectName);
  }

  for (const skillDirectory of skillDirectories) {
    // `dereference` copies files, not links that point to absolute paths on this machine.
    fs.cpSync(skillDirectory, path.join(bundlePath, 'Skills', path.basename(skillDirectory)), {
      recursive: true,
      dereference: true,
    });
  }
  return addSkillsBundleReference(project, projectName);
}

/**
 * Compiles the Siri skills in `skillsDirectory` (`<name>/SKILL.md` each) into the app's skills
 * bundle at prebuild. A project without a skills directory is left unchanged.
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
    config.modResults = setSkillsBundle(config.modResults, {
      projectRoot,
      platformProjectRoot,
      projectName: path.basename(IOSConfig.Paths.getXcodeProjectPath(projectRoot), '.xcodeproj'),
      skillsDirectory,
    });
    return config;
  });
};

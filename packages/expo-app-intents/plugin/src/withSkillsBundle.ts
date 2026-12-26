import {
  ConfigPlugin,
  IOSConfig,
  WarningAggregator,
  XcodeProject,
  withXcodeProject,
} from 'expo/config-plugins';
import fs from 'fs';
import path from 'path';

const SKILLS_BUNDLE = 'Skills.skillsbundle';

/**
 * The file type Xcode gives a `.skillsbundle`. The skills compiler (`appintentsskillsprocessor`)
 * only runs for a file reference of this type; a group or loose `SKILL.md` resources skip it.
 */
const SKILLS_BUNDLE_FILE_TYPE = 'wrapper.skillsbundle';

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
      // The app group may have a `path`, so do not resolve the bundle relative to the group.
      reference.sourceTree = 'SOURCE_ROOT';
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
 * at prebuild. Xcode validates them. Without a skills directory, the project is left unchanged.
 */
export const withSkillsBundle: ConfigPlugin<{ skillsDirectory: string }> = (
  config,
  { skillsDirectory }
) => {
  return withXcodeProject(config, (config) => {
    const { projectRoot, platformProjectRoot } = config.modRequest;
    const projectName = path.basename(
      IOSConfig.Paths.getXcodeProjectPath(projectRoot),
      '.xcodeproj'
    );
    const bundlePath = path.join(platformProjectRoot, projectName, SKILLS_BUNDLE);

    if (!fs.existsSync(skillsDirectory)) {
      // The bundle may be made by hand in Xcode, so do not delete it.
      if (fs.existsSync(bundlePath)) {
        const bundle = path.relative(projectRoot, bundlePath);
        WarningAggregator.addWarningIOS(
          'expo-app-intents',
          `The Siri skills directory '${path.relative(projectRoot, skillsDirectory)}' does not ` +
            `exist, but '${bundle}' does, so the app still ships the skills in it. If you removed ` +
            `your skills, run prebuild without --no-clean, or delete the bundle in Xcode. If you ` +
            `made the bundle in Xcode, ignore this warning.`
        );
      }
      return config;
    }

    const skillFolders = findSkillFolders(skillsDirectory);
    fs.rmSync(bundlePath, { recursive: true, force: true });
    for (const folder of skillFolders) {
      // `dereference` copies files, not links that point to absolute paths on this machine. Some
      // Node versions ignore it for nested links unless `filter` is also set.
      fs.cpSync(path.join(skillsDirectory, folder), path.join(bundlePath, 'Skills', folder), {
        recursive: true,
        dereference: true,
        filter: (source) => path.basename(source) !== '.DS_Store',
      });
    }
    config.modResults = skillFolders.length
      ? addSkillsBundleReference(config.modResults, projectName)
      : removeSkillsBundleReference(config.modResults, projectName);
    return config;
  });
};

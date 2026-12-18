const preset = require('@expo/internal-scripts/createCompositeJestPreset')(__dirname, ['plugin']);

const srcProjects = preset.projects.filter((project) => project.rootDir == null);
for (const project of srcProjects) {
  project.setupFilesAfterEnv = [require.resolve('./jest.setup.js')];
}

module.exports = preset;

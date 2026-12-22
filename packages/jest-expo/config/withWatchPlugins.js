/** @param {import('jest').Config} [config] */
function getWatchPlugins({ projects = [] } = {}) {
  /** @type {NonNullable<import('jest').Config['watchPlugins']>} */
  const watchPlugins = [
    require.resolve('jest-watch-typeahead/filename'),
    require.resolve('jest-watch-typeahead/testname'),
  ];
  if (projects.length) {
    watchPlugins.push([
      require.resolve('jest-watch-select-projects'),
      {
        key: 'X',
        /** @this {{ _getActiveProjectsText(): string }} */
        prompt() {
          return `select which PLATFORMS to run "${this._getActiveProjectsText()}"`;
        },
      },
    ]);
  }
  return watchPlugins;
}

/**
 * @template {import('jest').Config} T
 * @param {T} config
 */
function withWatchPlugins({ watchPlugins = [], ...config }) {
  const customPlugins = getWatchPlugins(config);
  if (Array.isArray(config.projects)) {
    let projectsWantPass = false;
    config.projects = config.projects.map((project) => {
      if (project && typeof project === 'object') {
        // `watchPlugins` and `passWithNoTests` are root-only options in multi-project mode.
        // Strip them from each project to avoid Jest's validation warnings.
        const { watchPlugins, passWithNoTests, ...rest } = project;
        if (typeof passWithNoTests === 'boolean') {
          projectsWantPass ||= passWithNoTests;
        }
        return rest;
      }
      return project;
    });
    config.passWithNoTests ??= projectsWantPass;
  }
  return {
    ...config,
    watchPlugins: [...watchPlugins, ...customPlugins],
  };
}

module.exports = {
  getWatchPlugins,
  withWatchPlugins,
};

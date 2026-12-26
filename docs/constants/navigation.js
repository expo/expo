import frontmatter from 'front-matter';
import fs from 'node:fs';
import path from 'node:path';
import { URL, fileURLToPath } from 'node:url';
import { u as make } from 'unist-builder';

import { VERSIONS } from './versions.js';

const dirname = path.dirname(fileURLToPath(import.meta.url));
const PAGES_DIR = path.resolve(dirname, '../pages');

// TODO(cedric): refactor docs to get rid of the directory lists

/** Manual list of directories to categorize as "Home" */
const homeDirectories = [
  'get-started',
  'develop',
  'config-plugins',
  'debugging',
  'deploy',
  'review',
  'monitoring',
  'agents',
  'agentic-workflows',
];
/** Manual list of directories to categorize as "Learn" */
const learnDirectories = ['tutorial', 'additional-resources'];
/** Manual list of directories to categorize as "Archive" */
const archiveDirectories = ['archive'];
/** Manual list of directories to categorize as "Reference" */
const referenceDirectories = ['versions', 'technical-specs', 'more'];
/** Private preview section which isn't linked in the documentation */
const previewDirectories = ['feature-preview', 'preview'];
/** Manual list of directories to categorize as "EAS" */
const easDirectories = [
  'eas',
  'build',
  'app-signing',
  'build-reference',
  'submit',
  'eas-update',
  'eas-insights',
  'distribution',
  'custom-builds',
  'hosting',
  'billing',
  'accounts',
];

/** All other unlisted directories */
const generalDirectories = fs
  .readdirSync(PAGES_DIR, { withFileTypes: true })
  .filter(entity => entity.isDirectory())
  .map(dir => dir.name)
  .filter(
    name =>
      name !== 'api' &&
      name !== 'versions' &&
      ![
        ...homeDirectories,
        ...archiveDirectories,
        ...referenceDirectories,
        ...learnDirectories,
        ...previewDirectories,
        ...easDirectories,
      ].includes(name)
  );

// --- Navigation ---

export const home = [
  makeSection('Get started', [
    makePage('get-started/create-a-project.mdx'),
    makePage('get-started/set-up-your-environment.mdx'),
    makePage('get-started/start-developing.mdx'),
    makePage('get-started/next-steps.mdx'),
  ]),
  makeSection('AI', [
    makePage('agents/index.mdx'),
    makePage('skills.mdx'),
    makePage('mcp.mdx'),
    makeGroup(
      'AI agents',
      [
        makePage('agents/claude.mdx'),
        makePage('agents/codex.mdx'),
        makePage('agents/cursor.mdx'),
        makePage('agents/devin.mdx'),
        makePage('agents/grok-bot.mdx'),
        makePage('agents/grok.mdx'),
      ],
      {
        expanded: false,
      }
    ),
    makeGroup(
      'Agent toolkits',
      [makePage('agents/agent-device.mdx'), makePage('agents/argent.mdx')],
      {
        expanded: false,
      }
    ),
    makePage('llms.mdx'),
  ]),
  makeSection('Agentic workflows', [
    makePage('agentic-workflows/introduction.mdx'),
    makePage('agentic-workflows/setup.mdx'),
    makePage('agentic-workflows/agentic-ci.mdx'),
    makePage('agentic-workflows/issue-to-pr.mdx'),
    makePage('agentic-workflows/bug-triage.mdx'),
    makePage('agentic-workflows/qa-swarm.mdx'),
  ]),
  makeSection('Develop', [
    makePage('develop/tools.mdx'),
    makePage('develop/app-navigation.mdx'),
    makeGroup(
      'User interface',
      [
        makePage('develop/user-interface/splash-screen-and-app-icon.mdx'),
        makePage('develop/user-interface/safe-areas.mdx'),
        makePage('develop/user-interface/system-bars.mdx'),
        makePage('develop/user-interface/fonts.mdx'),
        makePage('develop/user-interface/assets.mdx'),
        makePage('develop/user-interface/color-themes.mdx'),
        makePage('develop/user-interface/animation.mdx'),
        makePage('develop/user-interface/store-data.mdx'),
        makePage('develop/user-interface/next-steps.mdx'),
      ],
      { expanded: false }
    ),
    makeGroup(
      'Development builds',
      [
        makePage('develop/development-builds/introduction.mdx'),
        makePage('develop/development-builds/use-development-builds.mdx'),
        makePage('develop/development-builds/share-with-your-team.mdx'),
        makePage('develop/development-builds/development-workflows.mdx'),
        makePage('develop/development-builds/faq.mdx'),
      ],
      { expanded: false }
    ),
    makeGroup(
      'Config plugins',
      [
        makePage('config-plugins/introduction.mdx'),
        makePage('config-plugins/plugins.mdx'),
        makePage('config-plugins/mods.mdx'),
        makePage('config-plugins/dangerous-mods.mdx'),
        makePage('config-plugins/development-for-libraries.mdx'),
        makePage('config-plugins/development-and-debugging.mdx'),
        makePage('config-plugins/patch-project.mdx'),
      ],
      { expanded: false }
    ),
    makeGroup(
      'Debugging',
      [
        makePage('debugging/errors-and-warnings.mdx'),
        makePage('debugging/runtime-issues.mdx'),
        makePage('debugging/tools.mdx'),
        makePage('debugging/devtools-plugins.mdx'),
        makePage('debugging/create-devtools-plugins.mdx'),
      ],
      { expanded: false }
    ),
    makePage('develop/database.mdx'),
    makePage('develop/authentication.mdx'),
    makePage('develop/unit-testing.mdx'),
  ]),
  makeSection('Review', [
    makePage('review/overview.mdx'),
    makePage('review/share-previews-with-your-team.mdx'),
    makePage('review/with-orbit.mdx'),
  ]),
  makeSection('Deploy', [
    makePage('deploy/build-project.mdx'),
    makePage('deploy/submit-to-app-stores.mdx'),
    makePage('deploy/app-stores-metadata.mdx'),
    makePage('deploy/send-over-the-air-updates.mdx'),
    makePage('deploy/web.mdx'),
  ]),
  makeSection('Monitor', [makePage('monitoring/services.mdx')]),
  makeSection('More', [makePage('core-concepts.mdx'), makePage('faq.mdx')]),
];

export const general = [
  makeSection('', [makePage('guides/overview.mdx')]),
  makeSection('Development process', [
    makePage('workflow/overview.mdx'),
    makePage('workflow/configuration.mdx'),
    makePage('workflow/continuous-native-generation.mdx'),
    makePage('workflow/using-libraries.mdx'),
    makePage('guides/apple-privacy.mdx'),
    makePage('guides/permissions.mdx'),
    makePage('guides/environment-variables.mdx'),
    makeGroup(
      'Linking',
      [
        makePage('linking/overview.mdx'),
        makePage('linking/into-other-apps.mdx'),
        makePage('linking/into-your-app.mdx'),
        makePage('linking/android-app-links.mdx'),
        makePage('linking/ios-universal-links.mdx'),
      ],
      {
        expanded: false,
      }
    ),
    makeGroup(
      'Write native code',
      [makePage('workflow/customizing.mdx'), makePage('guides/adopting-prebuild.mdx')],
      { expanded: false }
    ),
    makeGroup(
      'Build locally',
      [
        makePage('guides/local-app-overview.mdx'),
        makePage('guides/local-app-development.mdx'),
        makePage('guides/local-app-production.mdx'),
        makePage('guides/cache-builds-remotely.mdx'),
        makePage('guides/prebuilt-expo-modules.mdx'),
      ],
      {
        expanded: false,
      }
    ),
    makeGroup(
      'Web',
      [
        makePage('workflow/web.mdx'),
        makePage('guides/publishing-websites.mdx'),
        makePage('guides/dom-components.mdx'),
        makePage('guides/server-components.mdx'),
        makePage('guides/testing-rsc.mdx'),
        makePage('guides/progressive-web-apps.mdx'),
        makePage('guides/tailwind.mdx'),
        makePage('guides/local-https-development.mdx'),
      ],
      { expanded: false }
    ),
    makeGroup(
      'Bundling',
      [
        makePage('guides/customizing-metro.mdx'),
        makePage('guides/analyzing-bundles.mdx'),
        makePage('guides/tree-shaking.mdx'),
        makePage('guides/minify.mdx'),
        makePage('guides/why-metro.mdx'),
      ],
      { expanded: false }
    ),
    makeSection('Existing React Native apps', [
      makePage('bare/overview.mdx'),
      makePage('bare/installing-expo-modules.mdx'),
      makePage('bare/using-expo-cli.mdx'),
      makePage('bare/installing-updates.mdx'),
      makePage('bare/install-dev-builds-in-bare.mdx'),
      makePage('bare/upgrade.mdx'),
    ]),
    makeSection('Existing native apps', [
      makePage('brownfield/overview.mdx'),
      makePage('brownfield/isolated-approach.mdx'),
      makePage('brownfield/integrated-approach.mdx'),
      makePage('brownfield/lifecycle-listeners.mdx'),
    ]),
    makeGroup(
      'Reference',
      [
        makePage('guides/monorepos.mdx'),
        makePage('workflow/logging.mdx'),
        makePage('workflow/development-mode.mdx'),
        makePage('workflow/common-development-errors.mdx'),
        makePage('workflow/android-studio-emulator.mdx'),
        makePage('workflow/ios-simulator.mdx'),
        makePage('guides/new-architecture.mdx'),
        makePage('guides/react-compiler.mdx'),
      ],
      { expanded: false }
    ),
  ]),
  makeSection('Expo Router', [
    makePage('router/introduction.mdx'),
    makePage('router/installation.mdx'),
    makeGroup('Router 101', [
      makePage('router/basics/core-concepts.mdx'),
      makePage('router/basics/notation.mdx'),
      makePage('router/basics/navigation-layouts.mdx'),
      makePage('router/basics/navigation.mdx'),
      makePage('router/basics/common-navigation-patterns.mdx'),
    ]),
    makeGroup('Navigation patterns', [
      makePage('router/advanced/stack.mdx'),
      makePage('router/advanced/tabs.mdx'),
      makePage('router/advanced/native-tabs.mdx'),
      makePage('router/advanced/drawer.mdx'),
      makePage('router/advanced/authentication.mdx'),
      makePage('router/advanced/authentication-rewrites.mdx'),
      makePage('router/advanced/nesting-navigators.mdx'),
      makePage('router/advanced/modals.mdx'),
      makePage('router/advanced/web-modals.mdx'),
      makePage('router/advanced/shared-routes.mdx'),
      makePage('router/advanced/protected.mdx'),
      makePage('router/advanced/prevent-screen-removal.mdx'),
    ]),
    makeGroup('Advanced', [
      makePage('router/advanced/platform-specific-modules.mdx'),
      makePage('router/advanced/native-intent.mdx'),
      makePage('router/advanced/router-settings.mdx'),
      makePage('router/advanced/apple-handoff.mdx'),
      makePage('router/advanced/navigation-transitions.mdx'),
      makePage('router/advanced/react-activity.mdx'),
      makePage('router/advanced/custom-tabs.mdx'),
      makePage('router/advanced/custom-navigators.mdx'),
      makePage('router/advanced/stack-toolbar.mdx'),
      makePage('router/advanced/zoom-transition.mdx'),
    ]),
    makeGroup('Web', [
      makePage('router/web/api-routes.mdx'),
      makePage('router/web/data-loaders.mdx'),
      makePage('router/web/middleware.mdx'),
      makePage('router/web/server-runtime.mdx'),
      makePage('router/web/server-headers.mdx'),
      makePage('router/web/static-rendering.mdx'),
      makePage('router/web/server-rendering.mdx'),
      makePage('router/web/async-routes.mdx'),
    ]),
    makeGroup('Reference', [
      makePage('router/error-handling.mdx'),
      makePage('router/reference/url-parameters.mdx'),
      makePage('router/reference/color.mdx'),
      makePage('router/reference/sitemap.mdx'),
      makePage('router/reference/redirects.mdx'),
      makePage('router/reference/link-preview.mdx'),
      makePage('router/reference/typed-routes.mdx'),
      makePage('router/reference/screen-tracking.mdx'),
      makePage('router/reference/focus-handling.mdx'),
      makePage('router/reference/src-directory.mdx'),
      makePage('router/reference/testing.mdx'),
      makePage('router/reference/troubleshooting.mdx'),
      makePage('router/reference/reserved-paths.mdx'),
    ]),
    makeGroup('Migration', [
      makePage('router/migrate/from-react-navigation.mdx'),
      makePage('router/migrate/from-expo-webpack.mdx'),
      makePage('router/migrate/sdk-55-to-56.mdx'),
      makePage('router/migrate/sdk-57-to-58.mdx'),
    ]),
  ]),
  makeSection(
    'Expo Modules API',
    [
      makePage('modules/overview.mdx'),
      makePage('modules/get-started.mdx'),
      makeSection('Tutorials', [
        makePage('modules/native-module-tutorial.mdx'),
        makePage('modules/native-view-tutorial.mdx'),
        makePage('modules/inline-modules-tutorial.mdx'),
        makePage('modules/type-generation-tutorial.mdx'),
        makePage('modules/config-plugin-and-native-module-tutorial.mdx'),
        makePage('modules/use-standalone-expo-module-in-your-project.mdx'),
        makePage('modules/third-party-library.mdx'),
        makePage('modules/existing-library.mdx'),
        makePage('modules/additional-platform-support.mdx'),
      ]),
      makeSection('Reference', [
        makePage('modules/module-api.mdx'),
        makePage('modules/inline-modules-reference.mdx'),
        makePage('modules/type-generation-reference.mdx'),
        makePage('modules/android-lifecycle-listeners.mdx'),
        makePage('modules/appdelegate-subscribers.mdx'),
        makePage('modules/autolinking.mdx'),
        makePage('modules/shared-objects.mdx'),
        makePage('modules/module-config.mdx'),
        makePage('modules/mocking.mdx'),
        makePage('modules/design.mdx'),
      ]),
    ],
    { expanded: false }
  ),
  makeSection(
    'Expo Modules API 2.0',
    [
      makePage('modules/v2/overview.mdx'),
      makePage('modules/v2/get-started.mdx'),
      makePage('modules/v2/feature-support.mdx'),
      makeSection('Tutorials', [makePage('modules/v2/tutorials/native-module.mdx')]),
      makeSection('Reference', [
        makePage('modules/v2/reference/modules.mdx'),
        makePage('modules/v2/reference/types.mdx'),
        makePage('modules/v2/reference/shared-objects.mdx'),
        makePage('modules/v2/reference/records.mdx'),
        makePage('modules/v2/reference/unions.mdx'),
        makePage('modules/v2/reference/binary-data.mdx'),
        makePage('modules/v2/reference/events.mdx'),
        makePage('modules/v2/reference/errors.mdx'),
        makePage('modules/v2/reference/lifecycle.mdx'),
        makePage('modules/v2/reference/concurrency.mdx'),
        makePage('modules/v2/reference/cli.mdx'),
        makePage('modules/v2/reference/mocking.mdx'),
      ]),
      makeSection('Migration', [makePage('modules/v2/migrate/from-v1.mdx')]),
    ],
    { expanded: false, isBeta: true }
  ),
  makeSection('Push notifications', [
    makePage('push-notifications/overview.mdx'),
    makePage('push-notifications/what-you-need-to-know.mdx'),
    makePage('push-notifications/push-notifications-setup.mdx'),
    makePage('push-notifications/sending-notifications.mdx'),
    makePage('push-notifications/receiving-notifications.mdx'),
    makeGroup(
      'Reference',
      [
        makePage('push-notifications/fcm-credentials.mdx'),
        makePage('push-notifications/sending-notifications-custom.mdx'),
        makePage('push-notifications/faq.mdx'),
      ],
      { expanded: false }
    ),
  ]),
  makeSection('Integrations', [
    makeGroup('Analytics and error reports', [
      makePage('guides/using-analytics.mdx'),
      makePage('guides/using-sentry.mdx'),
      makePage('guides/using-bugsnag.mdx'),
      makePage('guides/using-logrocket.mdx'),
      makeGroup(
        'Using PostHog',
        [makePage('guides/using-posthog/index.mdx'), makePage('guides/using-posthog/recipes.mdx')],
        { expanded: false }
      ),
    ]),
    makeGroup('Authentication', [
      makePage('guides/using-authentication.mdx'),
      makePage('guides/using-clerk.mdx'),
      makePage('guides/facebook-authentication.mdx'),
      makePage('guides/google-authentication.mdx'),
    ]),
    makeGroup('CMS', [makePage('guides/using-a-cms.mdx')]),
    makeGroup('Database and SDKs', [
      makePage('guides/using-convex.mdx'),
      makePage('guides/using-firebase.mdx'),
      makePage('guides/using-supabase.mdx'),
    ]),
    makeGroup('Emails', [makePage('guides/using-resend.mdx')]),
    makeGroup('Feature flags', [makePage('guides/using-feature-flags.mdx')]),
    makeGroup('In-app purchases', [makePage('guides/in-app-purchases.mdx')]),
    makeGroup('Push notifications', [makePage('guides/using-push-notifications-services.mdx')]),
    makeGroup('Testing', [makePage('guides/using-e2e.mdx'), makePage('guides/using-momentic.mdx')]),
    makeGroup('Tools', [makePage('guides/using-eslint.mdx'), makePage('guides/typescript.mdx')]),
    makeGroup('TV apps', [makePage('guides/building-for-tv.mdx')]),
    makeGroup('Voice and video', [makePage('guides/using-livekit.mdx')]),
    makeGroup('Web apps', [makePage('guides/using-nextjs.mdx')]),
  ]),
  makeSection(
    'More',
    [
      makePage('workflow/upgrading-expo-sdk-walkthrough.mdx'),
      makeSection('SDK libraries migration', [
        makePage('guides/sdk-libraries-migration/media-library.mdx'),
        makePage('guides/sdk-libraries-migration/calendar.mdx'),
        makePage('guides/sdk-libraries-migration/contacts.mdx'),
      ]),
      makeSection('Assorted', [
        makePage('guides/authentication.mdx'),
        makePage('guides/using-hermes.mdx'),
        makePage('guides/ios-developer-mode.mdx'),
        makePage('guides/icons.mdx'),
        makePage('guides/localization.mdx'),
        makePage('guides/using-bun.mdx'),
        makePage('guides/editing-richtext.mdx'),
        makePage('guides/store-assets.mdx'),
        makePage('guides/local-first.mdx'),
        makePage('guides/keyboard-handling.mdx'),
        makePage('guides/controlled-components.mdx'),
      ]),
      makeSection('Troubleshooting', [
        makePage('troubleshooting/overview.mdx'),
        makePage('troubleshooting/application-has-not-been-registered.mdx'),
        makePage('troubleshooting/clear-cache-macos-linux.mdx'),
        makePage('troubleshooting/clear-cache-windows.mdx'),
        makePage('troubleshooting/windows-long-paths.mdx'),
        makePage('troubleshooting/expo-go-version-mismatch.mdx'),
        makePage('troubleshooting/expo-go-sign-in-required.mdx'),
        makePage('troubleshooting/development-server-connection.mdx'),
        makePage('troubleshooting/react-native-version-mismatch.mdx'),
        makePage('troubleshooting/proxies.mdx'),
      ]),
    ],
    { expanded: true }
  ),
  makeSection('Regulatory compliance', [
    makePage('regulatory-compliance/data-and-privacy-protection.mdx'),
    makePage('regulatory-compliance/gdpr.mdx'),
    makePage('regulatory-compliance/hipaa.mdx'),
  ]),
];

export const eas = [
  makeSection(
    '',
    [
      makePage('eas/index.mdx'),
      makePage('eas/json.mdx'),
      makePage('eas/cli.mdx'),
      makeGroup(
        'Environment variables',
        [
          makePage('eas/environment-variables/index.mdx'),
          makePage('eas/environment-variables/manage.mdx'),
          makePage('eas/environment-variables/usage.mdx'),
          makePage('eas/environment-variables/without-eas.mdx'),
          makePage('eas/environment-variables/faq.mdx'),
        ],
        { expanded: false }
      ),
    ],
    {
      expanded: true,
    }
  ),
  makeSection('Expo Workflows', [
    makePage('eas/workflows/introduction.mdx'),
    makePage('eas/workflows/get-started.mdx'),
    makePage('eas/workflows/manage-workflow-runs.mdx'),
    makePage('eas/workflows/pre-packaged-jobs.mdx'),
    makePage('eas/workflows/syntax.mdx'),
    makePage('eas/workflows/debug-with-ssh.mdx'),
    makePage('eas/workflows/reusable-workflows.mdx'),
    makePage('eas/workflows/custom-functions.mdx'),
    makePage('eas/workflows/environment.mdx'),
    makePage('eas/workflows/automating-eas-cli.mdx'),
    makePage('eas/workflows/rest-api.mdx'),
    makePage('eas/workflows/troubleshooting.mdx'),
    makePage('eas/workflows/limitations.mdx'),
    makeGroup('Examples', [
      makePage('eas/workflows/examples/introduction.mdx'),
      makePage('eas/workflows/examples/create-development-builds.mdx'),
      makePage('eas/workflows/examples/publish-preview-update.mdx'),
      makePage('eas/workflows/examples/branch-cleanup.mdx'),
      makePage('eas/workflows/examples/deploy-to-production.mdx'),
      makePage('eas/workflows/examples/e2e-tests.mdx'),
    ]),
  ]),
  makeSection('Expo Build', [
    makePage('build/introduction.mdx'),
    makePage('build/setup.mdx'),
    makePage('build/eas-json.mdx'),
    makePage('build/internal-distribution.mdx'),
    makePage('build/automate-submissions.mdx'),
    makePage('build/updates.mdx'),
    makePage('build/building-on-ci.mdx'),
    makePage('build/building-from-github.mdx'),
    makePage('build/orbit.mdx'),
    makeGroup(
      'App signing',
      [
        makePage('app-signing/app-credentials.mdx'),
        makePage('app-signing/managed-credentials.mdx'),
        makePage('app-signing/local-credentials.mdx'),
        makePage('app-signing/existing-credentials.mdx'),
        makePage('app-signing/syncing-credentials.mdx'),
        makePage('app-signing/security.mdx'),
        makePage('app-signing/apple-developer-program-roles-and-permissions.mdx'),
      ],
      { expanded: false }
    ),
    makeGroup(
      'Custom builds',
      [
        makePage('custom-builds/get-started.mdx'),
        makePage('custom-builds/schema.mdx'),
        makePage('custom-builds/functions.mdx'),
      ],
      { expanded: false }
    ),
    makeGroup(
      'Reference',
      [
        makePage('build-reference/npm-hooks.mdx'),
        makePage('build-reference/private-npm-packages.mdx'),
        makePage('build-reference/git-submodules.mdx'),
        makePage('build-reference/npm-cache-with-yarn.mdx'),
        makePage('build-reference/build-with-monorepos.mdx'),
        makePage('build-reference/apk.mdx'),
        makePage('build-reference/simulators.mdx'),
        makePage('build-reference/app-versions.mdx'),
        makePage('build-reference/troubleshooting.mdx'),
        makePage('build-reference/variants.mdx'),
        makePage('build-reference/ios-capabilities.mdx'),
        makePage('build-reference/local-builds.mdx'),
        makePage('build-reference/caching.mdx'),
        makePage('build-reference/android-builds.mdx'),
        makePage('build-reference/ios-builds.mdx'),
        makePage('build-reference/project-upload.mdx'),
        makePage('build-reference/build-configuration.mdx'),
        makePage('build-reference/infrastructure.mdx'),
        makePage('build-reference/app-extensions.mdx'),
        makePage('build-reference/easignore.mdx'),
        makePage('build-reference/npx-testflight.mdx'),
        makePage('build-reference/repack.mdx'),
        makePage('build-reference/limitations.mdx'),
      ],
      { expanded: false }
    ),
  ]),
  makeSection('Expo Submit', [
    makePage('submit/android.mdx'),
    makePage('submit/ios.mdx'),
    makePage('submit/testflight.mdx'),
    makePage('submit/android-manual.mdx'),
    makePage('submit/ios-manual.mdx'),
    makePage('submit/eas-json.mdx'),
  ]),
  makeSection('Expo Hosting', [
    makePage('eas/hosting/introduction.mdx'),
    makePage('eas/hosting/get-started.mdx'),
    makePage('eas/hosting/deployments-and-aliases.mdx'),
    makePage('eas/hosting/custom-domain.mdx'),
    makePage('eas/hosting/api-routes.mdx'),
    makePage('eas/hosting/workflows.mdx'),
    makeGroup('Reference', [
      makePage('eas/hosting/reference/caching.mdx'),
      makePage('eas/hosting/reference/responses-and-headers.mdx'),
      makePage('eas/hosting/reference/worker-runtime.mdx'),
    ]),
  ]),
  makeSection('Expo Update', [
    makePage('eas-update/introduction.mdx'),
    makePage('eas-update/getting-started.mdx'),
    makeGroup('Preview', [
      makePage('eas-update/preview.mdx'),
      makePage('eas-update/channel-surfing.mdx'),
      makePage('eas-update/override.mdx'),
      makePage('eas-update/expo-dev-client.mdx'),
      makePage('eas-update/github-actions.mdx'),
    ]),
    makeGroup('Deployment', [
      makePage('eas-update/deployment.mdx'),
      makePage('eas-update/download-updates.mdx'),
      makePage('eas-update/rollouts.mdx'),
      makePage('eas-update/rollbacks.mdx'),
      makePage('eas-update/bundle-diffing.mdx'),
      makePage('eas-update/optimize-assets.mdx'),
      makePage('eas-update/deployment-patterns.mdx'),
    ]),
    makeGroup('Concepts', [
      makePage('eas-update/how-it-works.mdx'),
      makePage('eas-update/eas-cli.mdx'),
      makePage('eas-update/runtime-versions.mdx'),
    ]),
    makeGroup('Troubleshooting', [
      makePage('eas-update/debug.mdx'),
      makePage('eas-update/error-recovery.mdx'),
    ]),
    makeGroup('Reference', [
      makePage('eas-update/code-signing.mdx'),
      makePage('eas-update/asset-selection.mdx'),
      makePage('eas-update/standalone-service.mdx'),
      makePage('eas-update/request-proxying.mdx'),
      makePage('eas-update/codepush.mdx'),
      makePage('eas-update/migrate-from-classic-updates.mdx'),
      makePage('eas-update/trace-update-id-expo-dashboard.mdx'),
      makePage('eas-update/estimate-bandwidth.mdx'),
      makePage('eas-update/integration-in-existing-native-apps.mdx'),
      makePage('eas-update/store-privacy-declarations.mdx'),
    ]),
  ]),
  makeSection('Expo Observe', [
    makePage('eas/observe/introduction.mdx'),
    makePage('eas/observe/get-started.mdx'),
    makePage('eas/observe/dashboard.mdx'),
    makePage('eas/observe/eas-cli.mdx'),
    makePage('eas/observe/ai-agents.mdx'),
    makePage('eas/observe/eas-update.mdx'),
    makePage('eas/observe/events.mdx'),
    makePage('eas/observe/traces.mdx'),
    makePage('eas/observe/errors.mdx'),
    makePage('eas/observe/feedback.mdx'),
    makePage('eas/observe/configuration.mdx'),
    makeGroup('Integrations', [
      makePage('eas/observe/integrations/expo-router.mdx'),
      makePage('eas/observe/integrations/react-navigation.mdx'),
      makePage('eas/observe/integrations/expo-image.mdx'),
      makePage('eas/observe/integrations/react-native-reanimated.mdx'),
      makePage('eas/observe/integrations/expo-updates.mdx'),
      makePage('eas/observe/integrations/third-party.mdx'),
    ]),
    makeGroup('Reference', [
      makePage('eas/observe/reference/metrics.mdx'),
      makePage('eas/observe/reference/client-id.mdx'),
      makePage('eas/observe/reference/store-privacy-declarations.mdx'),
      makePage('eas/observe/reference/troubleshooting.mdx'),
    ]),
  ]),
  makeSection('Expo Simulators', [
    makePage('eas/simulators/introduction.mdx'),
    makePage('eas/simulators/get-started.mdx'),
    makeGroup(
      'How-to',
      [
        makePage('eas/simulators/how-to/start-a-session.mdx'),
        makePage('eas/simulators/how-to/install-your-app.mdx'),
        makePage('eas/simulators/how-to/drive-the-device.mdx'),
        makePage('eas/simulators/how-to/control-with-eas-cli.mdx'),
        makePage('eas/simulators/how-to/iterate-on-your-code.mdx'),
        makePage('eas/simulators/how-to/capture-evidence.mdx'),
        makePage('eas/simulators/how-to/organize-sessions.mdx'),
        makePage('eas/simulators/how-to/verify-a-change-with-an-agent.mdx'),
        makePage('eas/simulators/how-to/work-without-a-mac.mdx'),
        makePage('eas/simulators/how-to/review-a-pull-request.mdx'),
        makePage('eas/simulators/how-to/run-in-ci.mdx'),
        makePage('eas/simulators/how-to/hand-off-a-session.mdx'),
        makePage('eas/simulators/how-to/embed-a-session.mdx'),
      ],
      { expanded: false }
    ),
    makeGroup(
      'Works with',
      [
        makePage('eas/simulators/works-with/overview.mdx'),
        makePage('eas/simulators/works-with/expo-and-react-native.mdx'),
        makePage('eas/simulators/works-with/expo-go.mdx'),
        makePage('eas/simulators/works-with/native-ios-and-android.mdx'),
        makePage('eas/simulators/works-with/flutter.mdx'),
        makePage('eas/simulators/works-with/unity-and-hybrid.mdx'),
        makePage('eas/simulators/works-with/appium.mdx'),
        makePage('eas/simulators/works-with/maestro.mdx'),
      ],
      { expanded: false }
    ),
    makeGroup(
      'Reference',
      [
        makePage('eas/simulators/reference/session-types.mdx'),
        makePage('eas/simulators/reference/cli.mdx'),
        makePage('eas/simulators/reference/rest-api.mdx'),
        makePage('eas/simulators/reference/devices.mdx'),
        makePage('eas/simulators/reference/usage-and-billing.mdx'),
        makePage('eas/simulators/reference/security-and-data.mdx'),
      ],
      { expanded: false }
    ),
    makeGroup(
      'How it works',
      [
        makePage('eas/simulators/how-it-works/sessions.mdx'),
        makePage('eas/simulators/how-it-works/security-model.mdx'),
        makePage('eas/simulators/how-it-works/network-inspection.mdx'),
        makePage('eas/simulators/how-it-works/builds-and-bundles.mdx'),
        makePage('eas/simulators/how-it-works/agent-targeting.mdx'),
        makePage('eas/simulators/how-it-works/devices-compared.mdx'),
        makePage('eas/simulators/how-it-works/session-lifetime.mdx'),
      ],
      { expanded: false }
    ),
    makePage('eas/simulators/troubleshooting.mdx'),
    makePage('eas/simulators/limitations.mdx'),
  ]),
  makeSection('Expo Metadata', [
    makePage('eas/metadata/index.mdx'),
    makePage('eas/metadata/getting-started.mdx'),
    makeGroup(
      'Reference',
      [makePage('eas/metadata/config.mdx'), makePage('eas/metadata/schema.mdx')],
      { expanded: false }
    ),
  ]),
  makeSection('Expo Insights', [
    makePage('eas-insights/introduction.mdx'),
    makePage('eas-insights/app-usage.mdx'),
    makePage('eas-insights/workflows.mdx'),
    makePage('eas-insights/maestro.mdx'),
    makePage('eas-insights/eas-cli.mdx'),
  ]),
  makeSection('Distribution', [
    makePage('distribution/introduction.mdx'),
    makePage('distribution/app-stores.mdx'),
    makePage('distribution/app-transfers.mdx'),
    makePage('distribution/app-size.mdx'),
  ]),
  makeSection('Reference', [
    makePage('eas-to-expo.mdx'),
    makePage('eas/webhooks.mdx'),
    makePage('eas/protected-resources.mdx'),
    makeSection('Expo accounts', [
      makePage('accounts/account-types.mdx'),
      makePage('accounts/two-factor.mdx'),
      makePage('accounts/programmatic-access.mdx'),
      makePage('accounts/sso.mdx'),
      makePage('accounts/audit-logs.mdx'),
    ]),
    makeSection('Billing', [
      makePage('billing/overview.mdx'),
      makePage('billing/plans.mdx'),
      makePage('billing/manage.mdx'),
      makePage('billing/invoices-and-receipts.mdx'),
      makePage('billing/usage-based-pricing.mdx'),
      makePage('billing/faq.mdx'),
    ]),
  ]),
];

export const learn = [
  makeSection('', [makePage('tutorial/overview.mdx')]),
  makeSection(
    'Expo tutorial',
    [
      makePage('tutorial/introduction.mdx'),
      makePage('tutorial/create-your-first-app.mdx'),
      makePage('tutorial/add-navigation.mdx'),
      makePage('tutorial/build-a-screen.mdx'),
      makePage('tutorial/image-picker.mdx'),
      makePage('tutorial/create-a-modal.mdx'),
      makePage('tutorial/gestures.mdx'),
      makePage('tutorial/screenshot.mdx'),
      makePage('tutorial/configuration.mdx'),
      makePage('tutorial/follow-up.mdx'),
    ],
    { expanded: true }
  ),
  makeSection(
    'Build with AI tutorial',
    [
      makePage('tutorial/build-with-ai/introduction.mdx'),
      makePage('tutorial/build-with-ai/set-up-your-tools.mdx'),
      makePage('tutorial/build-with-ai/create-your-first-app.mdx'),
      makePage('tutorial/build-with-ai/build-the-home-screen.mdx'),
      makePage('tutorial/build-with-ai/add-stickers.mdx'),
      makePage('tutorial/build-with-ai/save-your-creation.mdx'),
      makePage('tutorial/build-with-ai/finishing-touches.mdx'),
    ],
    { expanded: true }
  ),
  makeSection(
    'Expo Services tutorial',
    [
      makePage('tutorial/eas/introduction.mdx'),
      makePage('tutorial/eas/configure-development-build.mdx'),
      makePage('tutorial/eas/android-development-build.mdx'),
      makePage('tutorial/eas/ios-development-build-for-simulators.mdx'),
      makePage('tutorial/eas/ios-development-build-for-devices.mdx'),
      makePage('tutorial/eas/multiple-app-variants.mdx'),
      makePage('tutorial/eas/internal-distribution-builds.mdx'),
      makePage('tutorial/eas/manage-app-versions.mdx'),
      makePage('tutorial/eas/android-production-build.mdx'),
      makePage('tutorial/eas/ios-production-build.mdx'),
      makePage('tutorial/eas/team-development.mdx'),
      makePage('tutorial/eas/using-github.mdx'),
      makePage('tutorial/eas/next-steps.mdx'),
    ],
    { expanded: true }
  ),
  makeSection(
    'CI/CD tutorial',
    [
      makePage('tutorial/cicd/introduction.mdx'),
      makePage('tutorial/cicd/first-workflow.mdx'),
      makePage('tutorial/cicd/development-builds.mdx'),
      makePage('tutorial/cicd/preview-builds.mdx'),
      makePage('tutorial/cicd/e2e-tests.mdx'),
      makePage('tutorial/cicd/production.mdx'),
      makePage('tutorial/cicd/tag-based-releases.mdx'),
      makePage('tutorial/cicd/web-deployments.mdx'),
      makePage('tutorial/cicd/next-steps.mdx'),
    ],
    { expanded: true }
  ),
  makeSection('More', [makePage('additional-resources/index.mdx')]),
];

const preview = [
  makeSection('Preview', [
    makePage('preview/introduction.mdx'),
    makeGroup(
      'Agent Sessions',
      [
        makePage('preview/agent-sessions/introduction.mdx'),
        makePage('preview/agent-sessions/get-started.mdx'),
        makePage('preview/agent-sessions/agent-job-reference.mdx'),
        makePage('preview/agent-sessions/budgets.mdx'),
        makePage('preview/agent-sessions/permissions-and-security.mdx'),
        makePage('preview/agent-sessions/mcp-tools.mdx'),
        makePage('preview/agent-sessions/sandboxes-and-results.mdx'),
        makeGroup(
          'Examples',
          [
            makePage('preview/agent-sessions/examples/test-pull-request-changes.mdx'),
            makePage('preview/agent-sessions/examples/observe-error-to-fix.mdx'),
            makePage('preview/agent-sessions/examples/reproduce-and-verify-an-issue.mdx'),
          ],
          { expanded: false }
        ),
      ],
      { expanded: true }
    ),
  ]),
];

const archive = [
  makeSection('More', [
    makePage('archive/publishing-websites-webpack.mdx'),
    makePage('archive/customizing-webpack.mdx'),
    makePage('archive/e2e-tests.mdx'),
    makePage('archive/configuring-js-engines.mdx'),
  ]),
];

const featurePreview = [];

const versionsReference = VERSIONS.reduce(
  (all, version) => ({
    ...all,
    [version]: [
      makeSection('Configuration files', pagesFromDir(`versions/${version}/config`), {
        expanded: true,
      }),
      ...(fs.existsSync(path.resolve(PAGES_DIR, `versions/${version}/sdk/router`))
        ? [
            makeSection('Expo Router', pagesFromDir(`versions/${version}/sdk/router`), {
              expanded: true,
              hideIcon: true,
            }),
          ]
        : []),
      ...(fs.existsSync(path.resolve(PAGES_DIR, `versions/${version}/sdk/ui`))
        ? [
            makeSection('Expo UI', pagesFromDir(`versions/${version}/sdk/ui`), {
              expanded: true,
              hideIcon: true,
            }),
          ]
        : []),
      makeSection(
        'Expo SDK',
        shiftEntryToFront(
          pagesFromDir(`versions/${version}/sdk`).filter(
            entry => !entry.inExpoGo && !['Router', 'UI'].includes(entry.name)
          ),
          entry => entry.name === 'Expo'
        ),
        { expanded: true }
      ),
      makeSection(
        'Third-party libraries',
        shiftEntryToFront(
          pagesFromDir(`versions/${version}/sdk`).filter(entry => entry.inExpoGo),
          entry => entry.name === 'Overview'
        ),
        { expanded: true }
      ),
      makeSection('Technical specs', [
        makePage('technical-specs/expo-updates-1.mdx'),
        makePage('technical-specs/expo-sfv-0.mdx'),
      ]),
      makeSection(
        'More',
        [
          makePage('more/expo-cli.mdx'),
          makePage('more/create-expo.mdx'),
          makePage('more/create-expo-module.mdx'),
          makePage('more/qr-codes.mdx'),
          makePage('more/release-statuses.mdx'),
          makePage('more/glossary-of-terms.mdx'),
        ],
        {
          expanded: true,
        }
      ),
      makeSection(
        'React Native',
        [
          make('page', {
            href: 'https://reactnative.dev/docs/components-and-apis',
            sidebarTitle: 'Visit documentation',
          }),
        ],
        { expanded: true }
      ),
    ],
  }),
  {}
);

export const reference = { ...versionsReference, latest: versionsReference['latest'] };

export default {
  home,
  general,
  eas,
  learn,
  preview,
  archive,
  featurePreview,
  reference,
  generalDirectories,
  previewDirectories,
  referenceDirectories,
  archiveDirectories,
  homeDirectories,
  learnDirectories,
  easDirectories,
};

// --- MDX methods ---

function makeSection(name, children = [], props = {}) {
  if (children.length === 0) {
    return null;
  }
  return make('section', { name, expanded: false, ...props }, children);
}

function makeGroup(name, children = [], props = {}) {
  return make('group', { name, ...props }, children);
}

/**
 * Parse the MDX page and extract the frontmatter/yaml page information.
 * It will only look for the frontmatter/yaml block in the root nodes.
 * This requires the `remark-frontmatter` MDX plugin.
 *
 * @param {string} file
 */
function makePage(file) {
  const filePath = path.resolve(PAGES_DIR, file);
  const contents = fs.readFileSync(filePath, 'utf-8');
  const url = pageUrl(filePath);
  const data = frontmatter(contents).attributes;

  if (!data) {
    console.error('Page YAML block is unreadable:', file);
  } else if (!data.title) {
    console.error('Page does not have a `title`:', file);
    data.title = '';
  }

  const isIndex = path.basename(file, path.extname(file)) === 'index';

  const result = {
    // TODO(cedric): refactor name into title
    name: data.sidebar_title ?? data.title,
    // TODO(cedric): refactor href into url
    href: url,
    isIndex, // If the page is index from a directory, it will be listed at first
    isNew: data.isNew ?? undefined,
    isAlpha: data.isAlpha ?? undefined,
    isBeta: data.isBeta ?? undefined,
    isPreview: data.isPreview ?? undefined,
    isDeprecated: data.isDeprecated ?? undefined,
    inExpoGo: data.inExpoGo ?? undefined,
    hasVideoLink: data.hasVideoLink ?? undefined,
    sidebarOrder: data.sidebar_order ?? undefined,
  };
  // TODO(cedric): refactor sidebarTitle into metadata
  if (data.sidebar_title) {
    result.sidebarTitle = data.sidebar_title;
  }
  // TODO(cedric): refactor hidden into `isHidden` and move it to metadata
  if (data.hidden) {
    result.hidden = data.hidden;
  }
  return make('page', result);
}

// --- Other helpers ---

/**
 * Load all pages from a single directory.
 */
function pagesFromDir(dir) {
  const dirPath = path.resolve(PAGES_DIR, dir);
  const entities = fs.readdirSync(dirPath, { withFileTypes: true });

  const files = entities
    .filter(entity => entity.isFile() && entity.name !== 'metadata.json')
    .map(file => makePage(path.join(dir, file.name)));

  const folders = entities
    .filter(entity => entity.isDirectory())
    .map(folder => {
      const folderPages = pagesFromDir(path.join(dir, folder.name));
      const sortedFolderPages = folderPages.sort(compareSidebarEntries);

      if (folderPages.length === 0) {
        return null;
      }

      const metaJsonPath = path.join(dirPath, folder.name, 'metadata.json');
      let sidebarTitle = folder.name.toUpperCase();
      let expanded = true;
      let sidebarOrder;

      if (fs.existsSync(metaJsonPath)) {
        try {
          const metaContent = fs.readFileSync(metaJsonPath, 'utf-8');
          const meta = JSON.parse(metaContent);
          if (meta.sidebarTitle) {
            sidebarTitle = meta.sidebarTitle;
          }
          if (typeof meta.expanded === 'boolean') {
            expanded = meta.expanded;
          }
          if (typeof meta.order === 'number') {
            sidebarOrder = meta.order;
          }
        } catch (error) {
          // fallback to default behavior
          console.warn(`Invalid metadata.json in ${metaJsonPath}:`, error.message);
        }
      }

      return makeGroup(sidebarTitle, sortedFolderPages, { expanded, sidebarOrder });
    })
    .filter(Boolean);

  return [...files, ...folders].sort(compareSidebarEntries);
}

/**
 * Orders one level of the sidebar: the index page first, then by explicit order, then
 * alphabetically by sidebar title.
 *
 * The order is a weight, from a folder's `metadata.json` or a page's `sidebar_order`
 * frontmatter, and defaults to 0. A negative weight sorts above the alphabetical run and
 * a positive one below it, so a page can be pinned to either end of its group.
 */
function compareSidebarEntries(a, b) {
  if (a.isIndex !== b.isIndex) {
    return a.isIndex ? -1 : 1;
  }

  const aOrder = a.sidebarOrder ?? 0;
  const bOrder = b.sidebarOrder ?? 0;
  if (aOrder !== bOrder) {
    return aOrder - bOrder;
  }

  return a.name.localeCompare(b.name);
}

/**
 * Create the page url using the absolute file path.
 * This parses the URL, relatively from PAGES_DIR.
 * It also strips the file extension, and name if its `index`.
 * These urls are pathnames, without trailing slashes.
 */
function pageUrl(file) {
  const filePath = path.parse(file);
  const { pathname } = new URL(path.relative(PAGES_DIR, file), 'https://docs.expo.dev');
  return pathname
    .replace(filePath.base, filePath.name === 'index' ? '' : filePath.name)
    .replace(/\/$/, '');
}

function shiftEntryToFront(array, findFunction) {
  return [...array.filter(findFunction), ...array.filter(item => !findFunction(item))];
}

import versions from '~/public/static/constants/versions.json' with { type: 'json' };

export function getRedirectPath(redirectPath: string): string {
  // Collapse leading slashes so the path can't become a protocol-relative
  // URL when assigned to window.location.href downstream.
  redirectPath = redirectPath.replace(/^\/+/, '/');

  // index.html is no longer a thing in our docs. Anchor to end of string so
  // a repeated segment (e.g. /index.html/x/index.html) can't strip the first
  // occurrence and leave a protocol-relative `//x/...` path behind.
  if (pathIncludesIndexHtml(redirectPath)) {
    redirectPath = redirectPath.replace(/index\.html$/, '');
  }

  // Remove the .html extension if it is included in the path
  if (pathIncludesHtmlExtension(redirectPath)) {
    redirectPath = redirectPath.replace(/\.html$/, '');
  }

  // Unsure why this is happening, but sometimes URLs end up with /null in
  // the last path part
  // https://docs.expo.dev/versions/latest/sdk/overview/null
  if (endsInNull(redirectPath)) {
    redirectPath = redirectPath.replace(/null$/, '');
  }

  // Add a trailing slash if there is not one
  if (!redirectPath.endsWith('/')) {
    redirectPath = `${redirectPath}/`;
  }

  // A list of pages we know are renamed and can redirect
  if (RENAMED_PAGES[redirectPath]) {
    return RENAMED_PAGES[redirectPath];
  }

  // Catch any unversioned paths which are also renamed
  if (isVersionedPath(redirectPath)) {
    const unversionedPath = removeVersionFromPath(redirectPath);
    if (RENAMED_PAGES[unversionedPath]) {
      return RENAMED_PAGES[unversionedPath];
    }
  }

  // Catch path-prefix renames that the static `_redirects` rules also handle
  // at the Cloudflare edge. This branch backstops in-app Next.js client
  // navigation (e.g. an MDX link to a stale path), which never round-trips
  // through the edge and would otherwise hit the 404 page.
  for (const { pattern, replacement } of WILDCARD_RENAMES) {
    if (pattern.test(redirectPath)) {
      return redirectPath.replace(pattern, replacement);
    }
  }

  // Check if the version is documented, replace it with latest if not
  if (!isVersionDocumented(redirectPath)) {
    redirectPath = replaceVersionWithLatest(redirectPath);
  }

  // Remove versioning from path if this section is no longer versioned
  if (isVersionedPath(redirectPath) && !pathRequiresVersioning(redirectPath)) {
    redirectPath = removeVersionFromPath(redirectPath);
  }

  // Catch any redirects to sdk paths without versions and send to the latest version
  if (redirectPath.startsWith('/sdk')) {
    const hasDestination = !/^\/sdk\/?$/.test(redirectPath);
    if (hasDestination) {
      redirectPath = `/versions/latest${redirectPath}`;
    } else {
      redirectPath = `/versions/latest`;
    }
  }

  // If a page is missing for react-native paths we redirect to react-native docs
  if (/\/versions\/.*\/react-native\//.test(redirectPath)) {
    const pathParts = redirectPath.split('/');
    const page = pathParts.at(-2);
    redirectPath = `https://reactnative.dev/docs/${page}`;
  }

  // Remove version from path if the version is still supported, to redirect to the root
  if (isVersionedPath(redirectPath) && isVersionDocumented(redirectPath)) {
    redirectPath = `/versions/${getVersionFromPath(redirectPath)}/`;
  }

  return redirectPath;
}

function getVersionFromPath(path: string) {
  const pathParts = path.split(/\//);
  // eg: ["", "versions", "v32.0.0", ""]
  return pathParts[2];
}

// Filter unversioned and latest out, so we end up with v34, etc.
const supportedVersions = new Set(versions.VERSIONS.filter(v => v.match(/^v/)));

// Return true if the version is still included in documentation
function isVersionDocumented(path: string) {
  return supportedVersions.has(getVersionFromPath(path));
}

function pathIncludesHtmlExtension(path: string) {
  return !!path.endsWith('.html');
}

function pathIncludesIndexHtml(path: string) {
  return !!path.endsWith('index.html');
}

const VERSION_PART_PATTERN = `(latest|unversioned|v\\d+\\.\\d+.\\d+)`;
const VERSIONED_PATH_PATTERN = `^\\/versions\\/${VERSION_PART_PATTERN}`;
const SDK_PATH_PATTERN = `${VERSIONED_PATH_PATTERN}/sdk`;
const REACT_NATIVE_PATH_PATTERN = `${VERSIONED_PATH_PATTERN}/react-native`;

// Check if path is valid (matches /versions/some-valid-version-here/)
function isVersionedPath(path: string) {
  return new RegExp(VERSIONED_PATH_PATTERN).test(path);
}

// Replace an unsupported SDK version with latest
function replaceVersionWithLatest(path: string) {
  return path.replace(new RegExp(VERSION_PART_PATTERN), 'latest');
}

/**
 * Determine if the path requires versioning, if not we can remove the versioned prefix from the path.
 * The following paths require versioning:
 *   - `/versions/<version>/sdk/**`, pages within the Expo SDK docs.
 *   - `/versions/<version>/react-native/**`, pages within the React Native API docs.
 *   - `/versions/<version>/`, the index of a specific Expo SDK version.
 * All other paths shouldn't require versioning, some of them are:
 *   - `/versions/<version>/workflow/expo-cli/, moved outside versioned folders.
 *   - `/versions/<version>/guides/assets/, moved outside versioned folders.
 */
function pathRequiresVersioning(path: string) {
  const isExpoSdkPage = path.match(new RegExp(SDK_PATH_PATTERN));
  const isExpoSdkIndexPage = path.match(new RegExp(VERSIONED_PATH_PATTERN + '/$'));
  const isReactNativeApiPage = path.match(new RegExp(REACT_NATIVE_PATH_PATTERN));

  return isExpoSdkIndexPage ?? isExpoSdkPage ?? isReactNativeApiPage;
}

function removeVersionFromPath(path: string) {
  return path.replace(new RegExp(VERSIONED_PATH_PATTERN), '');
}

// Not sure why this happens but sometimes the URL ends in /null
function endsInNull(path: string) {
  return path.endsWith('/null');
}

const WILDCARD_RENAMES: { pattern: RegExp; replacement: string }[] = [
  { pattern: /^\/eas\/build\/(.*)$/, replacement: '/build/$1' },
  { pattern: /^\/eas\/submit\/(.*)$/, replacement: '/submit/$1' },
  { pattern: /^\/eas\/update\/(.*)$/, replacement: '/eas-update/$1' },
  { pattern: /^\/eas\/insights\/(.*)$/, replacement: '/eas-insights/$1' },
  { pattern: /^\/preview\/eas-simulator\/(.*)$/, replacement: '/eas/simulators/$1' },
  { pattern: /^\/preview\/simulators\/(.*)$/, replacement: '/eas/simulators/$1' },
];

// Simple remapping of renamed pages, similar to public/_redirects but in some cases,
// for reasons I'm not totally clear on, those redirects do not work
const RENAMED_PAGES: Record<string, string> = {
  // Redirects after creating Home pages and route
  '/next-steps/additional-resources/': '/additional-resources/',
  '/get-started/create-a-new-app/': '/get-started/create-a-project',
  '/guides/config-plugins/': '/config-plugins/introduction/',
  '/workflow/debugging/': '/debugging/runtime-issues/',
  '/introduction/why-not-expo/': '/faq/',
  '/next-steps/community/': '/',
  '/workflow/expo-go/': '/get-started/set-up-your-environment/',
  '/guides/splash-screens/': '/develop/user-interface/splash-screen/',
  '/guides/app-icons/': '/develop/user-interface/app-icons/',
  '/guides/color-schemes/': '/develop/user-interface/color-themes/',
  '/development/introduction/': '/develop/development-builds/introduction/',
  '/develop/development-builds/create-a-build/':
    '/develop/development-builds/introduction/?buildenv=build-with-expo-services#how-would-you-like-to-build-your-development-build',
  '/develop/development-builds/expo-go-to-dev-build/':
    '/develop/development-builds/introduction/#build-locally',
  '/develop/development-builds/next-steps/': '/develop/development-builds/faq/',
  '/development/create-development-builds/':
    '/develop/development-builds/introduction/?buildenv=build-with-expo-services#how-would-you-like-to-build-your-development-build',
  '/development/use-development-builds/': '/develop/development-builds/use-development-builds/',
  '/development/development-workflows/': '/develop/development-builds/development-workflows/',
  '/workflow/expo-cli/': '/more/expo-cli/',
  '/versions/latest/workflow/expo-cli/': '/more/expo-cli/',
  '/debugging/': '/debugging/runtime-issues/',
  '/debugging/runtime-issue/': '/debugging/runtime-issues/',
  '/guides/testing-with-jest/': '/develop/unit-testing/',
  '/develop/development-builds/installation/':
    '/develop/development-builds/introduction/?buildenv=build-with-expo-services#how-would-you-like-to-build-your-development-build',
  '/develop/development-builds/parallel-installation': '/build-reference/variants/',

  // MCP server moved out of the EAS section to the top-level /mcp route
  '/eas/ai/mcp/': '/mcp/',

  // Picker replaced by SegmentedButton
  '/versions/latest/sdk/ui/jetpack-compose/picker/':
    '/versions/latest/sdk/ui/jetpack-compose/segmentedbutton/',
  '/versions/unversioned/sdk/ui/jetpack-compose/picker/':
    '/versions/unversioned/sdk/ui/jetpack-compose/segmentedbutton/',
  '/versions/v55.0.0/sdk/ui/jetpack-compose/picker/':
    '/versions/v55.0.0/sdk/ui/jetpack-compose/segmentedbutton/',

  // TextInput renamed to TextField
  '/versions/latest/sdk/ui/jetpack-compose/textinput/':
    '/versions/latest/sdk/ui/jetpack-compose/textfield/',
  '/versions/unversioned/sdk/ui/jetpack-compose/textinput/':
    '/versions/unversioned/sdk/ui/jetpack-compose/textfield/',
  '/versions/v55.0.0/sdk/ui/jetpack-compose/textinput/':
    '/versions/v55.0.0/sdk/ui/jetpack-compose/textfield/',

  // Expo UI guides merged into the versioned reference
  '/guides/expo-ui-swift-ui/': '/versions/latest/sdk/ui/swift-ui/',
  '/guides/expo-ui-swift-ui/extending/': '/versions/latest/sdk/ui/swift-ui/extending/',
  '/guides/expo-ui-jetpack-compose/extending/':
    '/versions/latest/sdk/ui/jetpack-compose/extending/',

  // Old redirects
  '/versions/latest/sdk/': '/versions/latest/',
  '/versions/latest/sdk/overview/': '/versions/latest/',
  '/guides/building-standalone-apps/': '/build/setup/',
  '/distribution/building-standalone-apps/': '/build/setup/',
  '/guides/genymotion/': '/workflow/android-studio-emulator/',
  '/workflow/create-react-native-app/': '/more/glossary-of-terms/#create-react-native-app',

  // Development builds redirects
  '/development/build/':
    '/develop/development-builds/introduction/?buildenv=build-with-expo-services#how-would-you-like-to-build-your-development-build',
  '/development/getting-started/':
    '/develop/development-builds/introduction/?buildenv=build-with-expo-services#how-would-you-like-to-build-your-development-build',
  '/development/troubleshooting/': '/develop/development-builds/introduction/',
  '/development/upgrading/': '/develop/development-builds/introduction/',
  '/development/extensions/': '/develop/development-builds/development-workflows/',
  '/development/develop-your-project': '/develop/development-builds/use-development-builds/',

  // Consolidate workflow page
  '/bare/customizing/': '/workflow/customizing/',

  // Lots of old links pointing to guides when they have moved elsewhere
  '/guides/configuration/': '/workflow/configuration/',
  '/guides/up-and-running/': '/get-started/create-a-project/',
  '/guides/debugging/': '/debugging/runtime-issues/',
  '/guides/logging/': '/workflow/logging/',
  '/introduction/troubleshooting-proxies/': '/guides/troubleshooting-proxies/',
  '/introduction/running-in-the-browser/': '/guides/running-in-the-browser/',
  '/guides/using-electron/':
    'https://dev.to/evanbacon/making-desktop-apps-with-electron-react-native-and-expo-5e36',

  // Changes from redoing the getting started workflow, SDK35+
  '/workflow/up-and-running/': '/get-started/create-a-project/',
  '/introduction/already-used-react-native/':
    '/faq/#what-is-the-difference-between-expo-and-react-native',
  '/introduction/community/': '/next-steps/community/',
  '/introduction/installation/': '/get-started/create-a-project/',
  '/versions/latest/overview/': '/versions/latest/',
  '/versions/latest/introduction/installation/': '/get-started/create-a-project/',
  '/workflow/exploring-managed-workflow/': '/tutorial/introduction/',
  '/introduction/walkthrough/': '/tutorial/introduction/',

  // Redirects and rewrites guide was consolidated into the reference page
  '/router/advanced/redirects/': '/router/reference/redirects/',

  // Redirects after Expo Router docs reorganization from Home to Guides
  '/routing/next-steps/': '/router/introduction/',
  '/routing/introduction/': '/router/introduction/',
  '/routing/installation/': '/router/installation/',
  '/routing/create-pages/': '/router/create-pages/',
  '/routing/navigating-pages/': '/router/navigating-pages/',
  '/routing/layouts/': '/router/basics/navigation-layouts/',
  '/routing/appearance/': '/router/introduction/',
  '/routing/error-handling/': '/router/error-handling/',

  // Errors and debugging is better suited for getting started than tutorial
  '/tutorial/errors/': '/debugging/errors-and-warnings/',

  // Redirects based on Next 9 upgrade (09/11/2020)
  '/api/': '/versions/latest/',

  // Redirect to expand Expo Accounts and permissions
  '/guides/account-permissions/': '/accounts/account-types/',

  // Redirects based on Sentry reports
  '/next-steps/installation/': '/get-started/create-a-project/',
  '/guides/push-notifications/': '/push-notifications/overview/',
  '/push-notifications/': '/push-notifications/overview/',
  '/build-reference/how-tos/': '/build-reference/private-npm-packages/',
  '/get-started/': '/get-started/create-a-project/',
  '/workflow/snack/': '/more/glossary-of-terms/#snack',
  '/eas/submit/': '/deploy/submit-to-app-stores/',
  '/submit/introduction/': '/deploy/submit-to-app-stores/',
  '/development/tools/expo-dev-client/': '/develop/development-builds/introduction/',
  '/develop/user-interface/custom-fonts/': '/develop/user-interface/fonts/#add-a-custom-font',
  '/accounts/teams-and-accounts/': '/accounts/account-types/',
  '/push-notifications/fcm/': '/push-notifications/sending-notifications-custom/',

  // Renaming a submit section
  '/submit/submit-ios': '/submit/ios/',
  '/submit/submit-android': '/submit/android/',

  // Fundamentals had too many things
  '/workflow/linking/': '/linking/overview/',
  '/workflow/how-expo-works/': '/faq/#what-is-the-difference-between-expo-and-react-native',
  '/guides/how-expo-works/': '/faq/#what-is-the-difference-between-expo-and-react-native',

  // Permissions API is moved to guide
  '/versions/latest/sdk/permissions/': '/guides/permissions/',

  // Random API replaced with Crypto
  '/versions/latest/sdk/random/': '/versions/latest/sdk/crypto/',

  // Redirect bare guides to unified workflow guides
  '/bare/using-libraries/': '/workflow/using-libraries/',
  '/bare/exploring-bare-workflow/': '/bare/overview/',
  '/bare/existing-apps/': '/bare/installing-expo-modules/',
  '/bare/installing-unimodules/': '/bare/installing-expo-modules/',
  '/bare/using-web/': '/workflow/web/',
  '/guides/running-in-the-browser/': '/workflow/web/',
  '/bare/unimodules-full-list/': '/bare/overview/',
  '/bare/updating-your-app/': '/eas-update/getting-started/',

  // Consolidate distribution
  '/distribution/security/': '/app-signing/security/',

  // Redirects for removed/archived pages or guides
  '/submit/classic-builds/': '/deploy/submit-to-app-stores/',
  '/technical-specs/expo-updates-0/': '/technical-specs/expo-updates-1/',
  '/technical-specs/latest/': '/technical-specs/expo-updates-1/',
  '/push-notifications/using-fcm/': '/push-notifications/push-notifications-setup/',
  '/workflow/already-used-react-native/': '/workflow/overview/',
  '/development/installation/':
    '/develop/development-builds/introduction/?buildenv=build-with-expo-services#how-would-you-like-to-build-your-development-build',
  '/guides/routing-and-navigation/': '/routing/introduction/',
  '/build-reference/custom-build-config/': '/custom-builds/get-started/',
  '/eas-update/migrate-codepush-to-eas-update/': '/eas-update/codepush/',
  '/guides/testing-on-devices': '/build/internal-distribution/',
  '/bare/hello-world/': '/bare/overview/',
  '/guides/errors/': '/debugging/runtime-issues/',
  '/guides/using-graphql/': '/guides/overview/',
  '/guides/using-styled-components/': '/guides/overview/',
  '/build/automating-submissions/': '/build/automate-submissions/',
  '/workflow/run-on-device/': '/build/internal-distribution/',
  '/guides/': '/guides/overview/',
  '/archive/workflow/customizing/': '/workflow/customizing/',
  '/versions/latest/sdk/in-app-purchases/': '/guides/in-app-purchases/',
  '/guides/web-performance/': '/guides/analyzing-bundles/',
  '/guides/assets/': '/develop/user-interface/assets/',
  '/router/reference/search-parameters/': '/router/reference/url-parameters/',

  // Classic updates moved to archive
  '/guides/configuring-ota-updates/': '/archive/classic-updates/getting-started/',
  '/guides/configuring-updates/': '/archive/classic-updates/getting-started/',
  '/eas-update/bare-react-native/': '/eas-update/getting-started/',
  '/classic/building-standalone-apps/': '/build/setup/',
  '/classic/turtle-cli/': '/build/setup/',
  '/archive/classic-updates/getting-started/': '/eas-update/getting-started/',
  '/archive/classic-updates/building-standalone-apps/': '/build/setup/',

  // Redirects for removed API docs based on Sentry
  '/versions/latest/sdk/facebook/': '/guides/authentication/',
  '/versions/latest/sdk/taskmanager/': '/versions/latest/sdk/task-manager/',
  '/versions/latest/sdk/videothumbnails/': '/versions/v58.0.0/sdk/video-thumbnails/',
  '/versions/latest/sdk/video-thumbnails/': '/versions/v58.0.0/sdk/video-thumbnails/',
  '/versions/latest/sdk/appearance/': '/versions/latest/react-native/appearance/',
  '/versions/latest/sdk/app-loading/': '/versions/latest/sdk/splash-screen/',
  '/versions/latest/sdk/app-auth/': '/guides/authentication/',
  '/versions/latest/sdk/google-sign-in/': '/guides/authentication/',
  '/versions/latest/sdk/branch/':
    'https://github.com/expo/config-plugins/tree/main/packages/react-native-branch',
  '/versions/latest/sdk/appstate/': '/versions/latest/react-native/appstate/',
  '/versions/latest/sdk/google/': '/guides/authentication/',
  '/versions/latest/sdk/firebase-core/': '/guides/using-firebase/',
  '/versions/latest/sdk/firebase-analytics/': '/guides/using-firebase/',
  '/versions/latest/sdk/firebase-recaptcha/': '/guides/using-firebase/',
  '/versions/latest/sdk/amplitude/': '/guides/using-analytics/',
  '/versions/latest/sdk/util/': '/versions/latest/',
  '/guides/using-preact/': '/guides/overview/',
  '/versions/latest/sdk/shared-element/': '/versions/latest/',
  '/workflow/hermes/': '/guides/using-hermes/',
  '/config/app/': '/workflow/configuration/',
  '/versions/latest/sdk/settings/': '/versions/latest/',
  '/versions/latest/sdk/payments/': '/versions/latest/sdk/stripe/',
  '/distribution/app-icons/': '/develop/user-interface/splash-screen-and-app-icon/',
  '/guides/using-libraries/': '/workflow/using-libraries/',
  '/tutorial/': '/tutorial/overview/',

  // EAS Update
  '/eas-update/developing-with-eas-update/': '/eas-update/develop-faster/',
  '/eas-update/eas-update-with-local-build/': '/eas-update/standalone-service/',
  '/eas-update/eas-update-and-eas-cli/': '/eas-update/eas-cli/',
  '/eas-update/debug-updates/': '/eas-update/debug/',
  '/eas-update/known-issues/': '/eas-update/introduction/',
  '/eas-update/how-eas-update-works/': '/eas-update/how-it-works/',
  '/eas-update/migrate-to-eas-update/': '/eas-update/migrate-from-classic-updates/',
  '/eas-update/custom-updates-server/': '/versions/latest/sdk/updates/',
  '/distribution/custom-updates-server/': '/versions/latest/sdk/updates/',
  '/distribution/runtime-versions/': '/eas-update/runtime-versions/',
  '/bare/error-recovery/': '/eas-update/error-recovery/',
  '/deploy/instant-updates/': '/deploy/send-over-the-air-updates/',
  '/eas-update/build-locally/': '/eas-update/standalone-service/',
  '/eas-update/updating-your-app/': '/eas-update/getting-started/',
  '/eas-update/develop-faster/': '/eas-update/preview/',
  '/eas-update/continuous-deployment/': '/eas/workflows/examples/',

  // Expo Router Advanced guides
  '/router/advance/root-layout': '/router/basics/navigation-layouts/#root-layout',
  '/router/advance/stack': '/router/advanced/stack/',
  '/router/advance/tabs': '/router/advanced/tabs/',
  '/router/advance/native-tabs': '/router/advanced/native-tabs/',
  '/router/advance/drawer': '/router/advanced/drawer/',
  '/router/advance/nesting-navigators': '/router/advanced/nesting-navigators/',
  '/router/advance/modal': '/router/advanced/modals/',
  '/router/advance/platform-specific-modules': '/router/advanced/platform-specific-modules/',
  '/router/reference/platform-specific-modules': '/router/advanced/platform-specific-modules/',
  '/router/advance/shared-routes': '/router/advanced/shared-routes/',
  '/router/advance/router-settings': '/router/advanced/router-settings/',
  '/router/appearance/': '/router/introduction/',

  // Redirects as per Algolia 404 report
  '/workflow/build/building-on-ci': '/build/building-on-ci/',
  'versions/latest/sdk/filesystem.md': '/versions/latest/sdk/filesystem/',
  '/task-manager/': '/versions/latest/sdk/task-manager',

  // Deprecated Webpack support
  '/guides/customizing-webpack': '/archive/customizing-webpack',

  // May 2024 home / get started section
  '/overview/': '/get-started/create-a-project/',
  '/get-started/installation/': '/get-started/create-a-project/',
  '/get-started/expo-go/': '/get-started/set-up-your-environment/',

  // Redirect for /learn URL
  '/learn/': '/tutorial/introduction/',

  // May 2024 home / develop section
  '/develop/user-interface/app-icons/': '/develop/user-interface/splash-screen-and-app-icon/',
  '/develop/user-interface/splash-screen/': '/develop/user-interface/splash-screen-and-app-icon/',

  // Troubleshooting section
  '/guides/troubleshooting-proxies/': '/troubleshooting/proxies/',

  // Based on SEO tool reports
  '/build-reference/eas-json/': '/eas/json/',
  '/build-reference/custom-builds/schema/': '/custom-builds/schema/',

  // After adding "Linking" (/linking/**) section
  '/guides/linking/': '/linking/overview/',
  '/guides/deep-linking/': '/linking/into-your-app/',

  // After adding /sdk/router/ API reference
  '/router/reference/hooks/': '/versions/latest/sdk/router/#hooks',

  // After moving custom tabs under Expo Router > Navigation patterns
  '/router/ui/tabs/': '/router/advanced/custom-tabs/',

  // After deleting deprecated docs from archive section
  '/guides/using-flipper/': '/debugging/devtools-plugins/',

  // After revamping notification guides
  '/push-notifications/obtaining-a-device-token-for-fcm-or-apns/':
    '/push-notifications/sending-notifications-custom/',

  // After new environment variables guide
  '/build-reference/variables/': '/eas/environment-variables/',
  '/eas-update/environment-variables/':
    '/eas/environment-variables/usage/#using-environment-variables-with-expo-update',

  // After moving common questions from Expo Router FAQ to Introduction
  '/router/reference/faq/': '/router/introduction/',

  // After migrating Prebuild page info to CNG page
  '/workflow/prebuild/': '/workflow/continuous-native-generation/',

  // After removing UI programming section
  '/ui-programming/image-background/': '/tutorial/overview/',
  '/ui-programming/implementing-a-checkbox/': '/versions/latest/sdk/checkbox/',
  '/ui-programming/z-index/': '/tutorial/overview',
  '/ui-programming/using-svgs/': '/versions/latest/sdk/svg/',
  '/ui-programming/react-native-toast/': '/tutorial/overview/',
  '/ui-programming/react-native-styling-buttons/': '/tutorial/overview/',
  '/ui-programming/user-interface-libraries/': '/tutorial/overview/',

  // After renaming "workflows" to "eas-workflows"
  // Since Next.js considers workflow/... and workflows/... as the same directory names
  '/workflows/get-started/': '/eas-workflows/get-started/',
  '/workflows/triggers/': '/eas-workflows/triggers/',
  '/workflows/jobs/': '/eas-workflows/jobs/',
  '/workflows/control-flow/': '/eas-workflows/control-flow/',
  '/workflows/variables/': '/eas-workflows/variables/',

  // After adding distribution section under EAS
  '/distribution/publishing-websites/': '/guides/publishing-websites/',

  // Based on Google Search Console not found report 2025-01-02
  '/versions/latest/sdk/sqlite-next/': '/versions/latest/sdk/sqlite/',
  '/versions/latest/sdk/camera-next/': '/versions/latest/sdk/camera/',
  '/home/overview/': '/',
  '/develop/project-structure/': '/get-started/start-developing/',
  '/versions/latest/sdk/bar-code-scanner/': '/versions/latest/sdk/camera/',
  '/bare/using-expo-client/': '/bare/install-dev-builds-in-bare/',
  '/versions/latest/sdk/sqlite-legacy/': '/versions/latest/sdk/sqlite/',
  '/versions/latest/config/app/name/': '/versions/latest/config/app/#name',
  '/bare/': '/bare/overview/',
  '/accounts/working-together/': '/accounts/account-types/',

  // After consolidating the "Internal distribution" information
  '/guides/sharing-preview-releases/': '/build/internal-distribution/',

  // After moving from eas-workflows to eas/workflows
  '/eas-workflows/get-started/': '/eas/workflows/get-started/',
  '/eas-workflows/triggers/': '/eas/workflows/syntax/#on',
  '/eas-workflows/jobs/': '/eas/workflows/syntax/#jobs',
  '/eas-workflows/control-flow/': '/eas/workflows/syntax/#control-flow',
  '/eas-workflows/variables/': '/eas/workflows/syntax/#jobsjob_idoutputs',
  '/eas-workflows/upgrade/': '/eas/workflows/automating-eas-cli/',
  '/eas/workflows/upgrade/': '/eas/workflows/automating-eas-cli/',

  // After moving eas/workflows/examples to eas/workflows/examples/*
  '/eas/workflows/examples/': '/eas/workflows/examples/introduction/',
  '/eas/workflows/examples/#development-builds-workflow/':
    '/eas/workflows/examples/create-development-builds/',
  '/eas/workflows/examples/#preview-updates-workflow/':
    '/eas/workflows/examples/publish-preview-update/',
  '/eas/workflows/examples/#deploy-to-production-workflow/':
    '/eas/workflows/examples/deploy-to-production/',
  '/eas/workflows/reference/e2e-tests/': '/eas/workflows/examples/e2e-tests/',

  // After moving e2e-tests to eas/workflows/reference
  '/build-reference/e2e-tests/': '/eas/workflows/examples/e2e-tests/',

  // After merging EAS environment variables guides
  '/eas/using-environment-variables/': '/eas/environment-variables/',

  // After Expo Router Getting Started Guide
  '/router/reference/authentication/': '/router/advanced/authentication/',
  '/router/advanced/root-layout/': '/router/basics/navigation-layouts/#root-layout',
  '/router/reference/not-found/': '/router/error-handling/',
  '/router/navigating-pages/': '/router/basics/navigation/',
  '/router/create-pages/': '/router/basics/core-concepts/',
  '/router/layouts/': '/router/basics/navigation-layouts/',
  '/router/basics/layout/': '/router/basics/navigation-layouts/',

  // After updating config plugin section
  '/config-plugins/plugins-and-mods/': '/config-plugins/plugins/',

  // After merging registerRootComponent info in `expo` API reference
  '/versions/latest/sdk/register-root-component/':
    '/versions/latest/sdk/expo/#registerrootcomponentcomponent',

  // After adding System bars
  '/guides/configuring-statusbar/': '/develop/user-interface/system-bars/',

  // After changing "Privacy Shield" to "Data Privacy Framework" and deleting Privacy Shield page
  '/regulatory-compliance/privacy-shield/': '/regulatory-compliance/data-and-privacy-protection/',

  // After changing brownfield docs
  '/brownfield/installing-expo-modules/': '/brownfield/overview/',
  '/brownfield/get-started/': '/brownfield/isolated-approach/',

  // After removing Navigation section from Home and adding a Navigation page
  '/develop/file-based-routing/': '/develop/app-navigation/',
  '/develop/dynamic-routes/': '/develop/app-navigation/',
  '/develop/next-steps/': '/develop/app-navigation/',

  // After moving server-focused Expo Router docs to /router/web/**
  '/router/reference/api-routes/': '/router/web/api-routes/',
  '/router/reference/middleware/': '/router/web/middleware/',
  '/router/reference/static-rendering/': '/router/web/static-rendering/',
  '/router/reference/async-routes/': '/router/web/async-routes/',

  // After moving FAQ to EAS Update page
  '/eas-update/faq/': '/eas-update/introduction/',

  // After moving MetadataFAQ to EAS Metadata page
  '/eas/metadata/faq/': '/eas/metadata/',

  // After creating EAS environment variables section
  '/eas/hosting/environment-variables/':
    '/eas/environment-variables/usage/#using-environment-variables-with-expo-hosting',

  // After separating expo-router reference into multiple subsections
  '/versions/unversioned/sdk/router-ui/': '/versions/unversioned/sdk/router/ui/',
  '/versions/unversioned/sdk/router-native-tabs/': '/versions/unversioned/sdk/router/native-tabs/',
  '/versions/unversioned/sdk/router-split-view/': '/versions/unversioned/sdk/router/split-view/',
  '/versions/v55.0.0/sdk/router-ui/': '/versions/v55.0.0/sdk/router/ui/',
  '/versions/v55.0.0/sdk/router-native-tabs/': '/versions/v55.0.0/sdk/router/native-tabs/',
  '/versions/v55.0.0/sdk/router-split-view/': '/versions/v55.0.0/sdk/router/split-view/',
  '/versions/latest/sdk/router-ui/': '/versions/latest/sdk/router/ui/',
  '/versions/latest/sdk/router-native-tabs/': '/versions/latest/sdk/router/native-tabs/',
  '/versions/latest/sdk/router-split-view/': '/versions/latest/sdk/router/split-view/',

  // After merging get-started/introduction into get-started/create-a-project
  '/get-started/introduction/': '/get-started/create-a-project/',

  // After renaming ContextMenu to DropdownMenu in expo-ui (Android)
  '/versions/unversioned/sdk/ui/jetpack-compose/contextmenu/':
    '/versions/unversioned/sdk/ui/jetpack-compose/dropdownmenu/',
  '/versions/v55.0.0/sdk/ui/jetpack-compose/contextmenu/':
    '/versions/v55.0.0/sdk/ui/jetpack-compose/dropdownmenu/',
  '/versions/latest/sdk/ui/jetpack-compose/contextmenu/':
    '/versions/latest/sdk/ui/jetpack-compose/dropdownmenu/',

  // After merging FilterChip into Chip in expo-ui (Android)
  '/versions/unversioned/sdk/ui/jetpack-compose/filterchip/':
    '/versions/unversioned/sdk/ui/jetpack-compose/chip/',
  '/versions/v55.0.0/sdk/ui/jetpack-compose/filterchip/':
    '/versions/v55.0.0/sdk/ui/jetpack-compose/chip/',
  '/versions/latest/sdk/ui/jetpack-compose/filterchip/':
    '/versions/latest/sdk/ui/jetpack-compose/chip/',

  // After removing TextButton and merging into Button in expo-ui (Android)
  '/versions/unversioned/sdk/ui/jetpack-compose/textbutton/':
    '/versions/unversioned/sdk/ui/jetpack-compose/button/',
  '/versions/v55.0.0/sdk/ui/jetpack-compose/textbutton/':
    '/versions/v55.0.0/sdk/ui/jetpack-compose/button/',
  '/versions/latest/sdk/ui/jetpack-compose/textbutton/':
    '/versions/latest/sdk/ui/jetpack-compose/button/',

  // After merging LinearProgress and CircularProgress into Progress in expo-ui (Android)
  '/versions/unversioned/sdk/ui/jetpack-compose/linearprogress/':
    '/versions/unversioned/sdk/ui/jetpack-compose/progress/',
  '/versions/unversioned/sdk/ui/jetpack-compose/circularprogress/':
    '/versions/unversioned/sdk/ui/jetpack-compose/progress/',
  '/versions/v55.0.0/sdk/ui/jetpack-compose/linearprogress/':
    '/versions/v55.0.0/sdk/ui/jetpack-compose/progress/',
  '/versions/v55.0.0/sdk/ui/jetpack-compose/circularprogress/':
    '/versions/v55.0.0/sdk/ui/jetpack-compose/progress/',
  '/versions/latest/sdk/ui/jetpack-compose/linearprogress/':
    '/versions/latest/sdk/ui/jetpack-compose/progress/',
  '/versions/latest/sdk/ui/jetpack-compose/circularprogress/':
    '/versions/latest/sdk/ui/jetpack-compose/progress/',

  // Based on Algolia 404 report 2026-04-01
  '/versions/latest/sdk/secure-store/': '/versions/latest/sdk/securestore/',
  '/versions/latest/sdk/ui/jetpack-compose/floatingactionbutton/':
    '/versions/unversioned/sdk/ui/jetpack-compose/floatingactionbutton/',

  // After removing SDK 54, the last version with expo-av reference pages
  '/versions/latest/sdk/av/': '/versions/latest/sdk/audio/',
  '/versions/latest/sdk/audio-av/': '/versions/latest/sdk/audio/',
  '/versions/latest/sdk/video-av/': '/versions/latest/sdk/video/',

  // After archiving Configure JS engines guide
  '/guides/configuring-js-engines/': '/archive/configuring-js-engines/',

  // Trailing-slash variants of `_redirects` rules that only matched the no-slash form
  '/versions/latest/sdk/admob/': '/versions/latest/',
  '/versions/latest/workflow/linking/': '/guides/linking/',
  '/versions/latest/introduction/faq/': '/faq/',
  '/guides/setting-up-continuous-integration/': '/build/building-on-ci/',
  '/eas-update/debug-advanced/': '/eas-update/debug/',
  '/eas-update/publish/': '/eas-update/getting-started/',
  '/clients/installation/': '/versions/latest/sdk/dev-client/',
  '/module-api/': '/modules/module-api/',
  '/module-config/': '/modules/module-config/',
  '/troubleshooting/clear-cache-mac/': '/troubleshooting/clear-cache-macos-linux/',
  '/router/advance/router-setttings/': '/router/advanced/router-settings/',
  '/guides/using-testerarmy/': '/guides/using-e2e/',

  // After removing the Vexo guide
  '/guides/using-vexo/': '/guides/using-analytics/',

  // After moving Expo Simulators out of the preview section
  '/preview/simulators/': '/eas/simulators/introduction/',

  // After merging Handle platform differences into Take a screenshot
  '/tutorial/platform-differences/': '/tutorial/screenshot/#save-the-screenshot-on-the-web',
  '/ja/tutorial/platform-differences/': '/ja/tutorial/screenshot/',

  // Common agent guesses for Expo ImagePicker
  '/versions/latest/sdk/image-picker/': '/versions/latest/sdk/imagepicker/',
};

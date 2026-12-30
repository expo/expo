import { getRedirectPath } from './client-redirects';

test('redirects old building-standalone-apps paths versioned path', () => {
  const redirectPath = '/versions/latest/distribution/building-standalone-apps/';
  const newPath = getRedirectPath(redirectPath);

  expect(newPath).toEqual('/build/setup/');

  // The path with guides instead of distribution is very old
  expect(getRedirectPath('/versions/latest/guides/building-standalone-apps/')).toEqual(newPath);
});

test('redirects version vX.0.0 renamed path', () => {
  const redirectPath = '/versions/v50.0.0/guides/push-notifications/';
  const newPath = getRedirectPath(redirectPath);

  expect(newPath).toEqual('/push-notifications/overview/');
});

test('redirects version latest renamed path', () => {
  const redirectPath = '/versions/latest/guides/push-notifications/';
  const newPath = getRedirectPath(redirectPath);

  expect(newPath).toEqual('/push-notifications/overview/');
});

test('redirects versionless renamed path', () => {
  const redirectPath = '/guides/push-notifications/';
  const newPath = getRedirectPath(redirectPath);

  expect(newPath).toEqual('/push-notifications/overview/');
});

test('redirects versioned non-renamed path', () => {
  const redirectPath = '/versions/latest/workflow/expo-cli/';
  const newPath = getRedirectPath(redirectPath);

  expect(newPath).toEqual('/more/expo-cli/');
});

test('does not redirect non-renamed path', () => {
  const redirectPath = '/workflow/expo-cli/';
  const newPath = getRedirectPath(redirectPath);

  expect(newPath).toEqual('/more/expo-cli/');
});

test('adds forward slash to end of path', () => {
  const redirectPath = '/workflow/expo-cli';
  const newPath = getRedirectPath(redirectPath);

  expect(newPath).toEqual('/more/expo-cli/');
});

test('collapses protocol-relative leading slashes so the path stays same-origin', () => {
  expect(getRedirectPath('//attacker.example/docs')).toEqual('/attacker.example/docs/');
});

test('does not let repeated index.html segments produce a protocol-relative path', () => {
  expect(getRedirectPath('/index.html/attacker.example/index.html')).not.toMatch(/^\/\//);
});

test('does not let repeated .html segments produce a protocol-relative path', () => {
  expect(getRedirectPath('/.html/attacker.example/.html')).not.toMatch(/^\/\//);
});

test('redirects old versions to latest', () => {
  const redirectPath = '/versions/v50.0.0/sdk/camera/';
  const newPath = getRedirectPath(redirectPath);

  expect(newPath).toEqual('/versions/latest/sdk/camera/');
});

test('removes null from end of paths', () => {
  const redirectPath = '/debugging/errors-and-warnings/null';
  const newPath = getRedirectPath(redirectPath);

  expect(newPath).toEqual('/debugging/errors-and-warnings/');
});

test('redirect SDK permissions to the permission guide', () => {
  expect(getRedirectPath('/versions/latest/sdk/permissions/')).toEqual('/guides/permissions/');
});

test('rewrites /eas/build/** prefix to /build/**', () => {
  expect(getRedirectPath('/eas/build/introduction/')).toEqual('/build/introduction/');
});

test('rewrites /eas/update/** prefix to /eas-update/**', () => {
  expect(getRedirectPath('/eas/update/introduction/')).toEqual('/eas-update/introduction/');
});

test('rewrites /eas/submit/** prefix to /submit/**', () => {
  expect(getRedirectPath('/eas/submit/android/')).toEqual('/submit/android/');
});

test('rewrites /eas/insights/** prefix to /eas-insights/**', () => {
  expect(getRedirectPath('/eas/insights/introduction/')).toEqual('/eas-insights/introduction/');
});

test('does not rewrite /eas/** paths that are canonical (workflows, hosting, metadata, ai)', () => {
  expect(getRedirectPath('/eas/workflows/get-started/')).toEqual('/eas/workflows/get-started/');
  expect(getRedirectPath('/eas/hosting/introduction/')).toEqual('/eas/hosting/introduction/');
  expect(getRedirectPath('/eas/metadata/')).toEqual('/eas/metadata/');
});

test('redirects deleted create-a-build page to the introduction EAS path', () => {
  expect(getRedirectPath('/develop/development-builds/create-a-build/')).toEqual(
    '/develop/development-builds/introduction/?buildenv=build-with-expo-services#how-would-you-like-to-build-your-development-build'
  );
});

test('redirects deleted expo-go-to-dev-build page to the introduction build locally section', () => {
  expect(getRedirectPath('/develop/development-builds/expo-go-to-dev-build/')).toEqual(
    '/develop/development-builds/introduction/#build-locally'
  );
});

test('redirects expo-av reference paths to their expo-audio and expo-video replacements', () => {
  expect(getRedirectPath('/versions/latest/sdk/av/')).toEqual('/versions/latest/sdk/audio/');
  expect(getRedirectPath('/versions/latest/sdk/audio-av/')).toEqual('/versions/latest/sdk/audio/');
  expect(getRedirectPath('/versions/latest/sdk/video-av/')).toEqual('/versions/latest/sdk/video/');
});

test('routes removed SDK 54 expo-av paths to the latest rename in two hops', () => {
  const avFirstHop = getRedirectPath('/versions/v54.0.0/sdk/av/');
  expect(avFirstHop).toEqual('/versions/latest/sdk/av/');
  expect(getRedirectPath(avFirstHop)).toEqual('/versions/latest/sdk/audio/');

  const videoFirstHop = getRedirectPath('/versions/v54.0.0/sdk/video-av/');
  expect(videoFirstHop).toEqual('/versions/latest/sdk/video-av/');
  expect(getRedirectPath(videoFirstHop)).toEqual('/versions/latest/sdk/video/');
});

test('redirects hyphenated image-picker alias to imagepicker', () => {
  expect(getRedirectPath('/versions/latest/sdk/image-picker/')).toEqual(
    '/versions/latest/sdk/imagepicker/'
  );
});

test('routes removed SDK 55 paths to the latest rename in two hops', () => {
  const routerFirstHop = getRedirectPath('/versions/v55.0.0/sdk/router-ui/');
  expect(routerFirstHop).toEqual('/versions/latest/sdk/router-ui/');
  expect(getRedirectPath(routerFirstHop)).toEqual('/versions/latest/sdk/router/ui/');

  const textInputFirstHop = getRedirectPath('/versions/v55.0.0/sdk/ui/jetpack-compose/textinput/');
  expect(textInputFirstHop).toEqual('/versions/latest/sdk/ui/jetpack-compose/textinput/');
  expect(getRedirectPath(textInputFirstHop)).toEqual(
    '/versions/latest/sdk/ui/jetpack-compose/textfield/'
  );
});

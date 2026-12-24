import { ConfigContext, ExpoConfig } from '@expo/config';
import 'tsx/cjs';

// Consent test builds: `OBSERVE_CONSENT` sets the `consent` option of the expo-observe plugin,
// `OBSERVE_UPDATES_ENABLED=false` turns off expo-updates, which also creates the installation ID,
// and `OBSERVE_APP_VERSION` overrides the app version to simulate an upgrade.
const {
  OBSERVE_CONSENT,
  OBSERVE_UPDATES_ENABLED,
  OBSERVE_APP_VERSION,
  OBSERVE_E2E_PROJECT_ID,
  OBSERVE_E2E_NAVIGATION,
  OBSERVE_E2E_UPDATE_CHANNEL,
} = process.env;

const config = ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Observe',
  slug: 'observability',
  version: OBSERVE_APP_VERSION ?? config.version,
  updates: {
    ...config.updates,
    ...(OBSERVE_E2E_PROJECT_ID && {
      url: `https://u.expo.dev/${OBSERVE_E2E_PROJECT_ID}`,
      checkAutomatically: 'NEVER',
    }),
    ...(OBSERVE_E2E_PROJECT_ID &&
      OBSERVE_E2E_UPDATE_CHANNEL && {
        requestHeaders: {
          ...config.updates?.requestHeaders,
          'expo-channel-name': OBSERVE_E2E_UPDATE_CHANNEL,
        },
      }),
    ...(OBSERVE_UPDATES_ENABLED === 'false' && { enabled: false }),
  },
  plugins: OBSERVE_E2E_PROJECT_ID
    ? config.plugins
    : [...(config.plugins ?? []), ['expo-observe', { consent: OBSERVE_CONSENT || undefined }]],
  extra: {
    ...config.extra,
    ...(OBSERVE_E2E_PROJECT_ID && { observeE2E: OBSERVE_E2E_NAVIGATION ?? 'router' }),
    eas: {
      ...config.extra?.eas,
      ...(OBSERVE_E2E_PROJECT_ID && { projectId: OBSERVE_E2E_PROJECT_ID }),
      observe: {
        endpointUrl:
          process.env.OBSERVE_ENV === 'staging'
            ? 'https://staging-o.expo.dev/'
            : 'https://o.expo.dev/',
        // With endpointUrl set, uploads are not compressed by default.
        // Apps that use the Expo Observe endpoint send gzip.
        compression: 'gzip',
      },
    },
  },
});

export default config;

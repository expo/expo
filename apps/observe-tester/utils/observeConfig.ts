import Constants from 'expo-constants';
import type { ObserveConfig } from 'expo-observe';
import { ReanimatedLogLevel } from 'react-native-reanimated';

import e2eNames from '@/utils/e2eNames.json';

export const e2eNavigation = Constants.expoConfig?.extra?.observeE2E;

/**
 * The config that the root layout passes to `Observe.configure`. The example screens that change the
 * config start from it, because each `configure` call replaces the whole config.
 */
export const observeConfig: ObserveConfig = {
  environment: e2eNavigation ? e2eNames.environment : 'custom-env',
  dispatchingEnabled: true,
  dispatchInDebug: true,
  sampleRate: 1,
  errorSampleRate: 1,
  longTaskThreshold: 500,
  integrations: {
    ...(e2eNavigation === 'react-navigation'
      ? { 'react-navigation': { filteredParams: ['accountId', 'firstName'] } }
      : { 'expo-router': { filteredParams: ['accountId', 'firstName'] } }),
    'expo-image': { oversizeThreshold: 1.5, includeUrlParams: false },
    'react-native-reanimated': {
      level: ReanimatedLogLevel.warn,
      strict: true,
      reportWarnings: true,
    },
  },
  networkTraces: true,
};

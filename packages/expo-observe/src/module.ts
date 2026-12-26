import { requireNativeModule } from 'expo';

import AppMetrics, {
  recordSpan,
  setErrorHandlerEnabled,
  setLongTaskThreshold,
  startSpan,
  withSpan,
} from './app-metrics';
import type {
  NetworkRequestFilter,
  NetworkRequestFilterConfig,
  NetworkRequestFilterRuleConfig,
  NetworkTracesConfig,
} from './app-metrics/types';
import { initRouterIntegration } from './integrations/expo-router/init';
import { isRouterInstalled } from './integrations/expo-router/router';
import {
  disableReanimatedIntegration,
  initReanimatedIntegration,
} from './integrations/react-native-reanimated/init';
import { initReactNavigationIntegration } from './integrations/react-navigation/init';
import { isReactNavigationInstalled } from './integrations/react-navigation/reactNavigation';
import { reportCaughtError } from './reportCaughtError';
import { reportFeedback } from './reportFeedback';
import type {
  NetworkRequestFilterRule,
  ObserveConfig,
  ObserveConsent,
  ObserveFeedback,
  ObserveIntegrationsConfig,
  ObserveModule,
  ObserveReportErrorOptions,
} from './types';

/**
 * Normalizes the `networkTraces` sugar (`true` / `false` / `{ enabled, filter }`) into the config
 * shape the native producer persists. `configure` is a full replacement, so an absent
 * `networkTraces` resets to the default: disabled, no filter.
 */
function networkTracesConfigFromOption(
  networkTraces: ObserveConfig['networkTraces']
): NetworkTracesConfig {
  const option = networkTraces ?? false;
  if (typeof option === 'boolean') {
    return { enabled: option };
  }
  // The object form records by default: passing a filter means "record these", so `enabled`
  // only has to be spelled out to turn recording off while keeping the filter configured.
  const enabled = option.enabled ?? true;
  if (option.filter == null) {
    return { enabled };
  }
  // The object form is one include rule, so native code gets only one shape.
  const rules: NetworkRequestFilterRule[] = Array.isArray(option.filter)
    ? option.filter
    : [{ include: option.filter }];
  return { enabled, filter: rules.flatMap(networkRequestFilterRuleConfig) };
}

function networkRequestFilterRuleConfig(
  rule: NetworkRequestFilterRule
): NetworkRequestFilterRuleConfig[] {
  const filters = rule.include ?? rule.exclude;
  if (filters == null || (rule.include != null && rule.exclude != null)) {
    if (__DEV__) {
      console.warn(
        `[expo-observe] Each rule in \`networkTraces.filter\` needs exactly one of \`include\` and \`exclude\`, but got ${JSON.stringify(rule)}. ` +
          'This rule is ignored. Split it into an include rule and an exclude rule.'
      );
    }
    return [];
  }
  return [
    {
      exclude: rule.exclude != null,
      filters: (Array.isArray(filters) ? filters : [filters]).map(networkRequestFilterConfig),
    },
  ];
}

function networkRequestFilterConfig(filter: NetworkRequestFilter): NetworkRequestFilterConfig {
  if (__DEV__) {
    warnIfNetworkRequestFilterIsInvalid(filter);
  }
  const config: NetworkRequestFilterConfig = {};
  if (filter.hosts !== undefined) {
    config.hosts = filter.hosts;
  }
  if (filter.methods !== undefined) {
    config.methods = filter.methods;
  }
  if (typeof filter.failed === 'boolean') {
    config.failed = filter.failed;
  } else if (filter.failed != null) {
    config.failed = true;
    config.statusCodes = filter.failed.statusCodes.map((code) =>
      typeof code === 'number' ? { min: code, max: code } : { min: code[0], max: code[1] }
    );
  }
  // Native code persists the config as JSON, which can't hold NaN or Infinity. So NaN is left
  // out, and the infinities become bounds that match every request (-1) or none.
  if (filter.slowerThanMs != null && !Number.isNaN(filter.slowerThanMs)) {
    config.slowerThanMs = Math.min(Math.max(filter.slowerThanMs, -1), Number.MAX_VALUE);
  }
  if (filter.not != null) {
    config.not = networkRequestFilterConfig(filter.not);
  }
  return config;
}

function warnIfNetworkRequestFilterIsInvalid(filter: NetworkRequestFilter) {
  // Hosts are compared against the URL's host, so a full URL or a host:port pair never matches.
  const malformed = filter.hosts?.filter((host) => /[/:]/.test(host));
  if (malformed?.length) {
    console.warn(
      `[expo-observe] \`networkTraces.filter.hosts\` expects bare hostnames, but got ${malformed.join(', ')}. ` +
        'These match no request. Use "api.myapp.com" rather than "https://api.myapp.com/".'
    );
  }
  const statusCodes = typeof filter.failed === 'object' ? filter.failed?.statusCodes : undefined;
  const invalidCodes = statusCodes?.filter((code) => {
    const [min, max] = typeof code === 'number' ? [code, code] : code;
    return min < 100 || max > 599 || min > max;
  });
  if (invalidCodes?.length) {
    console.warn(
      `[expo-observe] \`networkTraces.filter.failed.statusCodes\` expects status codes from 100 to 599 and ranges with the lower code first, but got ${JSON.stringify(invalidCodes)}. ` +
        'A reversed range matches no status code. Write a range as [lowest, highest].'
    );
  }
  const { slowerThanMs } = filter;
  if (slowerThanMs != null && !(Number.isFinite(slowerThanMs) && slowerThanMs >= 0)) {
    console.warn(
      `[expo-observe] \`networkTraces.filter.slowerThanMs\` expects a finite duration of 0 or more milliseconds, but got ${slowerThanMs}. ` +
        'A negative duration or NaN matches every request, and Infinity matches none. Pass a finite number of 0 or more.'
    );
  }
}

function warnIfErrorSampleRateIsLower({ sampleRate, errorSampleRate }: ObserveConfig) {
  if (errorSampleRate == null) {
    return;
  }
  // Native code clamps both rates and treats an unset `sampleRate` as 1.
  const clamp = (rate: number) => Math.min(Math.max(rate, 0), 1);
  const errorRate = clamp(errorSampleRate);
  const overallRate = clamp(sampleRate ?? 1);
  if (errorRate < overallRate) {
    console.warn(
      `[expo-observe] \`errorSampleRate\` (${errorRate}) is lower than \`sampleRate\` (${overallRate}) and has no effect. ` +
        'Errors are sent from every installation in the `sampleRate` sample. ' +
        'Set `errorSampleRate` to at least `sampleRate`.'
    );
  }
}

const native = requireNativeModule<ObserveModule>('ExpoObserve');

// Native code can apply two concurrent calls in either order, so each call starts after the
// previous one settles. A rejected call does not stop the calls after it.
let consentQueue: Promise<unknown> = Promise.resolve();

const Observe: ObserveModule = new Proxy(native, {
  get(target, prop, receiver) {
    if (prop === 'configure') {
      return (config: ObserveConfig) => {
        // The handler is already installed at this point (it installs on import), so this only
        // toggles whether it records anything.
        setErrorHandlerEnabled(config.errorHandlingEnabled ?? true);
        setLongTaskThreshold(config.longTaskThreshold);

        // Recording is gated in the app-metrics module (the producer side), so the setting travels
        // there rather than into the native `configure` payload. Applies to future captures
        // only; spans persisted earlier in the launch still dispatch.
        AppMetrics.setNetworkTracesConfig(networkTracesConfigFromOption(config.networkTraces));

        const routerEnabled = !!config.integrations?.['expo-router'];
        const reactNavigationEnabled = !!config.integrations?.['react-navigation'];

        if (routerEnabled && !isRouterInstalled) {
          console.warn(
            "[expo-observe] `integrations: { 'expo-router': true }` was set, but `expo-router` is not installed. The integration will not initialize."
          );
        }
        if (reactNavigationEnabled && !isReactNavigationInstalled) {
          console.warn(
            "[expo-observe] `integrations: { 'react-navigation': true }` was set, but `@react-navigation/native` is not installed. The integration will not initialize."
          );
        }

        const shouldInitRouterIntegration = routerEnabled && isRouterInstalled;
        const shouldInitReactNavigationIntegration =
          reactNavigationEnabled && isReactNavigationInstalled;

        if (shouldInitRouterIntegration && shouldInitReactNavigationIntegration) {
          console.warn(
            "[expo-observe] Both 'expo-router' and 'react-navigation' integrations are enabled. " +
              "Only 'expo-router' will initialize; 'react-navigation' will be ignored. "
          );
        }

        if (shouldInitRouterIntegration) {
          initRouterIntegration(config.integrations?.['expo-router']);
        } else if (shouldInitReactNavigationIntegration) {
          initReactNavigationIntegration(config.integrations?.['react-navigation']);
        }
        const reanimatedConfig = config.integrations?.['react-native-reanimated'];
        if (reanimatedConfig) {
          initReanimatedIntegration(reanimatedConfig);
        } else {
          disableReanimatedIntegration();
        }
        warnIfErrorSampleRateIsLower(config);
        return target.configure(config);
      };
    }

    if (prop === 'setConsent') {
      return (consent: ObserveConsent) => {
        const call = consentQueue.then(() => target.setConsent(consent));
        consentQueue = call.catch(() => {});
        return call;
      };
    }

    if (prop === 'reportError') {
      return (error: unknown, options?: ObserveReportErrorOptions) =>
        reportCaughtError(error, 'reportedByUser', options);
    }
    if (prop === 'reportFeedback') {
      return (feedback: ObserveFeedback) => reportFeedback(feedback, target);
    }

    // The span wrappers add JS-side behavior over the raw native functions (`parent` folding,
    // `withSpan`'s auto-end), so forward them explicitly instead of letting the fallback below
    // reach the native members with the same names.
    if (prop === 'startSpan') {
      return startSpan;
    }
    if (prop === 'withSpan') {
      return withSpan;
    }
    if (prop === 'recordSpan') {
      return recordSpan;
    }

    if (prop === 'registerIntegration') {
      return <K extends keyof ObserveIntegrationsConfig>(
        name: K,
        callback: (config: ObserveIntegrationsConfig[K]) => void
      ) => registerIntegrationImpl(target, name, callback);
    }

    // On Android, the native module is a JSI host object, so `prop in target` (and `hasOwnProperty`) report
    // `true` for names it doesn't implement — a host object has no `has` hook. `Object.keys(target)`
    // goes through `getPropertyNames`, which lists the module's actual members, so use it to forward
    // anything not really there (e.g. `logEvent`) to the AppMetrics module.
    if (typeof prop === 'string' && !Object.keys(target).includes(prop)) {
      return Reflect.get(AppMetrics, prop);
    }
    return Reflect.get(target, prop, receiver);
  },
});

export function registerIntegrationImpl<K extends keyof ObserveIntegrationsConfig>(
  target: Pick<ObserveModule, 'addListener' | 'getIntegrations' | 'markIntegrationRegistered'>,
  name: K,
  callback: (config: ObserveIntegrationsConfig[K]) => void
): void {
  target.markIntegrationRegistered?.(name);
  const integrations = target.getIntegrations();
  if (integrations) {
    if (integrations[name]) {
      callback(integrations[name]);
    }
    return;
  }

  const subscription = target.addListener('configure', ({ integrations }) => {
    subscription.remove();
    if (integrations?.[name]) {
      callback(integrations[name]);
    }
  });
}

export default Observe;

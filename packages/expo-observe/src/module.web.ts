import { NativeModule, registerWebModule } from 'expo';

import AppMetrics, {
  recordSpan,
  startSpan,
  withSpan,
  type LogEventOptions,
  type MetricAttributes,
} from './app-metrics';
import { configureRegisteredIntegrations } from './integrations/registry';
import { reportCaughtError } from './reportCaughtError';
import { reportFeedback } from './reportFeedback';
import type {
  ObserveConfig,
  ObserveConsent,
  ObserveIntegrationsConfig,
  ObserveModule,
  ObserveModuleEvents,
  ObserveAttributes,
  ObserveFeedback,
  ObserveReportErrorOptions,
} from './types';

class ExpoObserveModule extends NativeModule<ObserveModuleEvents> implements ObserveModule {
  get clientId(): string | null {
    // The EAS client id is stored in native preferences, which web has no equivalent of.
    return null;
  }
  async setConsent(consent: ObserveConsent) {}
  async dispatchEvents() {}
  startSpan = startSpan;
  withSpan = withSpan;
  recordSpan = recordSpan;
  configure(config: ObserveConfig): void {
    configureRegisteredIntegrations(config.integrations ?? {});
  }
  getIntegrations(): ObserveIntegrationsConfig {
    return {};
  }
  registerIntegration<K extends keyof ObserveIntegrationsConfig>(
    name: K,
    callback: (config: ObserveIntegrationsConfig[K]) => void
  ): void {
    // Web does not provide integration configuration or emit `configure` events.
  }
  logEvent(name: string, options?: LogEventOptions): void {
    AppMetrics.logEvent(name, options);
  }
  reportError(error: unknown, options?: ObserveReportErrorOptions): void {
    reportCaughtError(error, 'reportedByUser', options);
  }
  reportFeedback(feedback: ObserveFeedback): void {
    reportFeedback(feedback, this);
  }
  markFirstRender(): void {
    AppMetrics.markFirstRender();
  }
  markInteractive(attributes?: MetricAttributes): void {
    AppMetrics.markInteractive(attributes);
  }
  setGlobalAttributes(attributes?: ObserveAttributes | null): void {
    AppMetrics.setGlobalAttributes(attributes);
  }
  setBundleDefaults(defaults: { environment: string; isJsDev: boolean }): void {}
}

export default registerWebModule(ExpoObserveModule, 'ExpoObserve');

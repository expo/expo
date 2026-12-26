import Observe from './module';

/**
 * @deprecated Use `Observe` instead. `AppMetrics` is the legacy name of this API from SDK 55.
 */
export { default as AppMetrics } from './app-metrics';
export type {
  AppMetricsErrorBoundaryFallbackProps,
  AppMetricsErrorBoundaryProps,
  AppMetricsRootProps,
  ExpoAppMetricsModuleType,
  LogAttributeValue,
  LogEventOptions,
  LogSeverity,
  MetricAttributes,
  NetworkRequestFilter,
  RecordSpanOptions,
  Span,
  SpanEndOptions,
  SpanEventOptions,
  SpanStatus,
  StartSpanOptions,
} from './app-metrics';
export { ObserveErrorBoundary } from './ObserveErrorBoundary';
export type {
  ObserveErrorBoundaryProps,
  ObserveErrorBoundaryFallbackProps,
} from './ObserveErrorBoundary';
export { ObserveInteractiveMarker } from './ObserveInteractiveMarker';
export type { ObserveInteractiveMarkerProps } from './ObserveInteractiveMarker';
export { ObserveRoot } from './ObserveRoot';

Observe.setBundleDefaults({
  environment: process.env.NODE_ENV ?? 'production',
  isJsDev: !!__DEV__,
});

export { Observe };

/** @deprecated Import the named `Observe` export instead. */
export default Observe;

export type {
  NetworkRequestFilterRule,
  ObserveAttribute,
  ObserveAttributes,
  ObserveConfig,
  ObserveConsent,
  ObserveEventName,
  ObserveExpoUpdatesIntegrationConfig,
  ObserveExpoUpdatesLogEntryCode,
  ObserveFeedback,
  ObserveIntegrationsConfig,
  ObserveModule,
  ObserveModuleEvents,
  ObserveMetricName,
  ObserveNavigationIntegrationConfig,
  ObserveNetworkTracesConfig,
  ObserveReanimatedIntegrationConfig,
  ObserveReportErrorOptions,
} from './types';
export { useObserve } from './useObserve';

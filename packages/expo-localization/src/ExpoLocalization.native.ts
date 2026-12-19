import { type EventSubscription, requireNativeModule } from 'expo';

const ExpoLocalizationModule = requireNativeModule('ExpoLocalization');

export function addSettingsListener(
  // NOTE(@kitten): We never use the event's data
  listener: (event?: unknown) => void
): EventSubscription {
  return ExpoLocalizationModule.addListener('onLocalizationSettingsChanged', listener);
}

export default ExpoLocalizationModule;

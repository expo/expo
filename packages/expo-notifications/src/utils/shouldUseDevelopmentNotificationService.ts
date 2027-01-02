import { Platform } from 'expo';
import * as Application from 'expo-application';

/** Returns whether to register the app's push token for the APNs sandbox instead of production. */
export async function shouldUseDevelopmentNotificationService(): Promise<boolean> {
  if (Platform.OS !== 'ios') {
    return false;
  }

  try {
    const environment = await Application.getIosPushNotificationServiceEnvironmentAsync();
    if (environment) {
      return environment === 'development';
    }

    // Simulator builds normally have no provisioning profile to read the environment from, and their
    // push tokens are for the sandbox
    // https://developer.apple.com/documentation/xcode-release-notes/xcode-14-release-notes#Simulator
    const releaseType = await Application.getIosApplicationReleaseTypeAsync();
    return releaseType === Application.ApplicationReleaseType.SIMULATOR;
  } catch {
    // Fall back to production, which App Store builds use
    return false;
  }
}

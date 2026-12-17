import { NativeModule } from 'expo';

export type PushTokenManagerModuleEvents = {
  onFcmRegistered: (params: { devicePushToken: string }) => void;
  onDevicePushToken: (params: { devicePushToken: string }) => void;
};

export class PushTokenManagerModule extends NativeModule<PushTokenManagerModuleEvents> {
  readonly fcmRegistrationGeneration?: string | null;
  readonly isFcmInstallationIdEnabled?: boolean;
  getFcmInstallationIdAsync?: () => Promise<string>;
  getDevicePushTokenAsync?: () => Promise<string>;
  unregisterForNotificationsAsync?: () => Promise<void>;
}

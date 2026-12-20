---
"expo-notifications": patch
---

[Android] Set `CATEGORY_ALARM` on a notification whose channel uses `AndroidAudioUsage.ALARM`. Android 16 plays alarm audio only for alarm-category notifications, so before this fix the sound played on the notification stream and was muted in Vibrate mode.

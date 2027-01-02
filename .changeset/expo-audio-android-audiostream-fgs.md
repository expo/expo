---
"expo-audio": patch
---

[Android] Wire `AudioStream` into `AudioRecordingService` (`FOREGROUND_SERVICE_TYPE_MICROPHONE`) so live PCM capture continues in the background with an immediate persistent notification when `enableBackgroundRecording` and `allowsBackgroundRecording` are enabled.

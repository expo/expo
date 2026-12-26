-keepclassmembers class com.facebook.react.ReactInstanceManager {
  private final com.facebook.react.bridge.JSBundleLoader mBundleLoader;
}

-keepclassmembers class com.facebook.react.devsupport.ReleaseDevSupportManager {
  private final com.facebook.react.bridge.JSExceptionHandler defaultJSExceptionHandler;
}

# Workaround zstd-kmp R8 issue - https://github.com/square/zstd-kmp/issues/108
-keep class com.squareup.zstd.** { *; }

# Room instantiates its generated `<Database>_Impl` by reflection, so R8 sees no caller for the
# no-arg constructor and strips it. Minified release builds then crash on first database access:
#   java.lang.NoSuchMethodException: expo.modules.updates.db.UpdatesDatabase_Impl.<init> []
# `extends` matches indirect subclasses, so this covers the generated implementation.
-keep class * extends androidx.room.RoomDatabase { <init>(); }

# Bouncy Castle is only in the app when the Gradle property EX_UPDATES_ML_DSA_87_CODE_SIGNING is
# true. Without it, the ML-DSA-87 code signing classes refer to classes that R8 can't find, which
# is expected. OkHttp ships the same rule, but this package should not depend on that.
-dontwarn org.bouncycastle.**

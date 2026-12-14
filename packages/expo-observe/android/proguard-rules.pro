# `OkHttpClientProviderHook` reads these fields by reflection.
-keepclassmembers class com.facebook.react.modules.network.OkHttpClientProvider {
  okhttp3.OkHttpClient client;
  com.facebook.react.modules.network.OkHttpClientFactory factory;
}

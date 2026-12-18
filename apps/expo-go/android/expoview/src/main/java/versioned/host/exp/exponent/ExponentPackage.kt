// Copyright 2015-present 650 Industries. All rights reserved.
package versioned.host.exp.exponent

import android.content.Context
import com.airbnb.android.react.lottie.LottiePackage
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager
import com.horcrux.svg.SvgPackage
import com.reactcommunity.rndatetimepicker.RNDateTimePickerPackage
import com.reactnativecommunity.netinfo.NetInfoModule
import com.reactnativecommunity.picker.RNCPickerPackage
import com.reactnativecommunity.slider.ReactSliderPackage
import com.reactnativekeyboardcontroller.KeyboardControllerModule
import com.reactnativekeyboardcontroller.KeyboardControllerPackage
import com.reactnativepagerview.PagerViewPackage
import com.reactnativestripesdk.StripeSdkPackage
import com.rnmaps.maps.MapsPackage
import com.reactnative.skia.RNSkiaPackage
import com.swmansion.gesturehandler.RNGestureHandlerPackage
import com.swmansion.gesturehandler.react.RNGestureHandlerModule
import com.swmansion.rnscreens.RNScreensPackage
import com.th3rdwave.safeareacontext.SafeAreaContextModule
import com.th3rdwave.safeareacontext.SafeAreaContextPackage
import expo.modules.adapters.react.ReactModuleRegistryProvider
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.SingletonModule
import expo.modules.kotlin.ModulesProvider
import expo.modules.manifests.core.Manifest
import fr.greweb.reactnativeviewshot.RNViewShotModule
import host.exp.exponent.analytics.EXL
import host.exp.exponent.kernel.ExperienceKey
import host.exp.exponent.kernel.KernelConstants
import host.exp.exponent.kernel.KernelProvider
import host.exp.exponent.utils.ScopedContext
import org.json.JSONException
import org.reactnative.maskedview.RNCMaskedViewPackage
import versioned.host.exp.exponent.modules.api.KeyboardModule
import versioned.host.exp.exponent.modules.api.PedometerModule
import versioned.host.exp.exponent.modules.api.ScreenOrientationModule
import versioned.host.exp.exponent.modules.api.URLHandlerModule
import versioned.host.exp.exponent.modules.api.notifications.NotificationsModule
import versioned.host.exp.exponent.modules.api.webview.ScopedRNCWebViewManager
import versioned.host.exp.exponent.modules.api.webview.ScopedRNCWebViewModule
import versioned.host.exp.exponent.modules.api.webview.ScopedWebViewFileAccessPolicy
import versioned.host.exp.exponent.modules.internal.ExponentAsyncStorageModule
import versioned.host.exp.exponent.modules.internal.ExponentUnsignedAsyncStorageModule
import versioned.host.exp.exponent.modules.test.ExponentTestNativeModule
import versioned.host.exp.exponent.modules.universal.ExpoModuleRegistryAdapter
import versioned.host.exp.exponent.modules.universal.ScopedModuleRegistryAdapter
import java.io.UnsupportedEncodingException

// This is an Expo module but not a unimodule
class ExponentPackage : ReactPackage {
  private val experienceProperties: Map<String, Any?>
  private val manifest: Manifest
  private val moduleRegistryAdapter: ScopedModuleRegistryAdapter

  constructor(
    experienceProperties: Map<String, Any?>,
    manifest: Manifest,
    expoPackages: List<Package>?,
    delegate: ExponentPackageDelegate?,
    singletonModules: List<SingletonModule>
  ) {
    this.experienceProperties = experienceProperties
    this.manifest = manifest
    val packages = expoPackages ?: ExperiencePackagePicker.packages(manifest)
    // Delegate may not be null only when the app is detached
    moduleRegistryAdapter = createModuleRegistryAdapter(delegate, singletonModules, packages)
  }

  private fun createModuleRegistryAdapter(
    delegate: ExponentPackageDelegate?,
    singletonModules: List<SingletonModule>,
    packages: List<Package>
  ): ScopedModuleRegistryAdapter {
    var registryAdapter: ScopedModuleRegistryAdapter? = null
    if (delegate != null) {
      registryAdapter = delegate.getScopedModuleRegistryAdapterForPackages(packages, singletonModules)
    }
    if (registryAdapter == null) {
      registryAdapter = createDefaultModuleRegistryAdapterForPackages(packages, singletonModules, ExperiencePackagePicker)
    }
    return registryAdapter
  }

  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> {
    val isVerified = manifest.isVerified()
    val nativeModules: MutableList<NativeModule> = mutableListOf(
      URLHandlerModule(reactContext),
      KeyboardModule(reactContext)
    )
    nativeModules.add(
      if (isVerified) {
        ExponentAsyncStorageModule(reactContext, manifest)
      } else {
        ExponentUnsignedAsyncStorageModule(reactContext)
      }
    )

    if (isVerified) {
      try {
        val experienceKey = ExperienceKey.fromManifest(manifest)
        val scopedContext = ScopedContext(reactContext, experienceKey)
        nativeModules.add(NotificationsModule(reactContext, experienceKey, manifest.getStableLegacyID(), manifest.getEASProjectID()))
        nativeModules.add(RNViewShotModule(reactContext, scopedContext.cacheDir, scopedContext.externalCacheDir))
        nativeModules.add(ExponentTestNativeModule(reactContext))
        nativeModules.add(PedometerModule(reactContext))
        nativeModules.add(SafeAreaContextModule(reactContext))
        nativeModules.add(ScreenOrientationModule(reactContext))
        nativeModules.add(RNGestureHandlerModule(reactContext))
        nativeModules.add(ScopedRNCWebViewModule(reactContext, experienceKey))
        nativeModules.add(NetInfoModule(reactContext))
        nativeModules.add(KeyboardControllerModule(reactContext))
        nativeModules.addAll(svgPackage.getReactModuleInfoProvider().getReactModuleInfos().values.mapNotNull { svgPackage.getModule(it.name, reactContext) })
        nativeModules.addAll(mapsPackage.getReactModuleInfoProvider().getReactModuleInfos().values.mapNotNull { mapsPackage.getModule(it.name, reactContext) })
        nativeModules.addAll(dateTimePackage.getReactModuleInfoProvider().getReactModuleInfos().values.mapNotNull { dateTimePackage.getModule(it.name, reactContext) })
        nativeModules.addAll(stripePackage.getReactModuleInfoProvider().getReactModuleInfos().values.mapNotNull { stripePackage.getModule(it.name, reactContext) })
        nativeModules.addAll(skiaPackage.getReactModuleInfoProvider().getReactModuleInfos().values.mapNotNull { skiaPackage.getModule(it.name, reactContext) })

        // Call to create native modules has to be at the bottom --
        // -- ExpoModuleRegistryAdapter uses the list of native modules
        // to create Bindings for internal modules.
        nativeModules.addAll(
          moduleRegistryAdapter.createNativeModules(
            scopedContext,
            experienceKey,
            experienceProperties,
            manifest,
            nativeModules
          )
        )
      } catch (e: JSONException) {
        EXL.e(TAG, e.toString())
      } catch (e: UnsupportedEncodingException) {
        EXL.e(TAG, e.toString())
      }
    }
    return nativeModules
  }

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> {
    val viewManagers = mutableListOf<ViewManager<*, *>>()

    // Add view manager from 3rd party library packages.
    addViewManagersFromPackages(
      reactContext,
      viewManagers,
      listOf(
        SvgPackage(),
        LottiePackage(),
        MapsPackage(),
        RNGestureHandlerPackage(),
        RNScreensPackage(),
        RNDateTimePickerPackage(),
        RNCMaskedViewPackage(),
        RNCPickerPackage(),
        ReactSliderPackage(),
        PagerViewPackage(),
        SafeAreaContextPackage(),
        stripePackage,
        skiaPackage,
        KeyboardControllerPackage()
      )
    )
    try {
      val experienceKey = ExperienceKey.fromManifest(manifest)
      val scopedContext = ScopedContext(reactContext, experienceKey)
      val manifestUrl = experienceProperties[KernelConstants.MANIFEST_URL_KEY] as? String
      val localAssetFiles = manifestUrl?.let { url ->
        runCatching { KernelProvider.instance.getAppLoaderForManifestUrl(url)?.launcher?.localAssetFiles }.getOrNull()
      }
      val allowedAssetFiles = ScopedWebViewFileAccessPolicy.filesFromLocalAssetMap(localAssetFiles)
      viewManagers.add(
        ScopedRNCWebViewManager(
          experienceKey,
          ScopedWebViewFileAccessPolicy(scopedContext, experienceKey, allowedAssetFiles)
        )
      )
    } catch (e: JSONException) {
      EXL.e(TAG, e.toString())
    } catch (e: UnsupportedEncodingException) {
      EXL.e(TAG, e.toString())
    }
    viewManagers.addAll(moduleRegistryAdapter.createViewManagers(reactContext))
    return viewManagers
  }

  private fun addViewManagersFromPackages(
    reactContext: ReactApplicationContext,
    viewManagers: MutableList<ViewManager<*, *>>,
    packages: List<ReactPackage>
  ) {
    for (pack in packages) {
      viewManagers.addAll(pack.createViewManagers(reactContext))
    }
  }

  private fun createDefaultModuleRegistryAdapterForPackages(
    packages: List<Package>,
    singletonModules: List<SingletonModule>?,
    modulesProvider: ModulesProvider? = null
  ): ExpoModuleRegistryAdapter {
    return ExpoModuleRegistryAdapter(ReactModuleRegistryProvider(packages, singletonModules), modulesProvider)
  }

  companion object {
    private val TAG = ExponentPackage::class.java.simpleName

    private val singletonModules = mutableListOf<SingletonModule>()
    private val singletonModulesClasses = mutableSetOf<Class<*>>()

    // Need to avoid initializing duplicated packages
    private val stripePackage = StripeSdkPackage()
    private val skiaPackage = RNSkiaPackage()
    private val mapsPackage = MapsPackage()
    private val dateTimePackage = RNDateTimePickerPackage()
    private val svgPackage = SvgPackage()

    fun getOrCreateSingletonModules(
      context: Context?,
      manifest: Manifest?,
      providedExpoPackages: List<Package>?
    ): List<SingletonModule> {
      val expoPackages = providedExpoPackages ?: ExperiencePackagePicker.packages(manifest)

      for (expoPackage in expoPackages) {
        // For now we just accumulate more and more singleton modules,
        // but in fact we should only return singleton modules from the requested
        // unimodules. This solution also unnecessarily creates singleton modules
        // which are going to be deallocated in a tick, but there's no better solution
        // without a bigger-than-minimal refactor. In SDK32 the only singleton module
        // is TaskService which is safe to initialize more than once.
        val packageSingletonModules = expoPackage.createSingletonModules(context)
        for (singletonModule in packageSingletonModules) {
          if (!singletonModulesClasses.contains(singletonModule.javaClass)) {
            singletonModules.add(singletonModule)
            singletonModulesClasses.add(singletonModule.javaClass)
          }
        }
      }

      return singletonModules
    }
  }
}

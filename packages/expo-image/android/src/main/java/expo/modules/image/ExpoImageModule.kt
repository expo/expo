package expo.modules.image

import android.graphics.Bitmap
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.util.Base64
import android.util.Log
import androidx.core.graphics.drawable.toBitmap
import androidx.core.graphics.drawable.toBitmapOrNull
import androidx.core.view.doOnDetach
import com.bumptech.glide.Glide
import com.bumptech.glide.load.DataSource
import com.bumptech.glide.load.engine.DiskCacheStrategy
import com.bumptech.glide.load.engine.GlideException
import com.bumptech.glide.load.model.GlideUrl
import com.bumptech.glide.load.model.Headers
import com.bumptech.glide.load.model.LazyHeaders
import com.bumptech.glide.load.resource.gif.GifDrawable as GlideGifDrawable
import com.bumptech.glide.request.RequestListener
import com.bumptech.glide.request.target.Target
import com.bumptech.glide.signature.EmptySignature
import com.github.penfeizhou.animation.apng.APNGDrawable
import com.github.penfeizhou.animation.gif.GifDrawable as APNGGifDrawable
import com.github.penfeizhou.animation.webp.WebPDrawable
import expo.modules.image.blurhash.BlurhashEncoder
import expo.modules.image.enums.ContentFit
import expo.modules.image.enums.Priority
import expo.modules.image.events.ImageLoadFailure
import expo.modules.image.records.CachePolicy
import expo.modules.image.records.ContentPosition
import expo.modules.image.records.DecodeFormat
import expo.modules.image.records.DecodedSource
import expo.modules.image.records.ImageLoadOptions
import expo.modules.image.records.ImageTransition
import expo.modules.image.okhttp.GlideUrlWithCustomCacheKey
import expo.modules.image.records.SourceMap
import expo.modules.image.thumbhash.ThumbhashEncoder
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.sharedobjects.SharedRef
import expo.modules.kotlin.types.Either
import expo.modules.kotlin.types.EitherOfThree
import expo.modules.kotlin.types.toKClass
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream
import java.net.URL

class ExpoImageModule : Module() {
  // Whether JS subscribed to `imageLoaded` and `imageLoadFailed`. Skips the per-image-load bridge
  // hop when nothing is listening
  @Volatile
  private var hasImageLoadedListener = false

  @Volatile
  private var hasImageLoadFailedListener = false

  override fun definition() = ModuleDefinition {
    Name("ExpoImage")

    Events("imageLoaded", "imageLoadFailed")

    OnStartObserving("imageLoaded") { hasImageLoadedListener = true }
    OnStopObserving("imageLoaded") { hasImageLoadedListener = false }
    OnStartObserving("imageLoadFailed") { hasImageLoadFailedListener = true }
    OnStopObserving("imageLoadFailed") { hasImageLoadFailedListener = false }

    OnCreate {
      appContext.reactContext?.registerComponentCallbacks(ExpoImageComponentCallbacks)
    }

    OnDestroy {
      appContext.reactContext?.unregisterComponentCallbacks(ExpoImageComponentCallbacks)
    }

    AsyncFunction("prefetch") { urls: List<String>, cachePolicy: CachePolicy, headersMap: Map<String, String>?, promise: Promise ->
      val context = appContext.reactContext ?: return@AsyncFunction false

      var imagesLoaded = 0
      var settled = false

      val headers = headersMap?.let {
        LazyHeaders.Builder().apply {
          it.forEach { (key, value) ->
            addHeader(key, value)
          }
        }.build()
      } ?: Headers.DEFAULT

      fun <T : Any> createListener(): RequestListener<T> =
        object : RequestListener<T> {
          override fun onLoadFailed(
            e: GlideException?,
            model: Any?,
            target: Target<T>,
            isFirstResource: Boolean
          ): Boolean {
            if (!settled) {
              settled = true
              promise.resolve(false)
            }
            return true
          }

          override fun onResourceReady(
            resource: T,
            model: Any,
            target: Target<T>,
            dataSource: DataSource,
            isFirstResource: Boolean
          ): Boolean {
            imagesLoaded++

            if (!settled && imagesLoaded == urls.size) {
              settled = true
              promise.resolve(true)
            }
            return true
          }
        }

      urls.forEach {
        val model = GlideUrl(it, headers)
        if (cachePolicy == CachePolicy.DISK || cachePolicy == CachePolicy.MEMORY_AND_DISK) {
          // Only download the data to the disk cache. An image view loads the image with its own size and options,
          // so it can't read an image decoded here from the memory cache. It decodes the downloaded data instead.
          Glide
            .with(context)
            .download(model)
            .listener(createListener())
            .submit()
          return@forEach
        }

        Glide
          .with(context)
          .load(model) //  Use `load` instead of `download` to store the asset in the memory cache
          // We added `quality` and `downsample` to create the same cache key as in final image load.
          .encodeQuality(100)
          .downsample(NoopDownsampleStrategy)
          .customize(`when` = cachePolicy == CachePolicy.MEMORY) {
            diskCacheStrategy(DiskCacheStrategy.NONE)
          }
          .listener(createListener())
          .submit()
      }
    }

    AsyncFunction("writeToCacheAsync") Coroutine { source: Either<URL, Image>, cacheKey: String ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()

      val isImageRef = source.`is`(Image::class)

      val localFilePath = withContext(Dispatchers.IO) {
        if (isImageRef) {
          // The ref carries no original encoded data, so re-encode the drawable into a temporary file.
          val bitmap = source.get(Image::class).ref.toBitmap()
          val tempFile = File.createTempFile("expo-image-cache-seed", null, context.cacheDir)
          try {
            FileOutputStream(tempFile).use { output ->
              bitmap.compress(Bitmap.CompressFormat.PNG, 100, output)
            }
          } catch (e: Exception) {
            tempFile.delete()
            throw WriteToCacheEncodeException()
          }
          return@withContext tempFile
        }

        val url = source.get(URL::class)
        if (url.protocol != "file") {
          throw WriteToCacheRemoteSourceException(url.toString())
        }
        val file = File(url.toURI())
        if (!file.exists()) {
          throw WriteToCacheReadException(file.absolutePath)
        }
        return@withContext file
      }

      try {
        // A non-empty URI is required by `GlideUrl`, but only the cache key affects the disk cache key.
        val model = GlideUrlWithCustomCacheKey(
          uri = localFilePath.toURI().toString(),
          headers = Headers.DEFAULT,
          cacheKey = cacheKey,
          localFilePath = localFilePath.absolutePath
        )

        withContext(Dispatchers.IO) {
          Glide
            .with(context)
            .asFile()
            .load(model)
            .diskCacheStrategy(DiskCacheStrategy.DATA)
            .signature(EmptySignature.obtain())
            .submit()
            .get()
        }
      } finally {
        if (isImageRef) {
          localFilePath.delete()
        }
      }
    }

    AsyncFunction("loadAsync") Coroutine { source: SourceMap, options: ImageLoadOptions? ->
      val image = ImageLoadTask(appContext, source, options ?: ImageLoadOptions()).load()
      emitImageLoaded(source.uri ?: "", image.ref.intrinsicWidth, image.ref.intrinsicHeight)
      image
    }

    suspend fun generatePlaceholder(
      source: Either<URL, Image>,
      encoder: (Bitmap) -> String
    ): String {
      val image = source.let {
        if (it.`is`(Image::class)) {
          it.get(Image::class)
        } else {
          ImageLoadTask(appContext, SourceMap(uri = it.get(URL::class).toString()), ImageLoadOptions()).load()
        }
      }
      return withContext(Dispatchers.Default) {
        encoder(image.ref.toBitmap())
      }
    }

    AsyncFunction("generateBlurhashAsync") Coroutine { source: Either<URL, Image>, numberOfComponents: Pair<Int, Int> ->
      generatePlaceholder(source) { bitmap ->
        BlurhashEncoder.encode(bitmap, numberOfComponents)
      }
    }

    AsyncFunction("generateThumbhashAsync") Coroutine { source: Either<URL, Image> ->
      generatePlaceholder(source) { bitmap ->
        Base64.encodeToString(
          ThumbhashEncoder.encode(bitmap),
          Base64.NO_WRAP
        )
      }
    }

    Class(Image::class) {
      Property("width") { image: Image ->
        image.ref.intrinsicWidth
      }
      Property("height") { image: Image ->
        image.ref.intrinsicHeight
      }
      Property("scale") { image: Image ->
        // Not relying on `2x` in the filename, but want to make the following true:
        //  If you multiply the logical size of the image by this value, you get the dimensions of the image in pixels.
        val screenDensity = appContext.reactContext?.resources?.displayMetrics?.density ?: 1f
        (image.ref.toBitmapOrNull()?.density ?: 1) / (screenDensity * 160.0f)
      }
      Property("isAnimated") { image: Image ->
        if (image.ref is APNGGifDrawable || image.ref is GlideGifDrawable) {
          return@Property true
        }
        if (image.ref is APNGDrawable) {
          return@Property true
        }
        if (image.ref is WebPDrawable) {
          return@Property true
        }
        false
      }
      Property<Any?>("mediaType") { ->
        null // not easily supported on Android https://github.com/bumptech/glide/issues/1378#issuecomment-236879983
      }
    }

    AsyncFunction("clearMemoryCache") {
      val activity = appContext.currentActivity ?: return@AsyncFunction false
      Glide.get(activity).clearMemory()
      return@AsyncFunction true
    }.runOnQueue(Queues.MAIN)

    AsyncFunction<Boolean>("clearDiskCache") {
      val activity = appContext.currentActivity ?: return@AsyncFunction false
      activity.let {
        Glide.get(activity).clearDiskCache()
      }

      return@AsyncFunction true
    }

    AsyncFunction("getCachePathAsync") { cacheKey: String ->
      val context = appContext.reactContext ?: return@AsyncFunction null

      val glideUrl = GlideUrl(cacheKey)
      val target = Glide.with(context).asFile().load(glideUrl).onlyRetrieveFromCache(true).submit()

      return@AsyncFunction try {
        val file = target.get()
        file.absolutePath
      } catch (_: Exception) {
        null
      }
    }

    AsyncFunction("readFromCacheAsync") Coroutine { cacheKey: String ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()

      withContext(Dispatchers.IO) {
        try {
          val drawable = Glide
            .with(context)
            .load(GlideUrl(cacheKey))
            .onlyRetrieveFromCache(true)
            .submit()
            .get()
          return@withContext Image(drawable)
        } catch (exception: Exception) {
          // `onlyRetrieveFromCache` makes Glide fail the request when the image isn't cached, which
          // is the expected miss path. A decode failure of a corrupt or partial cached entry surfaces
          // here too, so log it to keep that case diagnosable rather than indistinguishable from a miss.
          Log.d("ExpoImage", "readFromCacheAsync failed for key \"$cacheKey\"", exception)
          return@withContext null
        }
      }
    }

    View(ExpoImageViewWrapper::class) {
      Events(
        "onLoadStart",
        "onProgress",
        "onError",
        "onLoad",
        "onDisplay"
      )

      Prop("source") { view: ExpoImageViewWrapper, sources: EitherOfThree<List<SourceMap>, SharedRef<Drawable>, SharedRef<Bitmap>>? ->
        if (sources == null) {
          view.sources = emptyList()
          return@Prop
        }

        if (sources.`is`(toKClass<List<SourceMap>>())) {
          view.sources = sources.get(toKClass<List<SourceMap>>())
          return@Prop
        }

        if (sources.`is`(toKClass<SharedRef<Drawable>>())) {
          val drawable = sources.get(toKClass<SharedRef<Drawable>>()).ref
          view.sources = listOf(DecodedSource(drawable))
          return@Prop
        }

        val bitmap = sources.get(toKClass<SharedRef<Bitmap>>()).ref
        val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
        val drawable = BitmapDrawable(context.resources, bitmap)
        view.sources = listOf(DecodedSource(drawable))
      }

      Prop("contentFit") { view: ExpoImageViewWrapper, contentFit: ContentFit? ->
        view.contentFit = contentFit ?: ContentFit.Cover
      }

      Prop("placeholderContentFit") { view: ExpoImageViewWrapper, placeholderContentFit: ContentFit? ->
        view.placeholderContentFit = placeholderContentFit ?: ContentFit.ScaleDown
      }

      Prop("contentPosition") { view: ExpoImageViewWrapper, contentPosition: ContentPosition? ->
        view.contentPosition = contentPosition ?: ContentPosition.center
      }

      Prop("blurRadius") { view: ExpoImageViewWrapper, blurRadius: Int? ->
        view.blurRadius = blurRadius?.takeIf { it > 0 }
      }

      Prop("transition") { view: ExpoImageViewWrapper, transition: ImageTransition? ->
        view.transition = transition
      }

      Prop("tintColor") { view: ExpoImageViewWrapper, color: Int? ->
        view.tintColor = color
      }

      Prop("svgVariables") { view: ExpoImageViewWrapper, variables: Map<String, String>? ->
        view.svgVariables = variables
      }

      Prop("placeholder") { view: ExpoImageViewWrapper, placeholder: List<SourceMap>? ->
        view.placeholders = placeholder ?: emptyList()
      }

      Prop("accessible") { view: ExpoImageViewWrapper, accessible: Boolean? ->
        view.accessible = accessible == true
      }

      Prop("accessibilityLabel") { view: ExpoImageViewWrapper, accessibilityLabel: String? ->
        view.accessibilityLabel = accessibilityLabel
      }

      Prop("focusable") { view: ExpoImageViewWrapper, isFocusable: Boolean? ->
        view.isFocusableProp = isFocusable == true
      }

      Prop("priority") { view: ExpoImageViewWrapper, priority: Priority? ->
        view.priority = priority ?: Priority.NORMAL
      }

      Prop("cachePolicy") { view: ExpoImageViewWrapper, cachePolicy: CachePolicy? ->
        view.cachePolicy = cachePolicy ?: CachePolicy.DISK
      }

      Prop("recyclingKey") { view: ExpoImageViewWrapper, recyclingKey: String? ->
        view.recyclingKey = recyclingKey
      }

      Prop("allowDownscaling") { view: ExpoImageViewWrapper, allowDownscaling: Boolean? ->
        view.allowDownscaling = allowDownscaling != false
      }

      Prop("autoplay") { view: ExpoImageViewWrapper, autoplay: Boolean? ->
        view.autoplay = autoplay != false
      }

      Prop("decodeFormat") { view: ExpoImageViewWrapper, format: DecodeFormat? ->
        view.decodeFormat = format ?: DecodeFormat.ARGB_8888
      }

      AsyncFunction("startAnimating") { view: ExpoImageViewWrapper ->
        view.setIsAnimating(true)
      }

      AsyncFunction("stopAnimating") { view: ExpoImageViewWrapper ->
        view.setIsAnimating(false)
      }

      AsyncFunction("lockResourceAsync") { view: ExpoImageViewWrapper ->
        view.lockResource = true
      }

      AsyncFunction("unlockResourceAsync") { view: ExpoImageViewWrapper ->
        view.lockResource = false
      }

      AsyncFunction("reloadAsync") { view: ExpoImageViewWrapper ->
        view.shouldRerender = true
        view.rerenderIfNeeded(force = true)
      }

      OnViewDidUpdateProps { view: ExpoImageViewWrapper ->
        view.rerenderIfNeeded()
      }

      OnViewDestroys { view: ExpoImageViewWrapper ->
        view.doOnDetach {
          view.onViewDestroys()
        }
      }
    }
  }

  fun emitImageLoaded(url: String, width: Int, height: Int) {
    if (!hasImageLoadedListener || width <= 0 || height <= 0 || url.isEmpty()) {
      return
    }
    sendEvent(
      "imageLoaded",
      mapOf(
        "url" to url,
        "width" to width,
        "height" to height
      )
    )
  }

  fun emitImageLoadFailed(url: String, exception: GlideException?) {
    if (!hasImageLoadFailedListener || url.isEmpty()) {
      return
    }
    val failure = ImageLoadFailure.from(exception) ?: return
    sendEvent("imageLoadFailed", failure.toEventPayload(url))
  }
}

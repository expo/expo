package expo.modules.image.events

import android.content.ContentResolver
import android.graphics.drawable.Animatable
import android.graphics.drawable.Drawable
import android.net.Uri
import android.util.Log
import com.bumptech.glide.load.DataSource
import com.bumptech.glide.load.engine.GlideException
import com.bumptech.glide.load.resource.bitmap.DownsampleStrategy
import com.bumptech.glide.request.RequestListener
import com.bumptech.glide.request.target.Target
import expo.modules.image.ContentFitDownsampleStrategy
import expo.modules.image.ExpoImageModule
import expo.modules.image.ExpoImageViewWrapper
import expo.modules.image.ImageViewWrapperTarget
import expo.modules.image.decodedsource.DecodedModel
import expo.modules.image.enums.ImageCacheType
import expo.modules.image.records.ImageErrorEvent
import expo.modules.image.records.ImageLoadEvent
import expo.modules.image.records.ImageSource
import expo.modules.image.svg.SVGPictureDrawable
import kotlinx.coroutines.launch
import java.lang.ref.WeakReference
import java.util.Locale

class GlideRequestListener(
  private val expoImageViewWrapper: WeakReference<ExpoImageViewWrapper>,
  private val downsampleStrategy: DownsampleStrategy
) : RequestListener<Drawable> {
  override fun onLoadFailed(
    e: GlideException?,
    model: Any?,
    target: Target<Drawable>,
    isFirstResource: Boolean
  ): Boolean {
    // A null source is valid while displaying only a placeholder. Glide treats its
    // empty main request as a failure, but there is no image load error to report.
    if (model == null) {
      return false
    }
    val errorMessage = e
      ?.message
      // Glide always append that line to the end of the message.
      // It's not possible to call `logRootCauses` from the JS, so we decided to remove it.
      ?.removeSuffix("\n call GlideException#logRootCauses(String) for more detail")
      ?: "Unknown error"

    // Glide is still inside its failure callback here, so it forbids starting or clearing loads.
    // Dispatching the event synchronously lets event listeners (e.g. Reanimated) mount a layout
    // change that resizes this view and restarts or clears the failed request, so Glide throws.
    // Post the event, like `onLoad` in `onResourceReady`.
    val imageWrapper = expoImageViewWrapper.get()
    if (imageWrapper != null) {
      val appContext = imageWrapper.appContext
      appContext.mainQueue.launch {
        imageWrapper.onError.invoke(ImageErrorEvent(errorMessage))
        if (model !is DecodedModel) {
          appContext.registry
            .getModule<ExpoImageModule>()
            ?.emitImageLoadFailed(model.toString(), e)
        }
      }
    }

    Log.e("ExpoImage", errorMessage)
    e?.logRootCauses("ExpoImage")
    return false
  }

  override fun onResourceReady(
    resource: Drawable,
    model: Any,
    target: Target<Drawable>,
    dataSource: DataSource,
    isFirstResource: Boolean
  ): Boolean {
    val intrinsicWidth = (resource as? SVGPictureDrawable)?.svgIntrinsicWidth
      ?: resource.intrinsicWidth
    val intrinsicHeight = (resource as? SVGPictureDrawable)?.svgIntrinsicHeight
      ?: resource.intrinsicHeight

    // Bundled resources are always instantly available, so treat them as memory hits for
    // `transition.skipOnCacheHit`, matching iOS. The `onLoad` event keeps the real cache tier.
    val isBundledResource = model is Uri && model.scheme == ContentResolver.SCHEME_ANDROID_RESOURCE
    (target as? ImageViewWrapperTarget)?.cacheType = if (isBundledResource) {
      ImageCacheType.MEMORY
    } else {
      ImageCacheType.fromNativeValue(dataSource)
    }

    // `resource` is already scaled down to the view by the content-fit downsample strategy of this
    // request, which records the size of the source it decoded. `imageLoaded` reports that size, so
    // an image much larger than the screen is still flagged when its view is small. Requests that
    // the strategy did not decode report the size of `resource`.
    val contentFitStrategy = downsampleStrategy as? ContentFitDownsampleStrategy
    val loadedWidth = contentFitStrategy?.decodedSourceWidth?.takeIf { it > 0 } ?: intrinsicWidth
    val loadedHeight = contentFitStrategy?.decodedSourceHeight?.takeIf { it > 0 } ?: intrinsicHeight

    val imageWrapper = expoImageViewWrapper.get() ?: return false
    val appContext = imageWrapper.appContext
    appContext.mainQueue.launch {
      imageWrapper.onLoad.invoke(
        ImageLoadEvent(
          cacheType = ImageCacheType.fromNativeValue(dataSource).name.lowercase(Locale.getDefault()),
          source = ImageSource(
            url = model.toString(),
            width = intrinsicWidth,
            height = intrinsicHeight,
            mediaType = null, // TODO(@lukmccall): add mediaType
            isAnimated = resource is Animatable
          )
        )
      )

      // The observe check needs a real URL (`model.toString()`). An in-memory `DecodedModel` —
      // used when `source` is a `SharedRef<Drawable>`/`SharedRef<Bitmap>` instead of a URL.
      if (model !is DecodedModel) {
        appContext.registry
          .getModule<ExpoImageModule>()
          ?.emitImageLoaded(model.toString(), loadedWidth, loadedHeight)
      }
    }

    return false
  }
}

// Copyright 2022-present 650 Industries. All rights reserved.

import ExpoModulesCore
internal import SDWebImage
internal import SDWebImageSVGCoder

#if canImport(SDWebImageAVIFCoder)
internal import SDWebImageAVIFCoder
#endif

public final class ImageModule: Module {
  // Loads through `SDImageLoadersManager`, like `<Image>`, so prefetches use the same loaders. It is created on first
  // use, because it also creates the shared image cache, which takes time at app launch. Only `prefetch` reads it, and
  // async functions run on one serial queue, so the lazy initialization doesn't race.
  private lazy var prefetcher = SDWebImagePrefetcher(
    imageManager: SDWebImageManager(cache: SDImageCache.shared, loader: SDImageLoadersManager.shared)
  )

  // Whether JS subscribed to `imageLoaded` and `imageLoadFailed`. Skips the per-image-load bridge
  // hop when nothing is listening
  private let hasImageLoadedListener = Mutex(false)
  private let hasImageLoadFailedListener = Mutex(false)

  public func definition() -> ModuleDefinition {
    Name("ExpoImage")

    Events("imageLoaded", "imageLoadFailed")

    OnStartObserving("imageLoaded") { self.hasImageLoadedListener.withLock { $0 = true } }
    OnStopObserving("imageLoaded") { self.hasImageLoadedListener.withLock { $0 = false } }
    OnStartObserving("imageLoadFailed") { self.hasImageLoadFailedListener.withLock { $0 = true } }
    OnStopObserving("imageLoadFailed") { self.hasImageLoadFailedListener.withLock { $0 = false } }

    OnCreate {
      ImageModule.registerCoders()
      ImageModule.registerLoaders()
    }

    View(ImageView.self) {
      Events(
        "onLoadStart",
        "onProgress",
        "onError",
        "onLoad",
        "onDisplay"
      )

      Prop("source") { (view: ImageView, sources: Either<[ImageSource], SharedRef<UIImage>>?) in
        view.needsReload = true
        if let imageRef: SharedRef<UIImage> = sources?.get() {
          // Unset an array of traditional sources and just render the image ref right away.
          view.sources = nil
          view.renderImageRef(imageRef.ref)
        } else {
          // Update an array of sources. Image will start loading once the all props are updated.
          view.sources = sources?.get()
          view.sourceImage = nil
        }
      }

      Prop("placeholder") { (view, placeholders: [ImageSource]?) in
        view.needsReload = true
        view.placeholderSources = placeholders ?? []
      }

      Prop("contentFit") { (view, contentFit: ContentFit?) in
        view.needsReload = true
        view.contentFit = contentFit ?? .cover
      }

      Prop("placeholderContentFit") { (view, placeholderContentFit: ContentFit?) in
        view.needsReload = true
        view.placeholderContentFit = placeholderContentFit ?? .scaleDown
      }

      Prop("contentPosition") { (view, contentPosition: ContentPosition?) in
        view.needsReload = true
        view.contentPosition = contentPosition ?? .center
      }

      Prop("transition") { (view, transition: ImageTransition?) in
        view.needsReload = true
        view.transition = transition
      }

      Prop("blurRadius") { (view, blurRadius: Double?) in
        view.needsReload = true
        let radius = blurRadius ?? .zero
        // the implementation uses Apple's CIGaussianBlur internally
        // we divide the radius to achieve more consistent cross-platform appearance
        // the value was found experimentally
        view.blurRadius = radius / 2.0
      }

      Prop("tintColor") { (view, tintColor: UIColor?) in
        view.needsReload = true
        view.imageTintColor = tintColor
      }

      Prop("svgVariables") { (view, svgVariables: [String: String]?) in
        view.needsReload = true
        view.svgVariables = svgVariables
      }

      Prop("priority") { (view, priority: ImagePriority?) in
        view.needsReload = true
        view.loadingOptions.remove([.lowPriority, .highPriority])

        if let priority = priority?.toSDWebImageOptions() {
          view.loadingOptions.insert(priority)
        }
      }

      Prop("cachePolicy") { (view, cachePolicy: ImageCachePolicy?) in
        view.needsReload = true
        view.cachePolicy = cachePolicy ?? .disk
      }

      Prop("enableLiveTextInteraction") { (view, enableLiveTextInteraction: Bool?) in
        view.needsReload = true
        #if !os(tvOS)
        view.enableLiveTextInteraction = enableLiveTextInteraction ?? false
        #endif
      }

      Prop("accessible") { (view, accessible: Bool?) in
        view.needsReload = true
        view.sdImageView.isAccessibilityElement = accessible ?? false
      }

      Prop("accessibilityLabel") { (view, label: String?) in
        view.needsReload = true
        view.sdImageView.accessibilityLabel = label
      }

      Prop("accessibilityElementsHidden") { (view, hidden: Bool?) in
        view.needsReload = true
        view.accessibilityElementsHidden = hidden ?? false
        view.sdImageView.accessibilityElementsHidden = hidden ?? false
      }

      Prop("recyclingKey") { (view, key: String?) in
        view.needsReload = true
        view.recyclingKey = key
      }

      Prop("allowDownscaling") { (view, allowDownscaling: Bool?) in
        view.needsReload = true
        view.allowDownscaling = allowDownscaling ?? true
      }

      Prop("autoplay") { (view, autoplay: Bool?) in
        view.needsReload = true
        view.autoplay = autoplay ?? true
      }

      Prop("sfEffect") { (view, sfEffect: [SFSymbolEffect]?) in
        view.needsReload = true
        view.sfEffect = sfEffect
      }

      Prop("symbolWeight") { (view, symbolWeight: String?) in
        view.needsReload = true
        view.symbolWeight = symbolWeight
      }

      Prop("symbolSize") { (view, symbolSize: Double?) in
        view.needsReload = true
        view.symbolSize = symbolSize
      }

      Prop("useAppleWebpCodec", true) { (view, useAppleWebpCodec: Bool) in
        view.needsReload = true
        view.useAppleWebpCodec = useAppleWebpCodec
      }

      Prop("enforceEarlyResizing", false) { (view, enforceEarlyResizing: Bool) in
        view.needsReload = true
        view.enforceEarlyResizing = enforceEarlyResizing
      }

      Prop("preferHighDynamicRange", false) { (view, preferHighDynamicRange: Bool) in
        view.needsReload = true
        if #available(iOS 17.0, macCatalyst 17.0, tvOS 17.0, *) {
          view.sdImageView.preferredImageDynamicRange = preferHighDynamicRange ? .constrainedHigh : .unspecified
        }
      }

      AsyncFunction("startAnimating") { (view: ImageView) in
        if view.isSFSymbolSource {
          view.startSymbolAnimation()
        } else {
          view.sdImageView.startAnimating()
        }
      }

      AsyncFunction("stopAnimating") { (view: ImageView) in
        if view.isSFSymbolSource {
          view.stopSymbolAnimation()
        } else {
          view.sdImageView.stopAnimating()
        }
      }

      AsyncFunction("lockResourceAsync") { (view: ImageView) in
        view.lockResource = true
      }

      AsyncFunction("unlockResourceAsync") { (view: ImageView) in
        view.lockResource = false
      }

      AsyncFunction("reloadAsync") { (view: ImageView) in
        view.reload(force: true)
      }

      OnViewDidUpdateProps { view in
        view.reloadIfNeeded()
      }
    }

    Function("configureCache") { (config: ImageCacheConfig) in
      ImageModule.configureCache(config: config)
    }

    AsyncFunction("prefetch") { (urls: [URL], cachePolicy: ImageCachePolicy, headersMap: [String: String]?, promise: Promise) in
      var context = SDWebImageContext()
      let sdCacheType = cachePolicy.toSdCacheType().rawValue
      context[.queryCacheType] = SDImageCacheType.none.rawValue
      context[.storeCacheType] = SDImageCacheType.none.rawValue
      context[.originalQueryCacheType] = sdCacheType
      context[.originalStoreCacheType] = sdCacheType
      if cachePolicy == .disk {
        context[.imageCache] = DiskOnlyImageCache.shared
      }

      var imagesLoaded = 0
      var failed = false

      if headersMap != nil {
        context[.downloadRequestModifier] = SDWebImageDownloaderRequestModifier(headers: headersMap)
      }

      urls.forEach { url in
        self.prefetcher.prefetchURLs([url], context: context, progress: nil, completed: { _, skipped in
          if skipped > 0 && !failed {
            failed = true
            promise.resolve(false)
          } else {
            imagesLoaded = imagesLoaded + 1
            if imagesLoaded == urls.count {
              promise.resolve(true)
            }
          }
        })
      }
    }

    AsyncFunction("generateBlurhashAsync") { (source: Either<Image, URL>, numberOfComponents: CGSize, promise: Promise) in
      let parsedNumberOfComponents = (width: Int(numberOfComponents.width), height: Int(numberOfComponents.height))
      ImageModule.generatePlaceholder(source: source, onFailure: {
        promise.reject(BlurhashGenerationException())
      }, generator: { (image: UIImage) in
        if let blurhashString = blurhash(fromImage: image, numberOfComponents: parsedNumberOfComponents) {
          promise.resolve(blurhashString)
        } else {
          promise.reject(BlurhashGenerationException())
        }
      })
    }

    AsyncFunction("generateThumbhashAsync") { (source: Either<Image, URL>, promise: Promise) in
      ImageModule.generatePlaceholder(source: source, onFailure: {
        promise.reject(ThumbhashGenerationException())
      }, generator: { (image: UIImage) in
        let blurhashString = thumbHash(fromImage: image)
        promise.resolve(blurhashString.base64EncodedString())
      })
    }

    AsyncFunction("clearMemoryCache") { () -> Bool in
      SDImageCache.shared.clearMemory()
      return true
    }

    AsyncFunction("clearDiskCache") { (promise: Promise) in
      SDImageCache.shared.clearDisk {
        promise.resolve(true)
      }
    }

    AsyncFunction("getCachePathAsync") { (cacheKey: String, promise: Promise) in
      /*
       We need to check if the image exists in the cache first since `cachePath` will
       return a path regardless of whether or not the image exists.
       */
      SDImageCache.shared.diskImageExists(withKey: cacheKey) { exists in
        if exists {
          let cachePath = SDImageCache.shared.cachePath(forKey: cacheKey)

          promise.resolve(cachePath)
        } else {
          promise.resolve(nil)
        }
      }
    }

    AsyncFunction("writeToCacheAsync") { (source: Either<Image, URL>, cacheKey: String) async throws in
      // UIImage isn't Sendable, but SDWebImage's store is internally thread-safe, so it's safe to hand off.
      nonisolated(unsafe) let image: UIImage?
      let imageData: Data?

      if let imageRef: Image = source.get() {
        // The ref carries no original encoded data, so let SDWebImage encode the image when storing.
        image = imageRef.ref
        imageData = nil
      } else if let url: URL = source.get() {
        guard url.isFileURL else {
          throw WriteToCacheRemoteSourceException(url.absoluteString)
        }
        do {
          imageData = try Data(contentsOf: url)
        } catch {
          throw WriteToCacheReadException(url.absoluteString).causedBy(error)
        }
        image = nil
      } else {
        throw WriteToCacheSourceException()
      }

      await withCheckedContinuation { continuation in
        SDImageCache.shared.store(image, imageData: imageData, forKey: cacheKey, toDisk: true) {
          continuation.resume()
        }
      }
    }

    AsyncFunction("readFromCacheAsync") { (cacheKey: String) async -> Image? in
      let cachedImage: UIImage? = await withCheckedContinuation { continuation in
        // Queries the memory cache first and falls back to disk, decoding the image if needed.
        SDImageCache.shared.queryCacheOperation(forKey: cacheKey) { image, _, _ in
          continuation.resume(returning: image)
        }
      }
      guard let cachedImage else {
        return nil
      }
      return Image(cachedImage)
    }

    AsyncFunction("loadAsync") { [weak appContext = self.appContext] (source: ImageSource, options: ImageLoadOptions?) -> Image? in
      let image = try await ImageLoadTask(source, options: options ?? ImageLoadOptions()).load()
      // Going through the `appContext` instead of capturing `self` keeps this `@Sendable async` closure from forcing 
      // the whole module to be Sendable.
      appContext?.moduleRegistry.getModule(implementing: ImageModule.self)?.emitImageLoaded(
        url: source.uri?.absoluteString ?? "",
        width: image.size.width * image.scale,
        height: image.size.height * image.scale
      )
      return Image(image)
    }

    Class(Image.self) {
      Property("width", \.ref.size.width)
      Property("height", \.ref.size.height)
      Property("scale", \.ref.scale)
      Property("isAnimated", \.isAnimated)
      Property("mediaType") { image in
        return imageFormatToMediaType(image.ref.sd_imageFormat)
      }
    }
  }

  func emitImageLoaded(url: String, width: CGFloat, height: CGFloat) {
    guard hasImageLoadedListener.withLock({ $0 }), width > 0, height > 0, !url.isEmpty else {
      return
    }
    emit(event: "imageLoaded", payload: [
      "url": url,
      "width": Double(width),
      "height": Double(height)
    ])
  }

  func emitImageLoadFailed(url: URL?, error: Error) {
    guard hasImageLoadFailedListener.withLock({ $0 }), let url, let failure = ImageLoadFailure.from(error) else {
      return
    }
    var payload: [String: Any] = ["url": url.absoluteString, "code": failure.code]
    payload["httpStatus"] = failure.httpStatus
    payload["detail"] = failure.detail
    emit(event: "imageLoadFailed", payload: payload)
  }

  static func generatePlaceholder(
    source: Either<Image, URL>,
    loader: SDImageLoader = SDImageLoadersManager.shared,
    onFailure: @escaping () -> Void,
    generator: @escaping (UIImage) -> Void
  ) {
    if let image: Image = source.get() {
      generator(image.ref)
    } else if let url: URL = source.get() {
      loader.requestImage(with: url, options: [], context: nil, progress: nil) { image, _, error, finished in
        guard finished || error != nil else {
          return
        }
        DispatchQueue.global().async {
          guard let downloadedImage = image else {
            onFailure()
            return
          }
          generator(downloadedImage)
        }
      }
    } else {
      onFailure()
    }
  }

  static func registerCoders() {
    SDImageCodersManager.shared.addCoder(WebPCoder.shared)
    SDImageCodersManager.shared.addCoder(PSDCoder.shared)
    #if canImport(SDWebImageAVIFCoder)
    // Present only when the app links libdav1d.
    SDImageCodersManager.shared.addCoder(SDImageAVIFCoder.shared)
    #else
    SDImageCodersManager.shared.addCoder(AVIFCoder.shared)
    #endif
    SDImageCodersManager.shared.addCoder(SVGCoder.shared)
    SDImageCodersManager.shared.addCoder(SDImageHEICCoder.shared)
  }

  static func registerLoaders() {
    SDImageLoadersManager.shared.addLoader(BlurhashLoader())
    SDImageLoadersManager.shared.addLoader(ThumbhashLoader())
    SDImageLoadersManager.shared.addLoader(PhotoLibraryAssetLoader())
    SDImageLoadersManager.shared.addLoader(SFSymbolLoader())
    SDImageLoadersManager.shared.addLoader(NetworkReportingImageLoader(downloader: .shared))
  }

  static func configureCache(config: ImageCacheConfig) {
    if let maxMemoryCount = config.maxMemoryCount {
      SDImageCache.shared.config.maxMemoryCount = maxMemoryCount
    }
    if let maxDiskSize = config.maxDiskSize {
      SDImageCache.shared.config.maxDiskSize = maxDiskSize
    }
    if let maxMemoryCost = config.maxMemoryCost {
      SDImageCache.shared.config.maxMemoryCost = maxMemoryCost
    }
  }
}

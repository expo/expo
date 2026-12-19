#if !os(macOS)
import ExpoModulesCore
import UniformTypeIdentifiers

@ViewProps
public struct ClipboardPasteButtonProps {
  var backgroundColor: UIColor?
  var foregroundColor: UIColor?
  var cornerStyle: CornerStyle = .capsule
  var displayMode: DisplayMode = .iconAndLabel
  var acceptedContentTypes: [AcceptedTypes] = []
  var imageOptions: GetImageOptions = GetImageOptions()
  var onPastePressed: (PasteEvent) -> Void
  var onFittingSizeChange: (ClipboardSize) -> Void
}

@available(iOS 16.0, *)
private class FittingPasteControl: UIPasteControl {
  var onIntrinsicContentSizeChange: (() -> Void)?

  override func invalidateIntrinsicContentSize() {
    super.invalidateIntrinsicContentSize()
    DispatchQueue.main.async { [weak self] in self?.onIntrinsicContentSizeChange?() }
  }
}

// The control measures itself after it appears, and Yoga sizes the view with the size of the control.
@ExpoView<ClipboardPasteButtonProps>
public final class ClipboardPasteButton: ExpoNativeView, SelfSizingNativeView {
  private var childView: UIView?
  private var reportedFittingSize: CGSize?

  public override var intrinsicContentSize: CGSize {
    // When new props make a new control that has no size yet, the view keeps the last size until the control measures
    // itself, so the view doesn't collapse.
    if let size = childView?.intrinsicContentSize, size.width > 0, size.height > 0 {
      return size
    }
    return reportedFittingSize ?? CGSize(width: UIView.noIntrinsicMetric, height: UIView.noIntrinsicMetric)
  }

  public override func layoutSubviews() {
    super.layoutSubviews()
    reportFittingSize()
  }

  public func didUpdateProps(_ diff: ClipboardPasteButtonProps.Diff) {
    if diff.changed([.backgroundColor, .foregroundColor, .cornerStyle, .displayMode, .acceptedContentTypes]) {
      update()
    }
  }

  private func reportFittingSize() {
    guard let size = childView?.intrinsicContentSize,
      size.width > 0,
      size.height > 0,
      size != reportedFittingSize else {
      return
    }
    reportedFittingSize = size
    props.onFittingSizeChange(ClipboardSize(width: size.width, height: size.height))
  }

  private func update() {
    unmountChild()
    if #available(iOS 16.0, *) {
      mountView()
    } else {
      log.error("ClipboardPasteButton is only supported on iOS 16 and above")
    }
    invalidateIntrinsicContentSize()
  }

  @available(iOS 16.0, *)
  private func mountView() {
    let configuration = UIPasteControl.Configuration()
    configuration.baseBackgroundColor = props.backgroundColor
    configuration.baseForegroundColor = props.foregroundColor
    configuration.cornerStyle = props.cornerStyle.toCornerStyle()
    configuration.displayMode = props.displayMode.toUIDisplayMode()

    let control = FittingPasteControl(configuration: configuration)
    control.onIntrinsicContentSizeChange = { [weak self] in
      self?.reportFittingSize()
      self?.invalidateIntrinsicContentSize()
    }
    control.translatesAutoresizingMaskIntoConstraints = false
    control.target = self
    setContentTypes()

    self.addSubview(control)
    childView = control

    NSLayoutConstraint.activate([
      control.topAnchor.constraint(equalTo: topAnchor),
      control.bottomAnchor.constraint(equalTo: bottomAnchor),
      control.leadingAnchor.constraint(equalTo: leadingAnchor),
      control.trailingAnchor.constraint(equalTo: trailingAnchor)
    ])
  }

  public override func canPaste(_ itemProviders: [NSItemProvider]) -> Bool {
    let acceptsHtml = props.acceptedContentTypes.contains(.html)
    let hasConformantItem = itemProviders.contains { provider in
      provider.hasItemConformingToTypeIdentifier(UTType.image.identifier) ||
      provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) ||
      provider.hasItemConformingToTypeIdentifier(UTType.html.identifier) && acceptsHtml ||
      provider.hasItemConformingToTypeIdentifier(UTType.utf8PlainText.identifier) && !acceptsHtml
    }

    // intra-device, when copying simple stuff like images and plain text, `itemProviders` are empty
    return hasConformantItem || itemProviders.isEmpty
  }

  public override func paste(itemProviders: [NSItemProvider]) {
    // The providers load the items on other threads, so they get the props that they need now.
    let acceptsHtml = props.acceptedContentTypes.contains(.html)
    let imageOptions = props.imageOptions

    for provider in itemProviders {
      if provider.hasItemConformingToTypeIdentifier(UTType.image.identifier) {
        _ = provider.loadObject(ofClass: UIImage.self) { [weak self] data, error in
          guard error == nil else {
            log.error("Error loading pasted image")
            return
          }
          guard let event = imagePasteEvent(item: data, imageOptions: imageOptions) else {
            return
          }
          DispatchQueue.main.async {
            self?.props.onPastePressed(.image(event))
          }
        }
      } else if provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
        _ = provider.loadObject(ofClass: URL.self) { [weak self] data, error in
          guard error == nil else {
            log.error("Error loading pasted content")
            return
          }
          let event = TextPasteEvent(type: "text", text: data?.absoluteString)
          DispatchQueue.main.async {
            self?.props.onPastePressed(.text(event))
          }
        }
      } else if provider.hasItemConformingToTypeIdentifier(UTType.html.identifier) && acceptsHtml {
        _ = provider.loadObject(ofClass: String.self) { [weak self] data, error in
          guard error == nil else {
            log.error("Error loading pasted content")
            return
          }
          // The HTML importer of `NSAttributedString` must run on the main thread.
          DispatchQueue.main.async {
            guard let event = htmlPasteEvent(data: data) else {
              return
            }
            self?.props.onPastePressed(.text(event))
          }
        }
      } else if provider.hasItemConformingToTypeIdentifier(UTType.utf8PlainText.identifier) && !acceptsHtml {
        _ = provider.loadObject(ofClass: String.self) { [weak self] data, error in
          guard error == nil else {
            log.error("Error loading pasted content")
            return
          }

          guard let data else {
            log.error("Failed to read text data")
            return
          }
          DispatchQueue.main.async {
            self?.props.onPastePressed(.text(TextPasteEvent(type: "text", text: data)))
          }
        }
      }
    }
  }

  private func setContentTypes() {
    if props.acceptedContentTypes.isEmpty {
      pasteConfiguration = UIPasteConfiguration(acceptableTypeIdentifiers: [
        UTType.utf8PlainText.identifier,
        UTType.image.identifier
      ])
    } else {
      pasteConfiguration = UIPasteConfiguration(acceptableTypeIdentifiers: props.acceptedContentTypes.map {
        $0.typeIdentifier()
      })
    }
  }

  private func unmountChild() {
    childView?.removeFromSuperview()
    childView = nil
  }
}

private func imagePasteEvent(item: NSItemProviderReading?, imageOptions: GetImageOptions) -> ImagePasteEvent? {
  guard let image = item as? UIImage else {
    log.error("Failed to read image data")
    return nil
  }

  guard let data = imageToData(image, imageOptions: imageOptions) else {
    log.error("Failed to process image data")
    return nil
  }

  return ImagePasteEvent(
    type: "image",
    data: "data:\(imageOptions.format.getMimeType());base64,\(data.base64EncodedString())",
    size: ClipboardSize(width: image.size.width, height: image.size.height)
  )
}

private func htmlPasteEvent(data: String?) -> TextPasteEvent? {
  guard let htmlString = data else {
    log.error("Failed to read html data")
    return nil
  }

  let attributedString = try? NSAttributedString(htmlString: htmlString)

  return TextPasteEvent(type: "text", text: attributedString?.htmlString ?? "")
}

private func imageToData(_ image: UIImage, imageOptions: GetImageOptions) -> Data? {
  switch imageOptions.format {
  case .jpeg: return image.jpegData(compressionQuality: imageOptions.jpegQuality)
  case .png: return image.pngData()
  }
}
#endif

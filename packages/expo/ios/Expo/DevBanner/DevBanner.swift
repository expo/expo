// Copyright 2015-present 650 Industries. All rights reserved.

#if DEBUG && os(iOS)

import UIKit

private let topMargin: CGFloat = 16
private let horizontalMargin: CGFloat = 16
private let labelHorizontalPadding: CGFloat = 14
private let labelVerticalPadding: CGFloat = 10
private let minHeight: CGFloat = 40
private let dismissButtonSize: CGFloat = 22
private let dismissButtonTrailingMargin: CGFloat = 9
private let dismissButtonSpacing: CGFloat = 8
private let fontSize: CGFloat = 12.5
private let lineSpacing: CGFloat = 2
private let animationDuration: TimeInterval = 0.2
private let hiddenScale: CGFloat = 0.85
private let hiddenAnchorOffset: CGFloat = 0.05
private let minPresentedTime: TimeInterval = 0.6
private let alertMinimumMargin: CGFloat = 24
private let divisionPollInterval: TimeInterval = 0.05
private let divisionPollDuration: TimeInterval = 1.5

private final class DevBannerWindow: UIWindow {
  var layoutHandler: (() -> Void)?

  override func layoutSubviews() {
    super.layoutSubviews()
    layoutHandler?()
  }

  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    let view = super.hitTest(point, with: event)
    return view == rootViewController?.view ? nil : view
  }
}

/// A floating capsule at the top of the screen, in a window of its own above the app, for a message shown during
/// development. It ports React Native's dev loading banner (`RCTDevBanner`), without its handling of stacked banners.
@objc(EXDevBanner)
@MainActor
@available(iOSApplicationExtension, unavailable)
public final class DevBanner: NSObject {
  private var window: DevBannerWindow?
  private var container: UIView?
  private var contentView: UIView?
  private var label: UILabel?
  private var dismissButton: UIButton?
  private var labelTrailingConstraint: NSLayoutConstraint?
  private var labelToButtonConstraint: NSLayoutConstraint?
  private var centerConstraint: NSLayoutConstraint?
  private var trailingLimitConstraint: NSLayoutConstraint?
  private var topSafeAreaConstraint: NSLayoutConstraint?
  private var showDate = Date()
  private var isHiding = false
  private var generation = 0
  private var isHingeOpen = false
  private var divisionPollTimer: Timer?
  private var divisionPollDeadline = Date.distantPast

  @objc public var isVisible: Bool {
    window != nil
  }

  nonisolated public override init() {
    super.init()
  }

  @objc(showMessage:color:backgroundColor:dismissButton:)
  public func show(message: String, color: UIColor, backgroundColor: UIColor, dismissButton hasDismissButton: Bool) {
    showDate = Date()
    generation += 1
    if isHiding {
      removeCapsule()
    }

    let window = self.window ?? makeWindow()
    self.window = window

    let isNewCapsule = container == nil
    if isNewCapsule {
      addCapsule(backgroundColor: backgroundColor)
    } else {
      applyBackgroundColor(backgroundColor)
    }

    label?.textColor = color
    updateMessage(message)

    if hasDismissButton && dismissButton == nil {
      addDismissButton()
    } else if !hasDismissButton, let dismissButton {
      dismissButton.removeFromSuperview()
      self.dismissButton = nil
      labelToButtonConstraint = nil
    }
    if let dismissButton {
      var configuration = dismissButton.configuration
      configuration?.baseForegroundColor = color
      configuration?.background.backgroundColor = color.withAlphaComponent(0.2)
      dismissButton.configuration = configuration
    }
    labelTrailingConstraint?.isActive = dismissButton == nil
    labelToButtonConstraint?.isActive = dismissButton != nil

    window.isHidden = false
    updatePlacement(animated: false)
    window.layoutIfNeeded()
    if isNewCapsule {
      animateIn()
    }
  }

  @objc public func updateMessage(_ message: String) {
    let paragraphStyle = NSMutableParagraphStyle()
    paragraphStyle.alignment = .center
    paragraphStyle.lineSpacing = lineSpacing
    label?.attributedText = NSAttributedString(string: message, attributes: [.paragraphStyle: paragraphStyle])
  }

  @objc public func hide() {
    isHiding = true
    let generation = self.generation
    let delay = max(0, minPresentedTime - Date().timeIntervalSince(showDate))
    UIView.animate(withDuration: animationDuration, delay: delay, options: .curveEaseIn) {
      if let container = self.container {
        self.setHidden(container)
      }
    } completion: { _ in
      guard self.generation == generation else {
        return
      }
      self.removeCapsule()
      self.window?.isHidden = true
      self.window = nil
    }
  }

  @objc public func dismissImmediately() {
    generation += 1
    divisionPollTimer?.invalidate()
    divisionPollTimer = nil
    removeCapsule()
    window?.isHidden = true
    window = nil
  }

  private func makeWindow() -> DevBannerWindow {
    let scene = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .first { scene in scene.windows.contains { $0.isKeyWindow } }
    let window = scene.map { DevBannerWindow(windowScene: $0) } ?? DevBannerWindow()
    if let scene {
      window.frame = scene.coordinateSpace.bounds
    }
    window.windowLevel = .statusBar + 2
    window.rootViewController = UIViewController()
    window.layoutHandler = { [weak self] in
      self?.updatePlacement(animated: false)
    }
    window.rootViewController?.view.backgroundColor = .clear
    #if canImport(UIKit, _version: 9127.0.85) // iOS 27.1 SDK
    if #available(iOS 27.1, *), let rootView = window.rootViewController?.view {
      rootView.addInteraction(UIHingeInteraction { [weak self] _, update in
        self?.hingeDidUpdate(update.hinge)
      })
    }
    #endif
    return window
  }

  #if canImport(UIKit, _version: 9127.0.85) // iOS 27.1 SDK
  // The division region becomes active once the hinge settles, matching when the system's own UI moves aside, but
  // that change has no notification of its own, so each hinge update starts a short poll for it.
  @available(iOS 27.1, *)
  private func hingeDidUpdate(_ hinge: UIHinge?) {
    isHingeOpen = hinge?.status == .partiallyOpen || hinge?.status == .fullyOpen
    divisionPollDeadline = Date(timeIntervalSinceNow: divisionPollDuration)
    guard divisionPollTimer == nil else {
      return
    }
    divisionPollTimer = Timer.scheduledTimer(withTimeInterval: divisionPollInterval, repeats: true) { [weak self] timer in
      guard self != nil else {
        timer.invalidate()
        return
      }
      MainActor.assumeIsolated {
        self?.pollDivision()
      }
    }
  }
  #endif

  private func pollDivision() {
    updatePlacement(animated: true)
    if divisionPollDeadline.timeIntervalSinceNow < 0 {
      divisionPollTimer?.invalidate()
      divisionPollTimer = nil
    }
  }

  // Places the capsule where a system alert would center itself, or while a fold divides the screen, centered within
  // the leading segment and clear of the fold. On a foldable held open in portrait, the status bar sits in a corner
  // while its inset spans the whole top edge, so the capsule ignores that inset and sits 16pt from the top.
  private func updatePlacement(animated: Bool) {
    guard container != nil, let rootView = window?.rootViewController?.view else {
      return
    }
    let insets = rootView.safeAreaInsets
    var centerOffset = (min(insets.left, alertMinimumMargin) - min(insets.right, alertMinimumMargin)) / 2
    var trailingMargin = horizontalMargin
    var respectsTopSafeArea = true
    #if canImport(UIKit, _version: 9127.0.85) // iOS 27.1 SDK
    if #available(iOS 27.1, *) {
      respectsTopSafeArea = !(isHingeOpen && rootView.bounds.height > rootView.bounds.width)
      let minX = insets.left
      let maxX = rootView.bounds.width - insets.right
      for region in rootView.reservedRegions(kind: .division) {
        let dividerX = region.frame.minX
        if region.isActive && region.frame.height >= region.frame.width && dividerX > minX && dividerX < maxX {
          centerOffset = (minX + dividerX) / 2 - rootView.bounds.midX
          trailingMargin += maxX - dividerX
        }
      }
    }
    #endif
    if centerOffset == centerConstraint?.constant && -trailingMargin == trailingLimitConstraint?.constant
      && respectsTopSafeArea == topSafeAreaConstraint?.isActive {
      return
    }
    centerConstraint?.constant = centerOffset
    trailingLimitConstraint?.constant = -trailingMargin
    topSafeAreaConstraint?.isActive = respectsTopSafeArea
    if animated {
      UIView.animate(withDuration: animationDuration) {
        rootView.layoutIfNeeded()
      }
    }
  }

  private func hiddenTransform(for container: UIView) -> CGAffineTransform {
    let anchorY = -hiddenAnchorOffset * container.bounds.height
    return CGAffineTransform(translationX: 0, y: anchorY)
      .scaledBy(x: hiddenScale, y: hiddenScale)
      .translatedBy(x: 0, y: -anchorY)
  }

  private func animateIn() {
    guard let container else {
      return
    }
    let effectView = container as? UIVisualEffectView
    let effect = effectView?.effect
    setHidden(container)
    UIView.animate(withDuration: animationDuration, delay: 0, options: [.curveEaseOut, .allowUserInteraction]) {
      effectView?.effect = effect
      self.contentView?.alpha = 1
      container.alpha = 1
      container.transform = .identity
    }
  }

  // A visual effect view renders incorrectly below full alpha, so its effect and content fade instead.
  private func setHidden(_ container: UIView) {
    if let effectView = container as? UIVisualEffectView {
      effectView.effect = nil
      contentView?.alpha = 0
    } else {
      container.alpha = 0
    }
    container.transform = hiddenTransform(for: container)
  }

  private func addCapsule(backgroundColor: UIColor) {
    guard let rootView = window?.rootViewController?.view else {
      return
    }
    let container: UIView
    let contentView: UIView
    #if compiler(>=6.2) // Xcode 26
    if #available(iOS 26.0, *) {
      let effectView = UIVisualEffectView(effect: makeGlassEffect(tintColor: backgroundColor))
      effectView.cornerConfiguration = .capsule()
      container = effectView
      contentView = effectView.contentView
    } else {
      container = makeSolidCapsule(backgroundColor: backgroundColor)
      contentView = container
    }
    #else
    container = makeSolidCapsule(backgroundColor: backgroundColor)
    contentView = container
    #endif
    container.translatesAutoresizingMaskIntoConstraints = false
    container.addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(didTapCapsule)))

    let label = UILabel()
    label.translatesAutoresizingMaskIntoConstraints = false
    label.font = .monospacedDigitSystemFont(ofSize: fontSize, weight: .medium)
    label.textAlignment = .center
    label.numberOfLines = 0
    contentView.addSubview(label)

    rootView.addSubview(container)

    let safeArea = rootView.safeAreaLayoutGuide
    let centerConstraint = container.centerXAnchor.constraint(equalTo: rootView.centerXAnchor)
    centerConstraint.priority = .defaultHigh
    let trailingLimitConstraint = container.trailingAnchor.constraint(
      lessThanOrEqualTo: safeArea.trailingAnchor,
      constant: -horizontalMargin
    )
    let labelTrailingConstraint = label.trailingAnchor.constraint(
      equalTo: contentView.trailingAnchor,
      constant: -labelHorizontalPadding
    )
    let topSafeAreaConstraint = container.topAnchor.constraint(greaterThanOrEqualTo: safeArea.topAnchor)
    let topPullConstraint = container.topAnchor.constraint(equalTo: rootView.topAnchor)
    topPullConstraint.priority = .defaultLow
    NSLayoutConstraint.activate([
      centerConstraint,
      trailingLimitConstraint,
      container.leadingAnchor.constraint(greaterThanOrEqualTo: safeArea.leadingAnchor, constant: horizontalMargin),
      topSafeAreaConstraint,
      container.topAnchor.constraint(greaterThanOrEqualTo: rootView.topAnchor, constant: topMargin),
      topPullConstraint,
      container.heightAnchor.constraint(greaterThanOrEqualToConstant: minHeight),
      label.topAnchor.constraint(equalTo: contentView.topAnchor, constant: labelVerticalPadding),
      label.bottomAnchor.constraint(equalTo: contentView.bottomAnchor, constant: -labelVerticalPadding),
      label.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: labelHorizontalPadding)
    ])

    self.container = container
    self.contentView = contentView
    self.label = label
    self.labelTrailingConstraint = labelTrailingConstraint
    self.centerConstraint = centerConstraint
    self.trailingLimitConstraint = trailingLimitConstraint
    self.topSafeAreaConstraint = topSafeAreaConstraint
  }

  private func addDismissButton() {
    guard let contentView, let label else {
      return
    }
    var configuration = UIButton.Configuration.plain()
    configuration.image = UIImage(
      systemName: "xmark",
      withConfiguration: UIImage.SymbolConfiguration(pointSize: 10, weight: .bold)
    )
    configuration.contentInsets = .zero
    configuration.cornerStyle = .capsule
    let button = UIButton(configuration: configuration, primaryAction: UIAction { [weak self] _ in
      self?.hide()
    })
    button.accessibilityLabel = "Dismiss"
    button.translatesAutoresizingMaskIntoConstraints = false
    button.setContentCompressionResistancePriority(.required, for: .horizontal)
    contentView.addSubview(button)

    labelToButtonConstraint = label.trailingAnchor.constraint(
      equalTo: button.leadingAnchor,
      constant: -dismissButtonSpacing
    )
    NSLayoutConstraint.activate([
      button.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -dismissButtonTrailingMargin),
      button.centerYAnchor.constraint(equalTo: contentView.centerYAnchor),
      button.widthAnchor.constraint(equalToConstant: dismissButtonSize),
      button.heightAnchor.constraint(equalToConstant: dismissButtonSize)
    ])
    dismissButton = button
  }

  private func makeSolidCapsule(backgroundColor: UIColor) -> UIView {
    let capsule = UIView()
    capsule.backgroundColor = backgroundColor
    capsule.layer.cornerRadius = minHeight / 2
    capsule.layer.cornerCurve = .continuous
    capsule.clipsToBounds = true
    return capsule
  }

  private func applyBackgroundColor(_ backgroundColor: UIColor) {
    #if compiler(>=6.2) // Xcode 26
    if #available(iOS 26.0, *), let effectView = container as? UIVisualEffectView {
      effectView.effect = makeGlassEffect(tintColor: backgroundColor)
      return
    }
    #endif
    container?.backgroundColor = backgroundColor
  }

  #if compiler(>=6.2) // Xcode 26
  @available(iOS 26.0, *)
  private func makeGlassEffect(tintColor: UIColor) -> UIGlassEffect {
    let effect = UIGlassEffect(style: .regular)
    effect.tintColor = tintColor
    return effect
  }
  #endif

  private func removeCapsule() {
    container?.removeFromSuperview()
    container = nil
    contentView = nil
    label = nil
    dismissButton = nil
    labelTrailingConstraint = nil
    labelToButtonConstraint = nil
    centerConstraint = nil
    trailingLimitConstraint = nil
    topSafeAreaConstraint = nil
    isHiding = false
  }

  @objc private func didTapCapsule() {
    hide()
  }
}

#endif

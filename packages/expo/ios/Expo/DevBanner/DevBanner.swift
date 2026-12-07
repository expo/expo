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
/// development. It follows the design of React Native's dev loading banner (`RCTDevBanner`), without its handling of
/// stacked banners and foldables.
@objc(EXDevBanner)
@MainActor
public final class DevBanner: NSObject {
  private var window: DevBannerWindow?
  private var container: UIView?
  private var contentView: UIView?
  private var label: UILabel?
  private var dismissButton: UIButton?
  private var backgroundColor: UIColor?
  private var centerConstraint: NSLayoutConstraint?
  private var showDate = Date()
  private var isHiding = false
  private var generation = 0

  @objc public var isVisible: Bool {
    container != nil
  }

  nonisolated public override init() {
    super.init()
  }

  @objc(showMessage:color:backgroundColor:dismissButton:)
  public func show(message: String, color: UIColor, backgroundColor: UIColor, dismissButton hasDismissButton: Bool) {
    showDate = Date()
    generation += 1
    let isSameCapsule = backgroundColor == self.backgroundColor && hasDismissButton == (dismissButton != nil)
    if isHiding || !isSameCapsule {
      removeCapsule()
    }
    if let label {
      label.attributedText = makeText(message)
      label.textColor = color
      dismissButton?.configuration = makeDismissButtonConfiguration(color: color)
      return
    }

    let window = self.window ?? makeWindow()
    self.window = window
    guard let rootView = window.rootViewController?.view else {
      return
    }
    addCapsule(
      to: rootView,
      text: makeText(message),
      color: color,
      backgroundColor: backgroundColor,
      hasDismissButton: hasDismissButton
    )
    window.isHidden = false
    updateCenter()
    window.layoutIfNeeded()
    animateIn()
  }

  @objc public func updateMessage(_ message: String) {
    label?.attributedText = makeText(message)
  }

  @objc public func hide() {
    guard let container, !isHiding else {
      return
    }
    isHiding = true
    let generation = self.generation
    let delay = max(0, minPresentedTime - Date().timeIntervalSince(showDate))
    UIView.animate(withDuration: animationDuration, delay: delay, options: .curveEaseIn) {
      self.setHidden(container)
    } completion: { _ in
      if self.generation == generation {
        self.dismissImmediately()
      }
    }
  }

  @objc public func dismissImmediately() {
    generation += 1
    removeCapsule()
    window?.isHidden = true
    window = nil
  }

  private func makeWindow() -> DevBannerWindow {
    let scene = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .first { $0.activationState == .foregroundActive }
    let window = scene.map { DevBannerWindow(windowScene: $0) } ?? DevBannerWindow()
    if let scene {
      window.frame = scene.coordinateSpace.bounds
    }
    window.windowLevel = .statusBar + 2
    window.rootViewController = UIViewController()
    window.rootViewController?.view.backgroundColor = .clear
    window.layoutHandler = { [weak self] in
      self?.updateCenter()
    }
    return window
  }

  private func makeText(_ message: String) -> NSAttributedString {
    let paragraphStyle = NSMutableParagraphStyle()
    paragraphStyle.alignment = .center
    paragraphStyle.lineSpacing = lineSpacing
    return NSAttributedString(string: message, attributes: [.paragraphStyle: paragraphStyle])
  }

  private func addCapsule(
    to rootView: UIView,
    text: NSAttributedString,
    color: UIColor,
    backgroundColor: UIColor,
    hasDismissButton: Bool
  ) {
    let container: UIView
    let contentView: UIView
    #if compiler(>=6.2) // Xcode 26
    if #available(iOS 26.0, *) {
      let effect = UIGlassEffect(style: .regular)
      effect.tintColor = backgroundColor
      let effectView = UIVisualEffectView(effect: effect)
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
    label.textColor = color
    label.numberOfLines = 0
    label.attributedText = text
    contentView.addSubview(label)
    rootView.addSubview(container)

    let labelTrailingConstraint: NSLayoutConstraint
    if hasDismissButton {
      let dismissButton = makeDismissButton(color: color)
      contentView.addSubview(dismissButton)
      NSLayoutConstraint.activate([
        dismissButton.trailingAnchor.constraint(
          equalTo: contentView.trailingAnchor,
          constant: -dismissButtonTrailingMargin
        ),
        dismissButton.centerYAnchor.constraint(equalTo: contentView.centerYAnchor),
        dismissButton.widthAnchor.constraint(equalToConstant: dismissButtonSize),
        dismissButton.heightAnchor.constraint(equalToConstant: dismissButtonSize)
      ])
      labelTrailingConstraint = label.trailingAnchor.constraint(
        equalTo: dismissButton.leadingAnchor,
        constant: -dismissButtonSpacing
      )
      self.dismissButton = dismissButton
    } else {
      labelTrailingConstraint = label.trailingAnchor.constraint(
        equalTo: contentView.trailingAnchor,
        constant: -labelHorizontalPadding
      )
    }

    let safeArea = rootView.safeAreaLayoutGuide
    let centerConstraint = container.centerXAnchor.constraint(equalTo: rootView.centerXAnchor)
    centerConstraint.priority = .defaultHigh
    let topPullConstraint = container.topAnchor.constraint(equalTo: rootView.topAnchor)
    topPullConstraint.priority = .defaultLow
    NSLayoutConstraint.activate([
      centerConstraint,
      topPullConstraint,
      container.topAnchor.constraint(greaterThanOrEqualTo: safeArea.topAnchor),
      container.topAnchor.constraint(greaterThanOrEqualTo: rootView.topAnchor, constant: topMargin),
      container.leadingAnchor.constraint(greaterThanOrEqualTo: safeArea.leadingAnchor, constant: horizontalMargin),
      container.trailingAnchor.constraint(lessThanOrEqualTo: safeArea.trailingAnchor, constant: -horizontalMargin),
      container.heightAnchor.constraint(greaterThanOrEqualToConstant: minHeight),
      label.topAnchor.constraint(equalTo: contentView.topAnchor, constant: labelVerticalPadding),
      label.bottomAnchor.constraint(equalTo: contentView.bottomAnchor, constant: -labelVerticalPadding),
      label.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: labelHorizontalPadding),
      labelTrailingConstraint
    ])

    self.container = container
    self.contentView = contentView
    self.label = label
    self.backgroundColor = backgroundColor
    self.centerConstraint = centerConstraint
  }

  private func makeDismissButton(color: UIColor) -> UIButton {
    let action = UIAction { [weak self] _ in
      self?.hide()
    }
    let button = UIButton(configuration: makeDismissButtonConfiguration(color: color), primaryAction: action)
    button.accessibilityLabel = "Dismiss"
    button.translatesAutoresizingMaskIntoConstraints = false
    button.setContentCompressionResistancePriority(.required, for: .horizontal)
    return button
  }

  private func makeDismissButtonConfiguration(color: UIColor) -> UIButton.Configuration {
    var configuration = UIButton.Configuration.plain()
    configuration.image = UIImage(
      systemName: "xmark",
      withConfiguration: UIImage.SymbolConfiguration(pointSize: 10, weight: .bold)
    )
    configuration.contentInsets = .zero
    configuration.cornerStyle = .capsule
    configuration.baseForegroundColor = color
    configuration.background.backgroundColor = color.withAlphaComponent(0.2)
    return configuration
  }

  private func makeSolidCapsule(backgroundColor: UIColor) -> UIView {
    let capsule = UIView()
    capsule.backgroundColor = backgroundColor
    capsule.layer.cornerRadius = minHeight / 2
    capsule.layer.cornerCurve = .continuous
    capsule.clipsToBounds = true
    return capsule
  }

  private func removeCapsule() {
    container?.removeFromSuperview()
    container = nil
    contentView = nil
    label = nil
    dismissButton = nil
    backgroundColor = nil
    centerConstraint = nil
    isHiding = false
  }

  // Centers the capsule where a system alert sits, which unequal side safe area insets shift.
  private func updateCenter() {
    guard let insets = window?.rootViewController?.view.safeAreaInsets else {
      return
    }
    centerConstraint?.constant = (min(insets.left, alertMinimumMargin) - min(insets.right, alertMinimumMargin)) / 2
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
    let anchorY = -hiddenAnchorOffset * container.bounds.height
    container.transform = CGAffineTransform(translationX: 0, y: anchorY)
      .scaledBy(x: hiddenScale, y: hiddenScale)
      .translatedBy(x: 0, y: -anchorY)
  }

  @objc private func didTapCapsule() {
    hide()
  }
}

#endif

// Copyright 2015-present 650 Industries. All rights reserved.

#if DEBUG && targetEnvironment(macCatalyst)
import UIKit

/// Runs agent control commands inside Expo Go. They use the views directly, never the mouse, the
/// keyboard focus or the window server, so that they can work while the window is hidden.
@MainActor
enum AgentControlCommands {
  /// Calls `completion` on the main queue.
  static func run(
    _ command: AgentControlCommand,
    completion: @escaping (Result<any Encodable, AgentControlError>) -> Void
  ) {
    do throws(AgentControlError) {
      if let refusal = command.touchRefusal(heldUntil: touchHeldUntil, now: ProcessInfo.processInfo.systemUptime) {
        throw refusal
      }
      switch command {
      case .status:
        completion(.success(status()))
      case .snapshot:
        completion(.success(try snapshot()))
      case .tap(let id):
        completion(.success(try tap(id)))
      case .tapPoint(let x, let y):
        completion(.success(try tap(at: CGPoint(x: x, y: y))))
      case .fill(let id, let text):
        let result = try fill(id, text: text)
        // React Native can apply the change on a later main-queue turn (deferTextInputTruncationIOS at
        // maxLength), so the text is read after the turns queued so far.
        DispatchQueue.main.async {
          completion(.success(result()))
        }
      case .fillPoint(let x, let y, let text):
        let result = try fill(at: CGPoint(x: x, y: y), text: text)
        DispatchQueue.main.async {
          completion(.success(result()))
        }
      case .screenshot(let method, let afterScreenUpdates):
        completion(.success(try screenshot(method, afterScreenUpdates: afterScreenUpdates)))
      case .openProject(let path):
        completion(.success(try openProject(path)))
      case .scroll(let x, let y, let direction, let amount):
        completion(.success(try scroll(at: CGPoint(x: x, y: y), direction: direction, amount: amount)))
      case .longPress(let x, let y, let durationMs):
        try longPress(at: CGPoint(x: x, y: y), durationMs: durationMs) { completion(.success($0)) }
      case .focus(let x, let y):
        let result = try focus(at: CGPoint(x: x, y: y))
        // Mac Catalyst selects all the text of a field that gets the focus. The caret moves to the end
        // after UIKit has set that selection.
        DispatchQueue.main.async {
          completion(.success(result()))
        }
      case .type(let text):
        let result = try typeText(text)
        // As for fill: React Native can apply the change on a later main-queue turn.
        DispatchQueue.main.async {
          completion(.success(result()))
        }
      case .back:
        completion(.success(try back()))
      }
    } catch {
      completion(.failure(error))
    }
  }

  // MARK: - Status

  struct Status: Encodable {
    struct Scene: Encodable {
      let activationState: String
      let title: String
      let windows: [Window]
    }

    struct Window: Encodable {
      let type: String
      let isKeyWindow: Bool
      let isHidden: Bool
      /// Whether the other commands act on this window.
      let isTarget: Bool
      let frame: AgentControlNode.Frame
    }

    let applicationState: String
    let scenes: [Scene]
    let hasTargetWindow: Bool
    let project: AgentControlProject
  }

  private static func status() -> Status {
    let target = targetWindow
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.map { scene in
      return Status.Scene(
        activationState: name(of: scene.activationState),
        title: scene.title,
        windows: scene.windows.map { window in
          return Status.Window(
            type: describe(window),
            isKeyWindow: window.isKeyWindow,
            isHidden: window.isHidden,
            isTarget: window === target,
            frame: AgentControlNode.Frame(window.frame)
          )
        }
      )
    }
    return Status(
      applicationState: name(of: UIApplication.shared.applicationState),
      scenes: scenes,
      hasTargetWindow: target != nil,
      project: project()
    )
  }

  private static func project() -> AgentControlProject {
    let controller = LocalProjectController.shared
    let devServer: AgentControlProject.DevServer
    switch controller.state {
    case .idle:
      devServer = .stopped
    case .checking, .installing, .starting:
      devServer = .starting
    case .running:
      devServer = .running
    case .failed(let message, _):
      devServer = .failed(message)
    }
    return AgentControlProject(
      folder: controller.folder?.path,
      devServer: devServer,
      app: devServer == .running ? folderApp() : nil,
      isChangingScreens: isChangingScreens
    )
  }

  private static var isChangingScreens: Bool {
    return (EXKernel.sharedInstance().browserController as? EXRootViewController)?.isAnimatingAppTransition ?? false
  }

  /// The app of the running dev server of the folder. See `AgentControlProject.app(of:openedAt:)`.
  private static func folderApp() -> AgentControlProject.App? {
    let kernel = EXKernel.sharedInstance()
    let registry = kernel.appRegistry
    let visibleApp: EXKernelAppRecord? = kernel.visibleApp
    let records = registry.appEnumerator().compactMap { ($0 as? String).map(registry.record(forId:)) }
      .filter { LocalProjectController.ownsDevServer(at: $0.appLoader.manifestUrl) }
      .map { record in
        AgentControlProject.AppRecord(
          created: record.timeCreated,
          isVisible: record === visibleApp,
          app: app(of: record)
        )
      }
    return AgentControlProject.app(of: records, openedAt: projectOpenedAt)
  }

  private static func app(of record: EXKernelAppRecord) -> AgentControlProject.App {
    switch record.status {
    case kEXKernelAppRecordStatusRunning:
      return .loaded
    case kEXKernelAppRecordStatusError:
      return .failed(record.error?.localizedDescription)
    default:
      return .loading
    }
  }

  // MARK: - Open project

  struct OpenProject: Encodable {
    let started: Bool
    let path: String
  }

  /// Wall clock time, to compare with `EXKernelAppRecord.timeCreated`.
  private static var projectOpenedAt: Date?
  /// System uptime, for the open guard, which a change of the clock must not move.
  private static var projectOpenedUptime: TimeInterval?

  /// Opens the folder the way Open Folder and Open Recent do, without the folder panel. `status` shows how
  /// far the project is.
  private static func openProject(_ path: String) throws(AgentControlError) -> OpenProject {
    let folder = try AgentControlProject.resolvedFolder(path)
    let now = ProcessInfo.processInfo.systemUptime
    let refusal = project().openRefusal(openedAt: projectOpenedUptime, now: now, isChangingScreens: isChangingScreens)
    if let refusal {
      throw refusal
    }
    // Before the open, because opening a running folder creates its new app record inside `open`. When
    // the project of the folder runs behind Home, the open shows that record again and makes no new one.
    projectOpenedAt = projectBehindHome(of: folder)?.timeCreated ?? Date()
    projectOpenedUptime = now
    LocalProjectController.shared.open(URL(fileURLWithPath: folder, isDirectory: true))
    return OpenProject(started: true, path: folder)
  }

  /// The project behind Home when it loaded from the running dev server of `folder`.
  private static func projectBehindHome(of folder: String) -> EXKernelAppRecord? {
    let controller = LocalProjectController.shared
    guard
      case .running = controller.state,
      let openFolder = controller.folder,
      URL(fileURLWithPath: openFolder.path).resolvingSymlinksInPath().path == folder,
      let record = EXKernel.sharedInstance().projectBehindHome,
      LocalProjectController.ownsDevServer(at: record.appLoader.manifestUrl)
    else {
      return nil
    }
    return record
  }

  // MARK: - Snapshot

  struct Snapshot: Encodable {
    let nodes: [AgentControlNode]
    /// Whether the walk stopped at `maximumNodes`.
    let truncated: Bool
  }

  private static let maximumNodes = 5000

  /// Walks every window of the target window's scene, key or not. Windows are the roots. A view is in
  /// the snapshot when it has an identifier, is an accessibility element, is a control, takes text or scrolls (see `isNotable`).
  private static func snapshot() throws(AgentControlError) -> Snapshot {
    var nodes: [AgentControlNode] = []
    var truncated = false

    func visit(_ view: UIView, parentIndex: Int?, isInHiddenAncestor: Bool) {
      guard !truncated else {
        return
      }
      let isHidden = isInHiddenAncestor || isConcealed(view)
      var childParentIndex = parentIndex
      if view is UIWindow || isNotable(view) {
        guard nodes.count < maximumNodes else {
          truncated = true
          return
        }
        nodes.append(node(for: view, index: nodes.count, parentIndex: parentIndex, isHidden: isHidden))
        childParentIndex = nodes.count - 1
      }
      for subview in view.subviews {
        visit(subview, parentIndex: childParentIndex, isInHiddenAncestor: isHidden)
      }
    }

    for window in try sceneWindows() {
      visit(window, parentIndex: nil, isInHiddenAncestor: false)
    }
    return Snapshot(nodes: nodes, truncated: truncated)
  }

  /// A scroll view counts without a testID, so that a client can find a list to scroll. A text view is a
  /// scroll view too, but it counts only as a text input.
  private static func isNotable(_ view: UIView) -> Bool {
    return !(view.accessibilityIdentifier ?? "").isEmpty
      || view.isAccessibilityElement
      || view is UIControl
      || view is UITextInput
      || (view is UIScrollView && !(view is UITextView))
  }

  private static func node(for view: UIView, index: Int, parentIndex: Int?, isHidden: Bool) -> AgentControlNode {
    let isEnabled =
      (view as? UIControl)?.isEnabled
      ?? (view.isUserInteractionEnabled && !view.accessibilityTraits.contains(.notEnabled))
    return AgentControlNode(
      index: index,
      parentIndex: parentIndex,
      type: describe(view),
      identifier: view.accessibilityIdentifier,
      label: view.accessibilityLabel,
      value: view.accessibilityValue,
      frame: AgentControlNode.Frame(view.convert(view.bounds, to: nil)),
      hidden: isHidden,
      enabled: isEnabled,
      isAccessibilityElement: view.isAccessibilityElement
    )
  }

  // MARK: - Tap

  struct Tap: Encodable {
    /// `switch-value-changed`, `control-touch-up-inside`, `control-primary-action`,
    /// `control-touch-up-inside+primary-action`, `react-native-touch` or `accessibility-activate`.
    let method: String
    /// The class of the view that received the tap.
    let type: String
    /// Only for `tapPoint`.
    var target: Target? = nil
  }

  /// The view that hit testing finds at the point of `tapPoint` or `fillPoint`.
  struct Target: Encodable {
    let identifier: String?
    let type: String

    // Writes `null` for a view without a testID instead of leaving the key out.
    func encode(to encoder: Encoder) throws {
      var container = encoder.container(keyedBy: CodingKeys.self)
      try container.encode(identifier, forKey: .identifier)
      try container.encode(type, forKey: .type)
    }

    private enum CodingKeys: String, CodingKey {
      case identifier, type
    }
  }

  /// Taps the view with the testID at its centre.
  private static func tap(_ id: String) throws(AgentControlError) -> Tap {
    let view = try findView(id)
    let center = CGPoint(x: view.bounds.midX, y: view.bounds.midY)
    let place = "with testID `\(id)`"
    try refuseTapOnTextInput(from: view.hitTest(center, with: nil) ?? view, place: place)
    if let tap = try tap(view, at: center, activating: view, place: place) {
      return tap
    }
    throw AgentControlError(
      status: 422,
      code: "tap_failed",
      message: "The \(describe(view)) with testID `\(id)` is not a control or a React Native view, and it did not "
        + "handle accessibilityActivate. Tap a view that handles presses."
    )
  }

  /// Taps what a click at `point` in the target window reaches: the nearest control that holds the hit
  /// view, else the nearest React Native view, else the nearest accessibility element.
  private static func tap(at point: CGPoint) throws(AgentControlError) -> Tap {
    let (window, hitView) = try hitTest(point)
    let ancestors = sequence(first: hitView, next: \.superview)
    let view = ancestors.first { $0 is UIControl } ?? hitView
    let place = "at \(describe(point))"
    try refuseTapOnTextInput(from: hitView, place: place)
    let activatable = ancestors.first { $0.isAccessibilityElement }
    guard var tap = try tap(view, at: window.convert(point, to: view), activating: activatable, place: place) else {
      throw AgentControlError(
        status: 422,
        code: "tap_failed",
        message: "The \(describe(hitView)) \(place) is not in a control or a React Native view, and no accessibility "
          + "element there handled accessibilityActivate. Send `snapshot`, then tap the centre of a node that "
          + "handles presses."
      )
    }
    tap.target = target(hitView)
    return tap
  }

  /// When `view` is a control, taps it as a control or refuses. Otherwise taps a control at `point`
  /// inside the view, such as the UISwitch of a React Native Switch, when it can, then sends React
  /// Native touch events, and last tries accessibility activation of `activatable`. Pressable only
  /// reacts to touch events: it does not handle `accessibilityActivate`.
  ///
  /// `point` is in the coordinates of `view`. `place` follows the view's type in errors. Returns `nil`
  /// when nothing handled the tap.
  private static func tap(
    _ view: UIView,
    at point: CGPoint,
    activating activatable: UIView?,
    place: String
  ) throws(AgentControlError) -> Tap? {
    if let control = view as? UIControl {
      guard control.isEnabled else {
        throw AgentControlError(
          status: 422,
          code: "control_disabled",
          message: "The \(describe(control)) \(place) is disabled. Enable it before you tap it."
        )
      }
      guard let method = sendTapActions(to: control) else {
        throw AgentControlError(
          status: 422,
          code: "not_supported",
          message: "The \(describe(control)) \(place) reacts to other events than a tap, such as a "
            + "value change, and agent control cannot send those. Tap a switch or a button."
        )
      }
      return Tap(method: method, type: describe(control))
    }
    if let control = control(at: point, in: view), control.isEnabled, let method = sendTapActions(to: control) {
      return Tap(method: method, type: describe(control))
    }
    if let componentView = AgentControlReactTouch.tap(view, at: point) {
      return Tap(method: "react-native-touch", type: describe(componentView))
    }
    if let activatable, activatable.accessibilityActivate() {
      return Tap(method: "accessibility-activate", type: describe(activatable))
    }
    return nil
  }

  /// Refuses a tap that reaches an editable text input, from `view` up, before a control that handles taps.
  private static func refuseTapOnTextInput(from view: UIView, place: String) throws(AgentControlError) {
    let chain = sequence(first: view, next: \.superview).map { ($0, tapCandidate($0)) }
    guard
      AgentControlCommand.tapReachesTextInput(from: chain.map(\.1)),
      let input = chain.first(where: { $0.1 == .editableTextInput })?.0
    else {
      return
    }
    throw AgentControlError.tapOnTextInput(type: describe(input), place: place)
  }

  private static func tapCandidate(_ view: UIView) -> AgentControlCommand.TapCandidate {
    if (view is UITextField || view is UITextView) && isEditable(view) {
      return .editableTextInput
    }
    if let control = view as? UIControl, handlesTap(control) {
      return .controlWithTapActions
    }
    return .other
  }

  /// Whether `sendTapActions(to:)` has something to send.
  private static func handlesTap(_ control: UIControl) -> Bool {
    let events = control.allControlEvents
    return control is UISwitch || events.contains(.touchUpInside) || events.contains(.primaryActionTriggered)
  }

  /// Sends what a tap sends to the control. Returns the method, or `nil` when the control does not
  /// react to a tap.
  private static func sendTapActions(to control: UIControl) -> String? {
    if let toggle = control as? UISwitch {
      toggle.setOn(!toggle.isOn, animated: false)
      toggle.sendActions(for: .valueChanged)
      return "switch-value-changed"
    }
    // A tap sends both events; a control can listen to either or both.
    let events = control.allControlEvents
    switch (events.contains(.touchUpInside), events.contains(.primaryActionTriggered)) {
    case (true, true):
      control.sendActions(for: .touchUpInside)
      control.sendActions(for: .primaryActionTriggered)
      return "control-touch-up-inside+primary-action"
    case (true, false):
      control.sendActions(for: .touchUpInside)
      return "control-touch-up-inside"
    case (false, true):
      control.sendActions(for: .primaryActionTriggered)
      return "control-primary-action"
    case (false, false):
      return nil
    }
  }

  /// The control that hit testing finds at `point`, in the view's coordinates, inside the view.
  private static func control(at point: CGPoint, in view: UIView) -> UIControl? {
    var candidate = view.hitTest(point, with: nil)
    while let current = candidate, current !== view {
      if let control = current as? UIControl {
        return control
      }
      candidate = current.superview
    }
    return nil
  }

  // MARK: - Fill

  struct Fill: Encodable {
    /// `text-field` or `text-view`.
    let method: String
    let type: String
    /// Whether the input holds the requested text afterwards. It does not when the delegate refuses or
    /// shortens the change, as React Native does at maxLength.
    let accepted: Bool
    /// The text that the input holds afterwards. Left out for a secure text entry, such as a password.
    let text: String?
    /// Only for `fillPoint`.
    var target: Target? = nil
  }

  private static func fill(_ id: String, text: String) throws(AgentControlError) -> () -> Fill {
    let view = try findView(id)
    return try fill(
      firstTextInput(in: view),
      text: text,
      place: "under testID `\(id)`",
      notATextInput: AgentControlError(
        status: 422,
        code: "not_a_text_input",
        message: "The \(describe(view)) with testID `\(id)` holds no UITextField or UITextView. "
          + "Fill a TextInput's testID."
      )
    )
  }

  /// Fills the text input that hit testing finds at `point` in the target window, or that holds the view
  /// found there.
  private static func fill(at point: CGPoint, text: String) throws(AgentControlError) -> () -> Fill {
    let hitView = try hitTest(point).view
    let result = try fill(
      sequence(first: hitView, next: \.superview).first { $0 is UITextField || $0 is UITextView },
      text: text,
      place: "at \(describe(point))",
      notATextInput: AgentControlError(
        status: 422,
        code: "not_a_text_input",
        message: "No UITextField or UITextView is at \(describe(point)): the \(describe(hitView)) there is not in "
          + "one. Send `snapshot`, then fill the centre of a text input's frame."
      )
    )
    let target = target(hitView)
    return {
      var fill = result()
      fill.target = target
      return fill
    }
  }

  /// Replaces all text the way typing does, without the keyboard focus: the delegate approves the
  /// change, then the change notification goes out. For a React Native TextInput, that is the path to
  /// onChangeText; React Native also sends one onKeyPress with the whole text.
  ///
  /// `place` follows "The text input" in errors. Returns a closure that reads the result, to call once
  /// React Native has applied the change.
  private static func fill(
    _ input: UIView?,
    text: String,
    place: String,
    notATextInput: AgentControlError
  ) throws(AgentControlError) -> () -> Fill {
    let notEditable = AgentControlError(
      status: 422,
      code: "not_editable",
      message: "The text input \(place) is not editable, for example because of editable={false}. "
        + "Make it editable before you fill it."
    )
    switch input {
    case let textField as UITextField:
      // React Native sets `isEnabled` from `editable`.
      guard textField.isEnabled else {
        throw notEditable
      }
      let wasSecure = textField.isSecureTextEntry
      let range = NSRange(location: 0, length: (textField.text ?? "").utf16.count)
      if textField.delegate?.textField?(textField, shouldChangeCharactersIn: range, replacementString: text) ?? true {
        textField.text = text
        textField.sendActions(for: .editingChanged)
      }
      return {
        let result = textField.text ?? ""
        return Fill(
          method: "text-field",
          type: describe(textField),
          accepted: result == text,
          text: wasSecure || textField.isSecureTextEntry ? nil : result
        )
      }
    case let textView as UITextView:
      guard textView.isEditable else {
        throw notEditable
      }
      let wasSecure = textView.isSecureTextEntry
      let range = NSRange(location: 0, length: textView.text.utf16.count)
      if textView.delegate?.textView?(textView, shouldChangeTextIn: range, replacementText: text) ?? true {
        textView.text = text
        textView.delegate?.textViewDidChange?(textView)
      }
      return {
        let result = textView.text ?? ""
        return Fill(
          method: "text-view",
          type: describe(textView),
          accepted: result == text,
          text: wasSecure || textView.isSecureTextEntry ? nil : result
        )
      }
    default:
      throw notATextInput
    }
  }

  private static func firstTextInput(in view: UIView) -> UIView? {
    guard !isConcealed(view) else {
      return nil
    }
    if view is UITextField || view is UITextView {
      return view
    }
    for subview in view.subviews {
      if let textInput = firstTextInput(in: subview) {
        return textInput
      }
    }
    return nil
  }

  // MARK: - Scroll

  struct Scroll: Encodable {
    struct Offset: Encodable {
      let x: Double
      let y: Double

      init(_ point: CGPoint) {
        x = point.x
        y = point.y
      }
    }

    let moved: Bool
    let before: Offset
    let after: Offset
    let type: String
  }

  /// Moves the content of the nearest scroll-enabled scroll view at the point whose content and insets are
  /// longer than its bounds on the axis of the direction, else of the nearest scroll-enabled scroll view. The
  /// current offset does not count, so a scroll view already at its end on that axis is still chosen, and
  /// `moved` is false.
  /// Setting the content offset calls the scroll view delegate, which sends React Native onScroll.
  private static func scroll(
    at point: CGPoint,
    direction: AgentControlCommand.ScrollDirection,
    amount: Double
  ) throws(AgentControlError) -> Scroll {
    let hitView = try hitTest(point).view
    let scrollViews = sequence(first: hitView, next: \.superview).compactMap { $0 as? UIScrollView }
      .filter(\.isScrollEnabled)
    guard let nearest = scrollViews.first else {
      throw AgentControlError(
        status: 422,
        code: "no_scroll_view",
        message: "No scroll view that can scroll holds the \(describe(hitView)) at \(describe(point)). "
          + "Send `snapshot`, then scroll at a point inside a list or a ScrollView."
      )
    }
    let scrollView = scrollViews.first { direction.canScroll(within: offsetRange(of: $0)) } ?? nearest
    let before = scrollView.contentOffset
    let offset = direction.offset(from: before, by: amount, within: offsetRange(of: scrollView))
    if offset != before {
      scrollView.setContentOffset(offset, animated: false)
    }
    let after = scrollView.contentOffset
    return Scroll(moved: after != before, before: .init(before), after: .init(after), type: describe(scrollView))
  }

  /// Every content offset that the scroll view shows without bouncing.
  private static func offsetRange(of scrollView: UIScrollView) -> CGRect {
    let inset = scrollView.adjustedContentInset
    let minimum = CGPoint(x: -inset.left, y: -inset.top)
    let maximum = CGPoint(
      x: max(minimum.x, scrollView.contentSize.width + inset.right - scrollView.bounds.width),
      y: max(minimum.y, scrollView.contentSize.height + inset.bottom - scrollView.bounds.height)
    )
    return CGRect(x: minimum.x, y: minimum.y, width: maximum.x - minimum.x, height: maximum.y - minimum.y)
  }

  // MARK: - Long press

  struct LongPress: Encodable {
    let method: String
    let durationMs: Int
    let target: Target
  }

  /// Holds a React Native touch at the point. The main queue stays free during the hold, so that JS timers,
  /// such as the one of Pressable's onLongPress, and other commands run. Calls `completion` after the touch end.
  private static func longPress(
    at point: CGPoint,
    durationMs: Int,
    completion: @escaping (LongPress) -> Void
  ) throws(AgentControlError) {
    let (window, hitView) = try hitTest(point)
    guard let touch = AgentControlReactTouch.begin(on: hitView, at: window.convert(point, to: hitView)) else {
      throw AgentControlError(
        status: 422,
        code: "not_supported",
        message: "The \(describe(hitView)) at \(describe(point)) is not in a React Native view, and agent control can "
          + "long-press React Native views only. Send `snapshot`, then long-press the centre of a React Native node."
      )
    }
    let target = target(hitView)
    touchHeldUntil = ProcessInfo.processInfo.systemUptime + Double(durationMs) / 1000
    DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(durationMs)) {
      defer { touchHeldUntil = nil }
      touch.end()
      completion(LongPress(method: "react-native-touch", durationMs: durationMs, target: target))
    }
  }

  /// The system uptime when the touch of the long press in progress ends, or `nil`.
  private static var touchHeldUntil: TimeInterval?

  // MARK: - Focus and type

  struct Focus: Encodable {
    let focused: Bool
    let target: Target
  }

  /// Makes the text input at the point the first responder of its window, so that `type` adds to the end of
  /// its text. It does not activate the app or the window. Returns a closure that puts the caret at the end
  /// and gives the result.
  private static func focus(at point: CGPoint) throws(AgentControlError) -> () -> Focus {
    let hitView = try hitTest(point).view
    let ancestors = sequence(first: hitView, next: \.superview)
    guard let input = ancestors.first(where: { $0 is UITextField || $0 is UITextView }) else {
      throw AgentControlError(
        status: 422,
        code: "not_a_text_input",
        message: "No UITextField or UITextView is at \(describe(point)): the \(describe(hitView)) there is not in "
          + "one. Send `snapshot`, then focus the centre of a text input's frame."
      )
    }
    guard isEditable(input) else {
      throw AgentControlError(
        status: 422,
        code: "not_editable",
        message: "The text input at \(describe(point)) is not editable, for example because of editable={false}. "
          + "Make it editable before you focus it."
      )
    }
    let focused = input.isFirstResponder || input.becomeFirstResponder()
    let target = target(hitView)
    return {
      if focused, let textInput = input as? UITextInput {
        let end = textInput.endOfDocument
        textInput.selectedTextRange = textInput.textRange(from: end, to: end)
      }
      return Focus(focused: focused, target: target)
    }
  }

  struct TypeText: Encodable {
    let accepted: Bool
    /// Left out for a secure text entry, such as a password.
    let text: String?
    let type: String
  }

  /// Inserts the text at the cursor of the first responder, the way the keyboard does, so that the delegate
  /// approves it and React Native sends onChangeText. Returns a closure that reads the result, to call once
  /// React Native has applied the change.
  private static func typeText(_ text: String) throws(AgentControlError) -> () -> TypeText {
    guard let window = targetWindow else {
      throw noWindow
    }
    let noFocusedInput = { (detail: String) in
      return AgentControlError(
        status: 422,
        code: "no_focused_input",
        message: "Expo Go cannot type, because \(detail). Send `focus` with the point of a text input first."
      )
    }
    guard let responder = firstResponder(in: window) else {
      throw noFocusedInput("no view in the target window has the keyboard focus")
    }
    guard let input = responder as? UIView & UITextInput, responder is UITextField || responder is UITextView else {
      throw noFocusedInput("the view with the keyboard focus is a \(describe(responder)), which takes no text")
    }
    guard isEditable(input) else {
      throw noFocusedInput("the text input with the keyboard focus is not editable")
    }
    let wasSecure = isSecure(input)
    let before = textOf(input)
    let selection = input.selectedTextRange.map { range in
      let start = input.offset(from: input.beginningOfDocument, to: range.start)
      return NSRange(location: start, length: input.offset(from: range.start, to: range.end))
    }
    let expected = AgentControlCommand.text(
      inserting: text,
      into: before,
      replacing: selection ?? NSRange(location: (before as NSString).length, length: 0)
    )
    input.insertText(text)
    return {
      let after = textOf(input)
      return TypeText(
        accepted: after == expected,
        text: wasSecure || isSecure(input) ? nil : after,
        type: describe(input)
      )
    }
  }

  private static func isEditable(_ input: UIView) -> Bool {
    switch input {
    // React Native sets `isEnabled` from `editable`.
    case let textField as UITextField: return textField.isEnabled
    case let textView as UITextView: return textView.isEditable
    default: return false
    }
  }

  private static func isSecure(_ input: UIView) -> Bool {
    switch input {
    case let textField as UITextField: return textField.isSecureTextEntry
    case let textView as UITextView: return textView.isSecureTextEntry
    default: return false
    }
  }

  private static func textOf(_ input: UIView) -> String {
    switch input {
    case let textField as UITextField: return textField.text ?? ""
    case let textView as UITextView: return textView.text ?? ""
    default: return ""
    }
  }

  private static func firstResponder(in view: UIView) -> UIView? {
    if view.isFirstResponder {
      return view
    }
    for subview in view.subviews {
      if let responder = firstResponder(in: subview) {
        return responder
      }
    }
    return nil
  }

  // MARK: - Back

  struct Back: Encodable {
    /// `navigation-pop` or `accessibility-escape`.
    let method: String
  }

  /// Pops a navigation stack, as its back button does. The stack is the deepest one with a previous screen in
  /// the frontmost view controller of the presented chain that has one, and its view must be visible in the
  /// target window. A react-native-screens native stack tells JS about the pop. When there is no such stack, or
  /// the pop removes nothing, sends the accessibility escape up the responder chain, as the VoiceOver escape
  /// gesture does.
  private static func back() throws(AgentControlError) -> Back {
    guard let window = targetWindow, let root = window.rootViewController else {
      throw noWindow
    }
    var presentedChain = [root]
    while let presented = presentedChain.last?.presentedViewController, !presented.isBeingDismissed {
      presentedChain.append(presented)
    }
    let navigationController = presentedChain.reversed().lazy
      .compactMap { poppableNavigationController(in: $0, window: window) }
      .first
    if navigationController?.popViewController(animated: false) != nil {
      return Back(method: "navigation-pop")
    }
    var responder: UIResponder? = firstResponder(in: window) ?? presentedChain.last?.viewIfLoaded
    while let current = responder {
      if current.accessibilityPerformEscape() {
        return Back(method: "accessibility-escape")
      }
      responder = current.next
    }
    throw AgentControlError(
      status: 422,
      code: "nothing_to_go_back",
      message: "Nothing in front can go back: no navigation stack in the target window popped a previous screen, "
        + "and no view handles the accessibility escape. Tap the app's own back button instead."
    )
  }

  /// A stack inside another is in front of it, so the deepest stack with more than one screen wins. Only view
  /// controllers whose view is visible in the window count.
  private static func poppableNavigationController(
    in viewController: UIViewController,
    window: UIWindow
  ) -> UINavigationController? {
    guard let view = viewController.viewIfLoaded, isVisible(view, in: window) else {
      return nil
    }
    for child in viewController.children.reversed() {
      if let navigationController = poppableNavigationController(in: child, window: window) {
        return navigationController
      }
    }
    if let navigationController = viewController as? UINavigationController,
      navigationController.viewControllers.count > 1
    {
      return navigationController
    }
    return nil
  }

  // MARK: - Screenshot

  struct Screenshot: Encodable {
    let method: String
    /// Has no effect on the `layer` method.
    let afterScreenUpdates: Bool
    /// What drawHierarchy returned: false when the snapshot misses image data. `nil` for `layer`.
    let drawHierarchyResult: Bool?
    let width: Int
    let height: Int
    let scale: Double
    let png: String

    // Writes `null` for `drawHierarchyResult` instead of leaving it out.
    func encode(to encoder: Encoder) throws {
      var container = encoder.container(keyedBy: CodingKeys.self)
      try container.encode(method, forKey: .method)
      try container.encode(afterScreenUpdates, forKey: .afterScreenUpdates)
      try container.encode(drawHierarchyResult, forKey: .drawHierarchyResult)
      try container.encode(width, forKey: .width)
      try container.encode(height, forKey: .height)
      try container.encode(scale, forKey: .scale)
      try container.encode(png, forKey: .png)
    }

    private enum CodingKeys: String, CodingKey {
      case method, afterScreenUpdates, drawHierarchyResult, width, height, scale, png
    }
  }

  private static func screenshot(
    _ method: AgentControlCommand.ScreenshotMethod,
    afterScreenUpdates: Bool
  ) throws(AgentControlError) -> Screenshot {
    guard let window = targetWindow else {
      throw noWindow
    }
    let format = UIGraphicsImageRendererFormat(for: window.traitCollection)
    let renderer = UIGraphicsImageRenderer(bounds: window.bounds, format: format)
    var drawHierarchyResult: Bool?
    let image = renderer.image { context in
      switch method {
      case .draw:
        drawHierarchyResult = window.drawHierarchy(in: window.bounds, afterScreenUpdates: afterScreenUpdates)
      case .layer:
        window.layer.render(in: context.cgContext)
      }
    }
    guard let png = image.pngData() else {
      throw AgentControlError(
        status: 500,
        code: "encoding_failed",
        message: "Expo Go could not encode the \(Int(window.bounds.width))×\(Int(window.bounds.height)) pt "
          + "screenshot as PNG. Try again, or try the other method."
      )
    }
    return Screenshot(
      method: method.rawValue,
      afterScreenUpdates: afterScreenUpdates,
      drawHierarchyResult: drawHierarchyResult,
      width: Int(image.size.width * image.scale),
      height: Int(image.size.height * image.scale),
      scale: Double(image.scale),
      png: png.base64EncodedString()
    )
  }

  // MARK: - Windows and views

  /// The window that holds Home or the project. The app delegate keeps it; the others are fallbacks.
  private static var targetWindow: UIWindow? {
    if let window = (UIApplication.shared.delegate as? AppDelegate)?.window, window.windowScene != nil {
      return window
    }
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
      .sorted { rank(of: $0.activationState) < rank(of: $1.activationState) }
    let windows = scenes.flatMap(\.windows)
    return windows.first(where: \.isKeyWindow) ?? windows.first { !$0.isHidden }
  }

  /// The target window first, then the other windows of its scene.
  private static func sceneWindows() throws(AgentControlError) -> [UIWindow] {
    guard let target = targetWindow else {
      throw noWindow
    }
    return [target] + (target.windowScene?.windows ?? []).filter { $0 !== target }
  }

  /// The first visible view, depth first, whose accessibilityIdentifier, the React Native testID, is
  /// `id`. A view that is hidden or fully transparent, or is inside one, does not count.
  private static func findView(_ id: String) throws(AgentControlError) -> UIView {
    func search(_ view: UIView) -> UIView? {
      guard !isConcealed(view) else {
        return nil
      }
      if view.accessibilityIdentifier == id {
        return view
      }
      for subview in view.subviews {
        if let match = search(subview) {
          return match
        }
      }
      return nil
    }
    for window in try sceneWindows() {
      if let view = search(window) {
        return view
      }
    }
    throw AgentControlError(
      status: 422,
      code: "element_not_found",
      message: "No visible view has the testID `\(id)`. "
        + "Send `snapshot` to list the identifiers and see which are hidden."
    )
  }

  /// The deepest view that takes a click at `point` in the target window. The snapshot gives the frames
  /// of the target window's views in the same coordinates.
  private static func hitTest(_ point: CGPoint) throws(AgentControlError) -> (window: UIWindow, view: UIView) {
    guard let window = targetWindow else {
      throw noWindow
    }
    guard window.bounds.contains(point) else {
      throw AgentControlError(
        status: 422,
        code: "point_outside_window",
        message: "The point \(describe(point)) is outside the target window, which is "
          + String(format: "%g×%g pt. ", window.bounds.width, window.bounds.height)
          + "The window can have changed size. Send `snapshot` again, then use the centre of a frame from it."
      )
    }
    guard let view = window.hitTest(point, with: nil) else {
      throw AgentControlError(
        status: 422,
        code: "nothing_at_point",
        message: "No view in the target window takes a click at \(describe(point)). "
          + "Send `snapshot` again, then use the centre of a frame from it."
      )
    }
    return (window, view)
  }

  private static func target(_ view: UIView) -> Target {
    return Target(identifier: view.accessibilityIdentifier, type: describe(view))
  }

  private static let noWindow = AgentControlError(
    status: 503,
    code: "no_window",
    message: "Expo Go has no window to act on. Open the Expo Go window, then send `status` to check."
  )

  /// In the window, and neither the view nor an ancestor up to the window is hidden or almost transparent.
  private static func isVisible(_ view: UIView, in window: UIWindow) -> Bool {
    return view.window === window
      && sequence(first: view, next: \.superview).allSatisfy { !$0.isHidden && $0.alpha > 0.01 }
  }

  /// Hidden or fully transparent. A view inside a concealed view is concealed too.
  private static func isConcealed(_ view: UIView) -> Bool {
    return view.isHidden || view.alpha <= 0
  }

  private static func describe(_ view: UIView) -> String {
    return String(describing: type(of: view))
  }

  private static func describe(_ point: CGPoint) -> String {
    return String(format: "(%g, %g)", point.x, point.y)
  }

  private static func rank(of state: UIScene.ActivationState) -> Int {
    switch state {
    case .foregroundActive: return 0
    case .foregroundInactive: return 1
    case .background: return 2
    default: return 3
    }
  }

  private static func name(of state: UIScene.ActivationState) -> String {
    switch state {
    case .foregroundActive: return "foregroundActive"
    case .foregroundInactive: return "foregroundInactive"
    case .background: return "background"
    case .unattached: return "unattached"
    @unknown default: return "unknown"
    }
  }

  private static func name(of state: UIApplication.State) -> String {
    switch state {
    case .active: return "active"
    case .inactive: return "inactive"
    case .background: return "background"
    @unknown default: return "unknown"
    }
  }
}
#endif

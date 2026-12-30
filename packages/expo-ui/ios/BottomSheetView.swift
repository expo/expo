// Copyright 2025-present 650 Industries. All rights reserved.

import SwiftUI
import ExpoModulesCore

@ViewProps(extending: ExpoUIViewProps.self)
public struct BottomSheetProps {
  var isPresented: Bool = false
  var fitToContents: Bool = false
  var onIsPresentedChange: (IsPresentedChangeEvent) -> Void
  var onDismiss: () -> Void
}

struct SizePreferenceKey: PreferenceKey {
  static var defaultValue: CGSize?

  static func reduce(value: inout CGSize?, nextValue: () -> CGSize?) {
    guard let nextValue = nextValue() else {
      return
    }
    value = nextValue
  }
}

private struct ReadSizeModifier: ViewModifier {
  private var sizeView: some View {
    GeometryReader { geometry in
      Color.clear
        .preference(key: SizePreferenceKey.self, value: geometry.size)
        .allowsHitTesting(false)
    }
  }

  func body(content: Content) -> some View {
    content.background(sizeView)
  }
}

private struct BottomSheetSizeReader<Content: View>: View {
  let content: Content
  let onSizeChange: ((CGSize) -> Void)?

  init(
    content: Content,
    onSizeChange: ((CGSize) -> Void)? = nil
  ) {
    self.content = content
    self.onSizeChange = onSizeChange
  }

  var body: some View {
    content
      .modifier(ReadSizeModifier())
      .onPreferenceChange(SizePreferenceKey.self) { size in
        if let size, let onSizeChange {
          onSizeChange(size)
        }
      }
  }
}

@ExpoView<BottomSheetProps>
public struct BottomSheetView: View {
  @State private var isPresented: Bool = false
  @State private var childrenSize: CGSize = .zero

  private func handleSizeChange(_ size: CGSize) {
    guard childrenSize != size else { return }
    childrenSize = size
  }

  @ViewBuilder
  private func contentChildren() -> some View {
    ForEach(children.withoutSlots()) { $0 }
  }

  @ViewBuilder
  private var sheetContent: some View {
    if props.fitToContents {
      let content = BottomSheetSizeReader(
        content: contentChildren(),
        onSizeChange: handleSizeChange
      )
      if #available(iOS 16.0, tvOS 16.0, *) {
        content.presentationDetents(childrenSize.height > 0 ? [.height(childrenSize.height)] : [.medium])
      } else {
        content
      }
    } else {
      contentChildren()
    }
  }

  @ViewBuilder
  private var presentedContent: some View {
    if let background = children.slot("presentationBackground") {
      sheetContent
        .presentationBackground { background }
        .keepsFocusedFieldAboveKeyboard()
    } else {
      sheetContent
        .keepsFocusedFieldAboveKeyboard()
    }
  }

  @ViewBuilder
  private var anchor: some View {
    if let anchorView = children.slot("anchor") {
      anchorView
    } else {
      Color.clear.frame(width: 0, height: 0)
    }
  }

  public var body: some View {
    anchor
      .sheet(isPresented: $isPresented, onDismiss: {
        props.onDismiss()
      }) {
        presentedContent
      }
      .onChange(of: isPresented, perform: { newIsPresented in
        if props.isPresented == newIsPresented {
          return
        }
        props.onIsPresentedChange(IsPresentedChangeEvent(isPresented: newIsPresented))
      })
      .onChange(of: props.isPresented) { newValue in
        isPresented = newValue
      }
      .onAppear {
        isPresented = props.isPresented
      }
      .applyExpoUIViewProps(props.base, appContext: appContext)
  }
}

// MARK: - Keyboard avoidance

private extension View {
  @ViewBuilder
  func keepsFocusedFieldAboveKeyboard() -> some View {
    #if os(iOS)
    background(SheetKeyboardAvoidance())
    #else
    self
    #endif
  }
}

#if os(iOS)
/**
 Keeps a focused text field in the sheet above the keyboard.

 The sheet's React Native content keeps the size React Native gave it, so the keyboard covers the
 bottom of a scroll view in the sheet, and the scroll view can't scroll its last fields above the
 keyboard. While the keyboard is up, this adds a bottom inset to the outermost scroll view for the
 part the keyboard covers, and scrolls the focused field into view, in the keyboard's animation.
 */
private struct SheetKeyboardAvoidance: UIViewRepresentable {
  func makeUIView(context: Context) -> KeyboardAvoidanceView {
    let view = KeyboardAvoidanceView()
    view.isUserInteractionEnabled = false
    return view
  }

  func updateUIView(_ view: KeyboardAvoidanceView, context: Context) {}

  final class KeyboardAvoidanceView: UIView {
    private weak var scrollView: UIScrollView?
    private var addedInset: CGFloat = 0
    private var keyboardFrame: CGRect?

    override func didMoveToWindow() {
      super.didMoveToWindow()
      let center = NotificationCenter.default
      if window == nil {
        center.removeObserver(self)
        restore()
      } else {
        center.addObserver(
          self,
          selector: #selector(keyboardWillChangeFrame(_:)),
          name: UIResponder.keyboardWillChangeFrameNotification,
          object: nil
        )
        center.addObserver(
          self,
          selector: #selector(keyboardWillHide(_:)),
          name: UIResponder.keyboardWillHideNotification,
          object: nil
        )
        center.addObserver(
          self,
          selector: #selector(textDidBeginEditing(_:)),
          name: UITextField.textDidBeginEditingNotification,
          object: nil
        )
        center.addObserver(
          self,
          selector: #selector(textDidBeginEditing(_:)),
          name: UITextView.textDidBeginEditingNotification,
          object: nil
        )
      }
    }

    /// The view of the sheet's content: the presented controller's view.
    private var sheetContentView: UIView? {
      var responder: UIResponder? = self
      while let current = responder {
        if let controller = current as? UIViewController, controller.sheetPresentationController != nil {
          return controller.view
        }
        responder = current.next
      }
      return nil
    }

    /// The outermost vertical scroll view in the sheet, breadth first.
    private func findScrollView(in root: UIView) -> UIScrollView? {
      var queue: [UIView] = [root]
      while !queue.isEmpty {
        let view = queue.removeFirst()
        if let scrollView = view as? UIScrollView, !(view is UITextView),
           scrollView.contentSize.height > 0 || scrollView.bounds.height > 0 {
          return scrollView
        }
        queue.append(contentsOf: view.subviews)
      }
      return nil
    }

    private func findFirstResponder(in view: UIView) -> UIView? {
      if view.isFirstResponder {
        return view
      }
      for subview in view.subviews {
        if let responder = findFirstResponder(in: subview) {
          return responder
        }
      }
      return nil
    }

    @objc private func keyboardWillChangeFrame(_ notification: Notification) {
      guard let window, let end = notification.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect else {
        return
      }
      let frame = window.convert(end, from: nil)
      guard frame.minY < window.bounds.maxY else {
        return
      }
      keyboardFrame = frame
      animate(alongside: notification) { self.apply() }
    }

    @objc private func keyboardWillHide(_ notification: Notification) {
      keyboardFrame = nil
      animate(alongside: notification) { self.restore() }
    }

    @objc private func textDidBeginEditing(_ notification: Notification) {
      // Moving to another field while the keyboard is up (for example with the Return key).
      guard keyboardFrame != nil, let field = notification.object as? UIView, let scrollView,
            field.isDescendant(of: scrollView) else {
        return
      }
      UIView.animate(withDuration: 0.25) { self.reveal(field) }
    }

    private func animate(alongside notification: Notification, _ changes: @escaping () -> Void) {
      let duration = notification.userInfo?[UIResponder.keyboardAnimationDurationUserInfoKey] as? Double ?? 0.25
      let curve = notification.userInfo?[UIResponder.keyboardAnimationCurveUserInfoKey] as? UInt ?? 7
      // Let the sheet lay out for the keyboard first, so the frames below are final.
      DispatchQueue.main.async {
        self.window?.layoutIfNeeded()
        UIView.animate(
          withDuration: duration,
          delay: 0,
          options: UIView.AnimationOptions(rawValue: curve << 16),
          animations: changes
        )
      }
    }

    private func apply() {
      guard let window, let keyboardFrame, let content = sheetContentView,
            let scrollView = findScrollView(in: content) else {
        return
      }
      if self.scrollView !== scrollView {
        restore()
        self.scrollView = scrollView
      }
      let scrollFrame = scrollView.convert(scrollView.bounds, to: window)
      let covered = max(0, scrollFrame.maxY - keyboardFrame.minY)
      scrollView.contentInset.bottom += covered - addedInset
      scrollView.verticalScrollIndicatorInsets.bottom += covered - addedInset
      addedInset = covered
      if let field = findFirstResponder(in: scrollView) {
        reveal(field)
      }
    }

    /// Scrolls `field` into the part of the scroll view above the keyboard, with a 16pt gap.
    private func reveal(_ field: UIView) {
      guard let scrollView else {
        return
      }
      let visibleHeight = scrollView.bounds.height - scrollView.adjustedContentInset.bottom
      let fieldFrame = field.convert(field.bounds, to: scrollView)
      let fieldBottom = fieldFrame.maxY + 16 - scrollView.contentOffset.y
      let fieldTop = fieldFrame.minY - scrollView.contentOffset.y
      var offset = scrollView.contentOffset
      if fieldBottom > visibleHeight {
        offset.y += fieldBottom - visibleHeight
      } else if fieldTop < 0 {
        offset.y += fieldTop
      } else {
        return
      }
      let maxOffset = scrollView.contentSize.height + scrollView.adjustedContentInset.bottom - scrollView.bounds.height
      offset.y = min(max(offset.y, -scrollView.adjustedContentInset.top), max(maxOffset, 0))
      scrollView.contentOffset = offset
    }

    private func restore() {
      guard let scrollView else {
        return
      }
      scrollView.contentInset.bottom -= addedInset
      scrollView.verticalScrollIndicatorInsets.bottom -= addedInset
      addedInset = 0
      self.scrollView = nil
    }
  }
}
#endif

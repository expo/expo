import SwiftUI
import ExpoModulesCore

@ExpoView<ConfirmationDialogProps>
public struct ConfirmationDialogView: View {
  @State private var isPresented: Bool = false

  public var body: some View {
    triggerContent
      .confirmationDialog(
        props.title,
        isPresented: $isPresented,
        titleVisibility: props.titleVisibility.toVisibility()
      ) {
        actionsContent
      } message: {
        messageContent
      }
      .onAppear {
        isPresented = props.isPresented
      }
      .onChange(of: isPresented) { newValue in
        if props.isPresented != newValue {
          props.onIsPresentedChange(IsPresentedChangeEvent(isPresented: newValue))
        }
      }
      .onChange(of: props.isPresented) { newValue in
        isPresented = newValue
      }
      .applyExpoUIViewProps(props.base, appContext: appContext)
  }

  @ViewBuilder
  private var triggerContent: some View {
    if let trigger = children.slot("trigger") {
      trigger
    } else {
      EmptyView()
        .onAppear {
          log.warn("ConfirmationDialog requires a ConfirmationDialog.Trigger child to be visible")
        }
    }
  }

  @ViewBuilder
  private var actionsContent: some View {
    if let actions = children.slot("actions") {
      actions
    }
  }

  @ViewBuilder
  private var messageContent: some View {
    if let message = children.slot("message") {
      message
    }
  }
}

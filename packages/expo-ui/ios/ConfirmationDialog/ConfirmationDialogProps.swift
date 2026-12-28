import ExpoModulesCore

@ViewProps(extending: ExpoUIViewProps.self)
public struct ConfirmationDialogProps {
  var title: String = ""
  var isPresented: Bool = false
  var titleVisibility: VisibilityOptions = .automatic
  var onIsPresentedChange: (IsPresentedChangeEvent) -> Void
}

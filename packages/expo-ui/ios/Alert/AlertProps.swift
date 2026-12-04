import ExpoModulesCore

@ViewProps(extending: ExpoUIViewProps.self)
public struct AlertProps {
  var title: String = ""
  var isPresented: Bool = false
  var onIsPresentedChange: (IsPresentedChangeEvent) -> Void
}

// Copyright 2015-present 650 Industries. All rights reserved.

#if targetEnvironment(macCatalyst)
import SwiftUI
import UIKit

/// What the panes show in the preview and open over the Mac window. A pane cannot take the keyboard,
/// so each of these shows in the project's window, which is the key window.
extension MacWindowController {
  /// Shows a section of Home. A project in front goes to the background, as with Project > Go Home.
  @MainActor
  func showHomeTab(_ tab: HomeTab) {
    homeTab = tab
    showsAccount = false
    if isProjectInFront {
      DevMenuManager.shared.goHome()
    }
  }

  /// Shows the account in the preview, or the sign-in when no account is signed in. A project in
  /// front goes to the background.
  @MainActor
  func showAccount() {
    showsAccount = true
    if isProjectInFront {
      DevMenuManager.shared.goHome()
    }
  }

  /// Asks for the URL of a project, then opens it. The same prompt as the "+" button of Home on iOS.
  @MainActor
  func enterURL() {
    let alert = UIAlertController(
      title: "Add project by URL",
      message: "Enter the URL of your development server or project.",
      preferredStyle: .alert
    )
    let connect = UIAlertAction(title: "Connect", style: .default) { [weak self, weak alert] _ in
      if let url = EnterURLForm.connectURL(alert?.textFields?.first?.text ?? "") {
        self?.homeViewModel?.openApp(url: url)
      }
    }
    connect.isEnabled = false
    alert.addTextField { textField in
      textField.placeholder = "exp://192.168.1.1:8081"
      textField.autocapitalizationType = .none
      textField.autocorrectionType = .no
      textField.keyboardType = .URL
    }
    let enableConnect = UIAction { [weak connect] action in
      connect?.isEnabled = EnterURLForm.canConnect((action.sender as? UITextField)?.text ?? "")
    }
    alert.textFields?.first?.addAction(enableConnect, for: .editingChanged)
    alert.addAction(UIAlertAction(title: "Cancel", style: .cancel))
    alert.addAction(connect)
    alert.preferredAction = connect
    topViewController?.present(alert, animated: true)
  }

  /// Shows the source code explorer of the developer menu. It has a search field and an editor, which
  /// need the keyboard, so it cannot show inside the inspector.
  @MainActor
  func showSourceCodeExplorer() {
    topViewController?.present(UIHostingController(rootView: SourceCodeExplorerSheet()), animated: true)
  }

  private var topViewController: UIViewController? {
    var viewController = projectWindow?.rootViewController
    while let presented = viewController?.presentedViewController {
      viewController = presented
    }
    return viewController
  }
}

private struct SourceCodeExplorerSheet: View {
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    NavigationView {
      SourceMapExplorerView()
        .toolbar {
          ToolbarItem(placement: .cancellationAction) {
            Button("Done") {
              dismiss()
            }
          }
        }
    }
    .navigationViewStyle(.stack)
  }
}
#endif

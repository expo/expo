//  Copyright © 2025 650 Industries. All rights reserved.

import SwiftUI
import AuthenticationServices
import AppTrackingTransparency
import ExpoApplication
import ExpoModulesCore

struct SettingsTabView: View {
  @Binding var selectedTab: HomeTab
  @EnvironmentObject var viewModel: HomeViewModel
  @State private var shouldShowTrackingSection = false
  @State private var isTrackingRequestInFlight = false
  @State private var isDeleting = false
  @State private var deletionError: String?
  @State private var authSession: ASWebAuthenticationSession?
  private let context = AuthPresentationContextProvider()

  var body: some View {
    ScrollView {
      VStack(spacing: 24) {
        VStack(alignment: .leading, spacing: 16) {
          Text("Theme")
            .font(.headline)
            .foregroundColor(.primary)

#if targetEnvironment(macCatalyst)
          Picker("Theme", selection: Binding(get: { viewModel.selectedTheme }, set: { viewModel.updateTheme($0) })) {
            Text("Automatic").tag(0)
            Text("Light").tag(1)
            Text("Dark").tag(2)
          }
          .pickerStyle(.segmented)
          .labelsHidden()
#else
          VStack(spacing: 0) {
            ThemeOption(
              icon: "circle.lefthalf.filled.righthalf.striped.horizontal",
              title: "Automatic",
              isSelected: viewModel.selectedTheme == 0,
              action: { viewModel.updateTheme(0) }
            )
            Divider()
            ThemeOption(
              icon: "sun.max",
              title: "Light",
              isSelected: viewModel.selectedTheme == 1,
              action: { viewModel.updateTheme(1) }
            )
            Divider()
            ThemeOption(
              icon: "moon",
              title: "Dark",
              isSelected: viewModel.selectedTheme == 2,
              action: { viewModel.updateTheme(2) }
            )
          }
          .background(Color.expoSecondarySystemBackground)
          .clipShape(RoundedRectangle(cornerRadius: BorderRadius.large))
#endif

          Text("Automatic follows your device's system appearance.")
            .font(.caption)
            .foregroundColor(.secondary)
        }

#if !targetEnvironment(macCatalyst)
        VStack(alignment: .leading, spacing: 16) {
          Text("Tool Menu Gestures")
            .font(.headline)
            .foregroundColor(.primary)

          VStack(spacing: 0) {
            GestureOption(
              imageName: "shake-device",
              title: "Shake device",
              isEnabled: viewModel.shakeToShowDevMenu,
              action: { viewModel.updateShakeGesture(!viewModel.shakeToShowDevMenu) }
            )
            Divider()
            GestureOption(
              imageName: "three-finger-long-press",
              title: "Three-finger long press",
              isEnabled: viewModel.threeFingerLongPressEnabled,
              action: { viewModel.updateThreeFingerGesture(!viewModel.threeFingerLongPressEnabled) }
            )
          }
          .background(Color.expoSecondarySystemBackground)
          .clipShape(RoundedRectangle(cornerRadius: BorderRadius.large))

          Text("Selected gestures will open the tool menu.")
            .font(.caption)
            .foregroundColor(.secondary)
        }

        if shouldShowTrackingSection {
          VStack(alignment: .leading, spacing: 16) {
            Text("Tracking")
              .font(.headline)
              .foregroundColor(.primary)

            Text("The system prompt lets you choose whether to allow tracking.")
              .font(.subheadline)
              .foregroundColor(.secondary)

            VStack(spacing: 0) {
              Button {
                requestTrackingPermission()
              } label: {
                HStack {
                  Text("Show prompt")
                    .font(.body)
                    .foregroundColor(.primary)
                    .multilineTextAlignment(.leading)

                  Spacer()

                  if isTrackingRequestInFlight {
                    ProgressView()
                  }
                }
                .padding()
              }
              .disabled(isTrackingRequestInFlight)
              .buttonStyle(PlainButtonStyle())
            }
            .background(Color.expoSecondarySystemBackground)
            .clipShape(RoundedRectangle(cornerRadius: BorderRadius.large))

            if let destination = URL(string: "https://expo.dev/privacy") {
              Link("Learn more about what data Expo collects and why.", destination: destination)
                .font(.caption)
                .foregroundColor(.expoBlue)
            }
          }
        }
#endif
        VStack(alignment: .leading, spacing: 16) {
          Text("App Info")
            .font(.headline)
            .foregroundColor(.primary)

          VStack(spacing: 0) {
            AppInfoRow(label: "Client Version", value: Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "Unknown")
            Divider()
            AppInfoRow(label: "Supported SDK", value: getExpoSDKVersion())
            if let expiration = appExpirationValue() {
              Divider()
              AppInfoRow(label: "Expires in", value: expiration)
            }
          }
          .background(Color.expoSecondarySystemBackground)
          .clipShape(RoundedRectangle(cornerRadius: BorderRadius.large))

          Button("Copy Build Info") {
            copyBuildInfoToClipboard()
          }
          .frame(maxWidth: .infinity)
          .padding()
          .background(Color.expoSecondarySystemBackground)
          .foregroundColor(.primary)
          .clipShape(RoundedRectangle(cornerRadius: BorderRadius.large))
        }

        if viewModel.isAuthenticated {
          VStack(alignment: .leading, spacing: 16) {
            Text("Delete Account")
              .font(.headline)
              .foregroundColor(.primary)

            VStack(alignment: .leading, spacing: 12) {
              HStack(spacing: 12) {
                Image(systemName: "trash")
                  .font(.title2)
                  .foregroundColor(.red)

                Text("Delete your account")
                  .font(.headline)
                  .foregroundColor(.primary)
              }

              Text("This action is irreversible. It will delete your personal account, projects, and activity.")
                .font(.body)
                .foregroundColor(.secondary)

              if let error = deletionError {
                Text(error)
                  .font(.body)
                  .foregroundColor(.white)
                  .padding()
                  .frame(maxWidth: .infinity)
                  .background(Color.red)
                  .clipShape(RoundedRectangle(cornerRadius: BorderRadius.medium))
              }

              Button {
                handleDeleteAccount()
              } label: {
                Text(isDeleting ? "Deleting..." : "Delete Account")
                  .font(.body)
                  .fontWeight(.medium)
                  .foregroundColor(.red)
                  .frame(maxWidth: .infinity)
                  .padding()
                  .background(Color.red.opacity(0.1))
                  .clipShape(RoundedRectangle(cornerRadius: BorderRadius.medium))
              }
              .buttonStyle(PlainButtonStyle())
              .disabled(isDeleting)
            }
            .padding()
            .background(Color.expoSecondarySystemBackground)
            .clipShape(RoundedRectangle(cornerRadius: BorderRadius.large))
          }
        }
      }
      .tabContentLayout()
    }
    .background(Color.expoSystemBackground)
    .navigationTitle(HomeTab.settings.title)
    .navigationBarTitleDisplayMode(.large)
    .task {
      await refreshTrackingStatus()
    }
  }

  private func getExpoSDKVersion() -> String {
    return getSupportedSDKVersion()
  }

  private func appExpirationValue() -> String? {
    guard let expiration = EXProvisioningProfile.main().expirationDate() else {
      return nil
    }

    let calendar = Calendar.current
    let today = calendar.startOfDay(for: Date())
    let expirationDay = calendar.startOfDay(for: expiration)
    let days = calendar.dateComponents([.day], from: today, to: expirationDay).day ?? 0

    if days == 0 {
      return "today"
    } else if days == 1 {
      return "1 day"
    }
    return "\(days) days"
  }

  private func copyBuildInfoToClipboard() {
    let buildInfo = """
    Client Version: \(Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "Unknown")
    Supported SDK: \(getExpoSDKVersion())
    """

    UIPasteboard.general.string = buildInfo
  }

  private func handleDeleteAccount() {
    guard !isDeleting else { return }

    deletionError = nil
    isDeleting = true

    let redirectBase = "expauth://after-delete"
    let websiteOrigin = "https://expo.dev"
    guard let encodedRedirect = redirectBase.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed),
          let url = URL(string: "\(websiteOrigin)/settings/delete-user-expo-go?post_delete_redirect_uri=\(encodedRedirect)") else {
      deletionError = "Failed to create delete account URL"
      isDeleting = false
      return
    }

    let session = ASWebAuthenticationSession(url: url, callbackURLScheme: "expauth") { [self] callbackURL, error in
      authSession = nil
      isDeleting = false

      if let error {
        if case ASWebAuthenticationSessionError.canceledLogin = error {
          return
        }
        deletionError = error.localizedDescription
        return
      }

      if callbackURL != nil {
        viewModel.signOut()
        selectedTab = .home
      }
    }

    session.presentationContextProvider = context
    session.prefersEphemeralWebBrowserSession = false
    authSession = session
    session.start()
  }

  private func refreshTrackingStatus() async {
    let status = ATTrackingManager.trackingAuthorizationStatus
    await MainActor.run {
      shouldShowTrackingSection = (status == .notDetermined)
    }
  }

  private func requestTrackingPermission() {
    guard !isTrackingRequestInFlight else { return }
    isTrackingRequestInFlight = true

    ATTrackingManager.requestTrackingAuthorization { status in
      DispatchQueue.main.async {
        isTrackingRequestInFlight = false
        shouldShowTrackingSection = (status == .notDetermined)
      }
    }
  }
}

private class AuthPresentationContextProvider: NSObject, ASWebAuthenticationPresentationContextProviding {
  func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
    return SceneGeometry.keyWindow() ?? ASPresentationAnchor()
  }
}

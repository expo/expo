// Copyright 2015-present 650 Industries. All rights reserved.

import SwiftUI

struct LocalNetworkPermissionView: View {
  @ObservedObject var serverService: DevelopmentServerService
  let onContinue: () -> Void

  @State private var hasRequestedPermission = false
  @State private var isCheckingAccess = false
  @State private var showNoAccessMessage = false
  @State private var showTryAgainFailedAlert = false
  @State private var showAlreadyGrantedAlert = false

  private var isDenied: Bool {
    serverService.permissionStatus == .denied
  }

  var body: some View {
    ZStack {
      Color
        .expoSystemBackground
        .ignoresSafeArea(.all)

      VStack(spacing: 24) {
        Image(systemName: "antenna.radiowaves.left.and.right")
          .resizable()
          .scaledToFit()
          .frame(width: 80, height: 80)

        Text("Finding Dev Servers")
          .font(.title)
          .fontWeight(.bold)

        Text("Expo Go needs to access your local network to discover development servers running on your computer.")
          .font(.body)
          .foregroundColor(.secondary)
          .multilineTextAlignment(.center)
          .fixedSize(horizontal: false, vertical: true)

        VStack(spacing: 12) {
          if !hasRequestedPermission {
            promptButton
          } else if isDenied || showNoAccessMessage {
            noAccessButtons
          } else {
            postRequestButtons
          }
        }
      }
      .maxContentWidth()
      .padding()
    }
    .alert("Permission Not Granted", isPresented: $showTryAgainFailedAlert) {
      Button("Open Settings") {
        if let url = URL(string: UIApplication.openSettingsURLString) {
          UIApplication.shared.open(url)
        }
      }
      Button("OK", role: .cancel) {}
    } message: {
      Text("Local network access is still disabled. To discover dev servers, enable it in Settings \u{2192} Privacy & Security \u{2192} Local Network.")
    }
    .alert("Permission Already Granted", isPresented: $showAlreadyGrantedAlert) {
      Button("OK") {
        onContinue()
      }
    } message: {
      Text("Local network access is already enabled. You're all set!")
        .multilineTextAlignment(.center)
    }
  }

  private var promptButton: some View {
    Group {
      Button {
        serverService.startDiscovery()
        hasRequestedPermission = true
      } label: {
        Text("Next")
          .fontWeight(.semibold)
          .frame(maxWidth: .infinity)
          .padding()
      }
      .background(Color.accentColor)
      .foregroundColor(.white)
      .cornerRadius(12)

      Text(allowPromptHint)
        .font(.footnote)
        .foregroundColor(.secondary)
        .multilineTextAlignment(.center)
        .fixedSize(horizontal: false, vertical: true)
    }
  }

  private var allowPromptHint: LocalizedStringKey {
#if targetEnvironment(macCatalyst)
    "When the system prompt pops up, click \"Allow\" to continue."
#else
    "When the system prompt pops up, tap \"Allow\" to continue."
#endif
  }

  private var postRequestButtons: some View {
    Group {
      Button {
        onContinue()
      } label: {
        Text("Done")
          .fontWeight(.semibold)
          .frame(maxWidth: .infinity)
          .padding()
      }
      .background(Color.accentColor)
      .foregroundColor(.white)
      .cornerRadius(12)

      checkAccessButton(label: "I was not prompted") { hasAccess in
        if hasAccess {
          showAlreadyGrantedAlert = true
        } else {
          showNoAccessMessage = true
          showTryAgainFailedAlert = true
        }
      }
    }
  }

  private var noAccessButtons: some View {
    Group {
      Text("Local network permission was not granted. Enable it in Settings \u{2192} Privacy & Security \u{2192} Local Network.")
        .font(.footnote)
        .foregroundColor(.secondary)
        .multilineTextAlignment(.center)
        .fixedSize(horizontal: false, vertical: true)

      Button {
        if let url = URL(string: UIApplication.openSettingsURLString) {
          UIApplication.shared.open(url)
        }
      } label: {
        Text("Open Settings")
          .fontWeight(.semibold)
          .frame(maxWidth: .infinity)
          .padding()
      }
      .background(Color.expoSecondarySystemBackground)
      .foregroundColor(.primary)
      .cornerRadius(12)

      checkAccessButton(label: "Try Again") { hasAccess in
        if hasAccess {
          serverService.startDiscovery()
          onContinue()
        } else {
          showTryAgainFailedAlert = true
        }
      }

      Button {
        onContinue()
      } label: {
        Text("Continue Anyway")
          .fontWeight(.semibold)
          .frame(maxWidth: .infinity)
          .padding()
      }
      .background(Color.expoSecondarySystemBackground)
      .foregroundColor(.secondary)
      .cornerRadius(12)
    }
  }

  private func checkAccessButton(label: String, onResult: @escaping (Bool) -> Void) -> some View {
    Button {
      isCheckingAccess = true
      serverService.stopDiscovery()
      Task {
        let hasAccess = await serverService.checkLocalNetworkAccess()
        isCheckingAccess = false
        onResult(hasAccess)
      }
    } label: {
      if isCheckingAccess {
        ProgressView()
          .frame(maxWidth: .infinity)
          .padding()
      } else {
        Text(label)
          .fontWeight(.semibold)
          .frame(maxWidth: .infinity)
          .padding()
      }
    }
    .disabled(isCheckingAccess)
    .background(Color.expoSecondarySystemBackground)
    .foregroundColor(.secondary)
    .cornerRadius(12)
  }
}

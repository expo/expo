//  Copyright © 2025 650 Industries. All rights reserved.

import SwiftUI
import UIKit

struct DeviceAccountView: View {
  @Environment(\.dismiss) private var dismiss
  @EnvironmentObject var viewModel: HomeViewModel
  @StateObject private var loginViewModel: LoginViewModel
  @State private var isAddingAccount: Bool
  private let onSignedIn: (() -> Void)?

  init(prefilledUsername: String? = nil, onSignedIn: (() -> Void)? = nil) {
    let loginViewModel = LoginViewModel()
    if let prefilledUsername {
      loginViewModel.username = prefilledUsername
    }
    _loginViewModel = StateObject(wrappedValue: loginViewModel)
    _isAddingAccount = State(initialValue: prefilledUsername != nil)
    self.onSignedIn = onSignedIn
  }

  private var showsLogin: Bool {
    !viewModel.hasStoredSessions || isAddingAccount
  }

  private var canClose: Bool {
#if targetEnvironment(macCatalyst)
    // The account is a section of the Mac window, which shows the title and has nothing to dismiss.
    // There the bar only goes back from the sign-in for one more account. The sign-in after an
    // account mismatch is still a sheet.
    return isAddingAccount || onSignedIn != nil
#else
    return true
#endif
  }

  private var showsNavigationBar: Bool {
    showsLogin && canClose
  }

  var body: some View {
    NavigationStack {
      ZStack {
        if !showsLogin {
          AccountSwitcherView(onAddAccount: startAddingAccount)
            .ignoresSafeArea(.keyboard)
            .transition(.opacity)
        } else {
          ScrollView {
            LoginView(
              loginViewModel: loginViewModel,
              onLoginSuccess: handleLoginSuccess,
              onBrowserLogin: {
                finishSignIn(await viewModel.signIn())
              },
              onSSO: {
                finishSignIn(await viewModel.ssoLogin())
              },
              onSignUp: {
                finishSignIn(await viewModel.signUp())
              }
            )
            .padding(.horizontal, 16)
            .padding(.top, 16)
          }
          .transition(.opacity)
        }
      }
      .navigationTitle("Account")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar(showsNavigationBar ? .visible : .hidden, for: .navigationBar)
#if targetEnvironment(macCatalyst)
      // Without its bar, the account is right below the title bar of the Mac window, and the system
      // still draws the effect of a bar over its top.
      .modifier(TopScrollEdgeEffectHidden(isHidden: !showsNavigationBar))
#endif
      .toolbar {
        ToolbarItem(placement: .topBarLeading) {
          Button(action: close) {
            Image(systemName: "xmark")
              .font(.system(size: 16, weight: .medium))
              .foregroundColor(.primary)
          }
        }
      }
      .navigationDestination(isPresented: Binding(
        get: { loginViewModel.phase == .twoFactor && showsLogin },
        set: { if !$0 { loginViewModel.resetToCredentials() } }
      )) {
        ScrollView {
          TwoFactorView(
            loginViewModel: loginViewModel,
            onVerifySuccess: handleLoginSuccess
          )
          .padding(.horizontal, 16)
          .padding(.top, 16)
        }
        .navigationTitle("Two-factor authentication")
      }
    }
    .animation(.default, value: showsLogin)
    .presentationDetents(showsLogin ? [.large] : [.medium, .large])
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background(Color.expoSystemBackground)
  }

  private func startAddingAccount() {
    isAddingAccount = true
  }

  private func close() {
    if isAddingAccount && onSignedIn == nil {
      isAddingAccount = false
    } else {
      dismiss()
    }
  }

  private func handleLoginSuccess(_ sessionSecret: String) async {
    let signedIn = await viewModel.completeLogin(with: sessionSecret)
    loginViewModel.resetToCredentials()
    finishSignIn(signedIn)
  }

  private func finishSignIn(_ signedIn: Bool) {
    guard signedIn || onSignedIn == nil else {
      return
    }
    isAddingAccount = false
    if signedIn {
      onSignedIn?()
    }
  }
}

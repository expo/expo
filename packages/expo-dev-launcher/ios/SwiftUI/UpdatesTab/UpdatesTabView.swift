// Copyright 2015-present 650 Industries. All rights reserved.

import SwiftUI

struct UpdatesTabView: View {
  @EnvironmentObject var viewModel: DevLauncherViewModel

  var body: some View {
    Group {
      if !viewModel.isLoggedIn {
        ScrollView {
          NotSignedInView()
            .padding()
            .maxContentWidth()
        }
      } else if !viewModel.structuredBuildInfo.usesEASUpdates {
        ScrollView {
          NotUsingUpdatesView()
            .padding()
            .maxContentWidth()
        }
      } else {
        BranchesListView()
      }
    }
    #if os(tvOS)
    .background()
    #endif
    .devLauncherToolbar()
  }
}

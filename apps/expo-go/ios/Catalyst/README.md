# Expo Go on Mac Catalyst

This directory holds the Mac-only code of Expo Go. With it, Expo Go runs on the Mac through Mac Catalyst and works as a development host: you open a project from a development server, and the project runs at the size of a phone, a tablet, or an iPhone Duo.

Mac Catalyst support is experimental, and only the Debug configuration supports it for now. Two fixes outside this repository must land upstream before it can merge. See [Patches outside this repository](#patches-outside-this-repository).

## What Mac Catalyst support covers

- **Home.** The four sections show in a sidebar. Home puts its sections in two columns when the window has room. The "+" button opens a project from a URL. The phone onboarding flow does not show, and texts say "click" instead of "tap". Settings has no tool menu gestures section and no tracking section.
- **Projects.** A project opens from a development server or from a URL. The window title shows the project name.
- **Menus.** The View, Project, and Window menus have commands for the sections, the project, and the device size. See [Menus](#menus).
- **Device sizes.** A project runs at the size, the size class, and the safe area of the device you choose. See [Device sizes](#device-sizes).
- **Developer menu.** Press <kbd>Cmd ⌘</kbd> + <kbd>D</kbd> or click the floating gear button.

These parts are not available on the Mac:

- `expo-gl` and `@shopify/react-native-skia`. They have no Mac Catalyst build, so the Mac build does not link them.
- `CameraView.launchScanner()` in `expo-camera` and the contact access picker in `expo-contacts`. They reject, because the system views they use are not available on Mac Catalyst.

The sidebar and the two-column Home are not Mac-only. They follow the window width, so the iPad gets them too. The iPhone keeps one centred column in every orientation. That code stays in **Client/SwiftUI**.

## Build and run

Set up Expo Go for iOS first, as [Developing Expo Go](../../README.md) describes. Run all commands from the repository root.

1. Apply the two patches. Apply the `react-native-screens` patch again after each `pnpm install`, because the install restores the published file.

   ```sh
   git -C react-native-lab/react-native apply ../../apps/expo-go/ios/Catalyst/patches/react-native-hermes-catalyst.patch

   screens="$(cd apps/expo-go/node_modules/react-native-screens && git rev-parse --show-prefix)"
   git apply --directory="$screens" apps/expo-go/ios/Catalyst/patches/react-native-screens-catalyst.patch
   ```

   The `--directory` option is necessary because `node_modules` is inside this repository: `git apply` reads the patch paths from the repository root.

2. Install the pods for the Mac. `EXPO_GO_MAC_CATALYST=1` makes the Podfile leave out `expo-gl` and `@shopify/react-native-skia`.

   ```sh
   (cd apps/expo-go/ios && EXPO_GO_MAC_CATALYST=1 bundle exec pod install)
   ```

3. Build the app. The command signs the app for this Mac only, without a team or entitlements.

   ```sh
   xcodebuild -workspace apps/expo-go/ios/Exponent.xcworkspace -scheme 'Expo Go' -configuration Debug \
     -destination 'platform=macOS,variant=Mac Catalyst,arch=arm64' \
     -derivedDataPath apps/expo-go/ios/build/catalyst \
     ARCHS=arm64 ONLY_ACTIVE_ARCH=YES \
     CODE_SIGN_IDENTITY=- CODE_SIGN_STYLE=Manual DEVELOPMENT_TEAM= PROVISIONING_PROFILE_SPECIFIER= \
     CODE_SIGN_ENTITLEMENTS= build
   ```

4. Open the app. Pass `--initialUrl` to open a project at launch.

   ```sh
   open -n -a "apps/expo-go/ios/build/catalyst/Build/Products/Debug-maccatalyst/Expo Go.app" \
     --args --initialUrl exp://127.0.0.1:8081
   ```

5. Before you build for iOS again, install the iOS pods. The committed **Podfile.lock** is the iOS state.

   ```sh
   (cd apps/expo-go/ios && bundle exec pod install)
   ```

Do not build for iOS and for the Mac at the same time. The Hermes patch copies the Mac Catalyst framework to the same `ios` destination in **Pods/hermes-engine/destroot** as the iOS framework, so the second build can link the wrong one.

To open a project from a development server, sign in to the same Expo account in Expo Go and in Expo CLI. The Mac has the same rule as a physical device. Only the iOS Simulator skips it.

## Patches outside this repository

Two files outside this repository need a change for Mac Catalyst. The **patches** directory holds them, made with `git diff`. Each must land upstream before Mac Catalyst support can merge.

| Patch | Upstream | Change |
| --- | --- | --- |
| **react-native-hermes-catalyst.patch** | The `expo/react-native` fork (`react-native-lab/react-native`) | **build-hermes-xcode.sh** builds Hermes for the `macabi` target when `IS_MACCATALYST` is `YES`. Xcode reports `PLATFORM_NAME=macosx` for Mac Catalyst, so the script built a macOS framework before. The script also removes the old framework before it copies the new one. The patch copies the Mac Catalyst framework to the `ios` destination, which iOS uses too. An upstream fix should give Mac Catalyst its own destination. |
| **react-native-screens-catalyst.patch** | `react-native-screens` 4.31.0 | **ios/RNSScreen.mm** leaves out the sheet background effect on Mac Catalyst. That code sets `UISheetPresentationController.backgroundEffect`, which is not available on Mac Catalyst. |

## Architecture

### Files in this directory

| File | What it does |
| --- | --- |
| **MacWindowController.swift** | Sizes what the Mac window shows: Home, or a project at a device size. |
| **DevicePreset.swift** | The device sizes, and the geometry that places a device in the Mac window. It has no Mac-only API, so `Tests/DevicePresetTests.swift` runs on the iOS Simulator. |
| **AppDelegate+MacMenus.swift** | The View, Project, and Window menu commands. |

The directory is a synchronized folder of the Expo Go target in **Exponent.xcodeproj**. A new Swift file here is part of the app. The project file excludes this README and the patches from the app bundle.

### Window controller

`MacWindowController` is a singleton. The scene delegate attaches it to the app window. `EXRootViewController` tells it when a project comes to the front and when Home does.

- Home fills the window. The minimum window width is 830 pt, so the 286 pt sidebar takes at most about a third of the window.
- A project at a device size gets a `UIWindow` of exactly that size, in iOS points. The window is centred in the space below the title bar. A grey backdrop window, one window level lower, fills the rest of the scene. `Dimensions.get('window')` in React Native reports the device size.
- The developer menu window and the floating button window move with the project window, so they cover the device area only.
- The Mac window stays resizable. Its minimum size is the device size plus the title bar. When you choose a larger device, the window grows, and it moves only as far as it must to stay on the display. A device size never makes the window smaller.
- A device that does not fit on the display is disabled in the menu. Its title says why. To find the usable area of the display, the controller reads `NSScreen` through the Objective-C runtime, because UIKit has no API for it.
- With the Free size, the project fills the window, and the window can be as narrow as 320 pt.

### Device sizes

Each device has a size, a horizontal size class, and safe area insets. The size goes on the project window. The size class (`traitOverrides`, Mac Catalyst 17 and later) and the insets (`additionalSafeAreaInsets`) go on the root view controller, which holds the project's view controller. The controller removes both when Home is in front and when the size is Free. A project opens at Phone. A different choice lasts until the app quits.

| Device | Size (pt) | Size class | Insets: top, left, bottom, right | Source |
| --- | --- | --- | --- | --- |
| Phone | 402 x 874 | compact | 62, 0, 34, 0 | Measured on the iPhone 17 simulator. |
| Large Phone | 440 x 956 | compact | 62, 0, 34, 0 | Insets of the iPhone 17 simulator. |
| Tablet | 820 x 1180 | regular | 32, 0, 20, 0 | Insets of the iPad Pro 13-inch simulator. |
| Duo Folded | 466 x 678 | compact | 0, 0, 34, 84 | Measured on the iPhone Duo simulator, cover display. |
| Duo Unfolded (estimated) | 669 x 951 | regular | 32, 0, 34, 0 | Only the size is known. See [Known limits and risks](#known-limits-and-risks). |

The iPhone Duo is two entries, one for each posture. **Window** > **Fold / Unfold** switches between them. The project keeps running: React Native gets a `Dimensions` change event and new insets, and JavaScript state stays.

The device sizes do not imitate the device idiom (the Mac reports pad), the hinge and posture APIs, the status bar, the Dynamic Island, or the side rail of the folded Duo. The inset areas show the project's own background.

### Menus

| Menu | Command | Shortcut | Enabled when |
| --- | --- | --- | --- |
| View | Home, Learn, Diagnostics, Settings | <kbd>Cmd ⌘</kbd> + <kbd>1</kbd> to <kbd>4</kbd> | Home is in front |
| Project | Go Home | <kbd>Shift</kbd> + <kbd>Cmd ⌘</kbd> + <kbd>H</kbd> | A project is in front |
| Project | Reload | <kbd>Cmd ⌘</kbd> + <kbd>R</kbd> | A project is in front |
| Project | Show Developer Menu, or Hide Developer Menu while the developer menu is open | <kbd>Cmd ⌘</kbd> + <kbd>D</kbd> | A project is in front |
| Window | Device Size: Phone (402 × 874), Large Phone (440 × 956), Tablet (820 × 1180), Duo Folded (466 × 678), Duo Unfolded (669 × 951, estimated), Free | | A project is in front and the device fits on the display |
| Window | Fold / Unfold | <kbd>Shift</kbd> + <kbd>Cmd ⌘</kbd> + <kbd>F</kbd> | A Duo size is in use |

The Project menu owns <kbd>Cmd ⌘</kbd> + <kbd>D</kbd> on the Mac, so `EXKernelDevKeyCommands` does not register its own key command for it there.

### Hooks in shared code

Small changes in shared files compile for Mac Catalyst only, behind `targetEnvironment(macCatalyst)` or `TARGET_OS_MACCATALYST`:

- **Client/ExpoGoSceneDelegate.swift** attaches `MacWindowController` to the window.
- **Client/EXRootViewController.m** tells `MacWindowController` which view is in front, and sets the window title to the project name. Two new browser controller events, `appDidLoadManifest:` and `appDidShowError:`, update the title. They fire on every platform.
- **Exponent/Kernel/DevSupport/EXKernelDevKeyCommands.m** does not register <kbd>Cmd ⌘</kbd> + <kbd>D</kbd>.
- **Exponent/Kernel/Views/Loading/EXAppLoadingProgressWindowController.m** places the loading bar at the bottom of the device area. It reads the bottom inset from the root view controller, where the device size puts it.
- **Client/SwiftUI** and **Exponent/DevMenu/SwiftUI** views change the wording, show the "+" button, skip the phone onboarding, hide two Settings sections, and receive the section chosen in the View menu.

The project file sets `SUPPORTS_MACCATALYST` on the app and the notification service extension, in the Debug configuration only. **Build-Phases/cp-bundle-resources-conditionally.sh** copies resources to `UNLOCALIZED_RESOURCES_FOLDER_PATH`, because a Mac app keeps its resources in **Contents/Resources**.

The Podfile passes `:mac_catalyst_enabled => true` to `react_native_post_install`. React Native's helper then writes three settings into every target of the project: `DEAD_CODE_STRIPPING`, `PRESERVE_DEAD_CODE_INITS_AND_TERMS`, and a `LIBRARY_SEARCH_PATHS` that adds the iOSSupport Swift libraries. The project file holds these settings because `pod install` writes them.

## Known limits and risks

- **No real key press was tested.** The menus and their shortcuts are registered, but no shortcut was pressed on a keyboard.
- **The Duo Unfolded values are estimated.** No simulator could show the inner display. The size comes from the device type. The regular size class and the insets are guesses.
- **Presented screens get no device insets.** A React Native `Modal` or a sheet takes its size class and safe area from the window, not from the root view controller. So it gets the Mac window's size class and no insets.
- **A regular-width project moves its tabs into the title bar.** With Tablet or Duo Unfolded, UIKit moves a native tab bar into the Mac title bar, and the title bar grows from 41 pt to 67 pt. No tab bar is left in the device area. The layout follows the title bar height, and a device fits only when it fits with the tall title bar.
- **The developer menu is a Mac sheet.** It is 621 x 681 pt, centred on the Mac window, and wider than Phone.
- **Device sizes rely on undocumented UIKit behaviour.** A `UIWindow` smaller than its scene keeps its frame, and the system resizes a window with its scene only while the window fills the scene. This was seen on macOS 27.2 only. If a later system resets the frame, the project fills the window again and `Dimensions` reports the window size.
- **A Mac window cannot match every device size.** Catalyst draws at 77 %, and a Mac window measures whole Mac points. So the scene can be 1 pt wider than the device, and a thin strip of backdrop shows.
- **The local network permission screen can show at launch.** Until Expo Go has local network access, a launch shows the full-window permission screen before Home.
- **expo-gl and Skia are excluded.** The Mac build has neither module.
- **The patches must land upstream.** The Hermes build and `react-native-screens` fail to build for Mac Catalyst without them.

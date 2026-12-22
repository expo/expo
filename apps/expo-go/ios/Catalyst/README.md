# Expo Go on Mac Catalyst

This directory holds the Mac-only code of Expo Go. With it, Expo Go runs on the Mac through Mac Catalyst and works as a development host: you open a project from a folder or from a development server, and the project runs at the size of a phone, a tablet, or an iPhone Duo.

Mac Catalyst support is experimental, and only the Debug configuration supports it for now. Two fixes outside this repository must land upstream before it can merge. See [Patches outside this repository](#patches-outside-this-repository).

## What Mac Catalyst support covers

- **Window.** The window has a navigator at the left, an inspector at the right, and a toolbar in the title bar. Home or the project shows between them, with the drawer for the development server log below. A project shows as a device: it has the corners of the display, a frame around it, and a control bar below it. See [Window](#window).
- **Home.** The navigator shows the Home, Learn, and Diagnostics sections, the development servers on the network, and the Account section. Home puts its sections in two columns when the space between the panes has room. The "+" menu of the toolbar opens a project from a URL or from a folder. The phone onboarding flow does not show, and texts say "click" instead of "tap". Settings is a tab of the inspector. It has no tool menu gestures section and no tracking section.
- **Projects.** A project opens from a development server or from a URL. The title in the toolbar shows the project name, and a line below it shows the device size, the SDK, and the state of the project.
- **Folders.** **File** > **Open Folder…** opens a folder that holds an Expo app. Expo Go starts the development server of the folder and opens the project. Home shows the state of the development server, and the drawer below the project shows its log. You do not need a terminal, a URL, or an Expo account. Node.js must be installed. See [Folders](#folders).
- **Menus.** The File, View, Project, and Window menus have commands for folders, the sections, the project, and the device size. See [Menus](#menus).
- **Device sizes.** A project runs at the size, the size class, and the safe area of the device you choose. **Zoom to Fit** makes the device as large as the window has room for, **Zoom In** and **Zoom Out** change the scale in steps, and **Device Only** makes the window the device. See [Device sizes](#device-sizes).
- **Developer menu.** The developer menu is the Developer tab of the inspector. Press <kbd>Cmd ⌘</kbd> + <kbd>D</kbd>, or click the wrench icon in the toolbar or in the control bar. The Mac has no floating gear button.

These parts are not available on the Mac:

- `expo-gl` and `@shopify/react-native-skia`. They have no Mac Catalyst build, so the Mac build does not link them.
- `CameraView.launchScanner()` in `expo-camera` and the contact access picker in `expo-contacts`. They reject, because the system views they use are not available on Mac Catalyst.

The two-column Home is not Mac-only. It follows the window width, so the iPad gets it too, together with a sidebar for the four sections. The iPhone keeps one centred column in every orientation. That code stays in **Client/SwiftUI**.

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

A folder that you open in Expo Go needs no sign-in. Expo Go started its development server, so no Expo account connects the two. Other development servers on the Mac still need the sign-in, also when they run on `localhost`.

## Agent control

An agent on the Mac can drive Expo Go through an HTTP endpoint inside the app. The commands act on the views directly, so they do not use the mouse or the keyboard focus. The endpoint is an experiment, and only Debug builds for Mac Catalyst include it.

1. Open the app with `--agent-control`.

   ```sh
   open -n -a "apps/expo-go/ios/build/catalyst/Build/Products/Debug-maccatalyst/Expo Go.app" --args --agent-control
   ```

2. Read the port and the token from **~/Library/Application Support/Expo Go/agent-control.json**. Each launch writes a new token. Only you can read the file (mode 0600, in a folder with mode 0700). Expo Go removes it when it quits. After a crash or `kill -9`, the file stays with the old process ID, and the next launch replaces it.

   ```sh
   file="$HOME/Library/Application Support/Expo Go/agent-control.json"
   PORT=$(plutil -extract port raw "$file")
   TOKEN=$(plutil -extract token raw "$file")
   ```

3. Send each command as `POST /command` to `127.0.0.1` on that port, with the token in the `Authorization` header. Do not put the token in a command argument, because other processes can read the arguments. In the example, curl reads the header from standard input (`-H @-`). `printf` is a shell builtin, so it does not start a process with the token as an argument.

   ```sh
   printf 'Authorization: Bearer %s\n' "$TOKEN" | curl --noproxy "*" -H @- -d '{"command": "tap", "id": "submit-button"}' "http://127.0.0.1:$PORT/command"
   ```

| Command | Fields | What it does |
| --- | --- | --- |
| `status` | | Gives the state of the app, its scenes, and its windows. |
| `snapshot` | | Lists the views that have a `testID`, are accessibility elements, are controls, take text, or scroll. A text view is listed because it takes text, not because it scrolls. |
| `tap` | `id` | Taps the view with that `testID`: a native control through its actions, a React Native view through touch events. A tap on an editable text input gets HTTP 422, because a tap does not change text. Use `fill`, or `focus` and then `type`. |
| `tapPoint` | `x`, `y` | Taps the view at that point, the same way as `tap`. The point is in window points, as in a `snapshot` frame. The result names the view at the point in `target`. |
| `fill` | `id`, `text` | Replaces the text of the text input with that `testID`. `onChangeText` fires. The result gives the new text in `text`, and leaves `text` out for a secure text entry, such as a password. `accepted` tells if the input holds the requested text. |
| `fillPoint` | `x`, `y`, `text` | Replaces the text of the text input at that point, the same way as `fill`. The point is in window points, as in a `snapshot` frame. The result names the view at the point in `target`. |
| `screenshot` | `method` (`draw` or `layer`), `afterScreenUpdates` | Gives a PNG of the window as base64. |
| `openProject` | `path` | Opens the folder at that absolute path, the same way as **Open Folder…**, but without the folder panel. The result gives the path after Expo Go resolves symlinks. Send `status` until `project.state` is `loaded` or `error`. A folder that is loaded already loads again. Until the new load runs, `project.state` is not `loaded`. While `project.state` is `starting` or `loading`, another `openProject` gets HTTP 409 `open_in_progress` for up to 130 seconds after the last `openProject`. After that time, a new `openProject` runs, so an open that is stuck does not block the next one. 130 seconds is longer than the 120 seconds that Expo Go gives Metro to start. A bad path gets HTTP 422: `path_has_control_character`, `path_not_absolute`, `folder_not_found`, `folder_unreadable`, or `not_a_folder`. |
| `scroll` | `x`, `y`, `direction` (`up`, `down`, `left`, or `right`), `amount` | Moves the content of the scroll view at that point by `amount` points. `down` shows the content further down. The scroll view stops at the ends of its content. `onScroll` fires. |
| `longPress` | `x`, `y`, `durationMs` (1 to 10000, default 800) | Holds a React Native touch at that point for `durationMs` milliseconds. `onLongPress` fires. The response comes after the touch ends. Until then, `tap`, `tapPoint`, and `longPress` get HTTP 409 `touch_in_progress`. |
| `focus` | `x`, `y` | Gives the keyboard focus in the window to the text input at that point, and puts the cursor at the end of its text. It does not activate the app or the window. |
| `type` | `text` | Types the text at the cursor of the text input that has the focus. `onChangeText` fires. Send `focus` first. The result gives `accepted` and `text` the same way as `fill`. |
| `back` | | Goes back one screen in the frontmost navigation stack, such as a native stack of React Navigation. When there is no stack to go back in, it sends the accessibility escape. |

The points of `tapPoint`, `fillPoint`, `scroll`, `longPress`, and `focus` are in window points, as in a `snapshot` frame.

`status` gives the open folder in `project`:

| `project.state` | Meaning |
| --- | --- |
| `none` | No folder is open, or its development server is stopped. |
| `starting` | Expo Go checks the folder, installs its dependencies, or starts its development server. |
| `loading` | The development server runs. The project is not running yet, or Expo Go still changes screens to it. |
| `loaded` | The project of the folder runs. |
| `error` | A step failed, or the project did not load. `project.error` tells what failed and what to do next. |

`project.path` is the path of the folder, or `null`. `project.error` is `null` unless the state is `error`.

A project keeps running behind Home. So while Home is in front, `project.state` stays `loaded`. An `openProject` of that folder shows the project again, and does not load it again.

The endpoint listens on `127.0.0.1` only. It refuses a request without the token, a request with an `Origin` header, and a request whose `Host` is not `127.0.0.1` or `localhost` with the port. **AgentControl/AgentControlProtocol.swift** holds these rules, and `Tests/AgentControlProtocolTests.swift` tests them.

Known limits: Expo Go counts a connection toward the limit of 8 when it handles the connection, not when the system accepts it. A response that a client stops reading closes without a 408. Up to 16 KiB of body can arrive before the token check. Two fills of the same input at the same time can mix. A fill of exactly a line break into a multiline input that submits on return can submit it. `tapPoint`, `fillPoint`, `scroll`, `longPress`, `focus`, `type`, and `back` act on the target window only. A `longPress` holds the only touch that agent control sends, so a `tap`, `tapPoint`, or `longPress` during the hold gets HTTP 409. Send it again after the `longPress` response. `back` does not close a screen that a navigation stack presents as a modal. `project.state` comes from the native load steps. A JavaScript error after the bundle loads, such as one on the red error screen, can leave it at `loaded`. The snapshot gives the frame of a view in another window, such as the developer menu button, in the points of that window. `back` popped a react-native-screens native stack in live runs. A pop on the navigation of Expo Go itself is not checked. In live runs, the accessibility escape from a focused input did not reach an `onAccessibilityEscape` handler above that input. A direct pop goes around `beforeRemove` listeners and `gestureEnabled: false`. When Expo Go stops before it makes an app record, for example to ask for a sign-in, `status.project` stays `loading`, and the plugin waits until its timeout of 125 seconds. A `scroll` sends `onScroll` only. It does not send the events for the end of a drag or of momentum, such as `onScrollEndDrag` or `onMomentumScrollEnd`. A holder of the token can open any local folder with `openProject`, and Expo Go then runs the Expo CLI and the code of that project as the same macOS user. Only that user can read the token file, and that user can already run code, so the endpoint gives no new power. A production version should open only folders that the user trusts. When a step of a folder fails, `project.error` in `status` holds the last lines of the development server log. When the app does not load, `project.error` holds the error text of the load as it is. Both can hold secrets that the project prints. Expo Go drops a move to another app while its 0.3 s transition to the previous app runs (`_transitionToViewController:` and `_animateTransitionFromViewController:` in **EXRootViewController.m**). A record can run before that transition ends. So during the transition, `project.state` is `loading`, not `loaded`, and `openProject` gets HTTP 409 `open_in_progress`. An open from the menu in that time is still lost. The HTTP 409 `touch_in_progress` reaches only clients that call the endpoint directly, because agent-device sends one command at a time for each session.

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
| **MacWindowController.swift** | The state of the Mac window and its layout: the panes, Home or a project at a device size, the zoom, and Device Only. |
| **MacWindowLayout.swift** | The geometry of the panes, the preview, the frame of the device, the control bar, the zoom, and the Device Only window, and the text of the line under the title. It has no Mac-only API, so `Tests/MacWindowLayoutTests.swift` runs on the iOS Simulator. |
| **DeviceBackdropWindow.swift** | The window behind the project's window. It is the well around a device, it draws the frame of the device, and it holds the panes. |
| **MacWindowToolbar.swift** | The controls in the title bar, as an `NSToolbar`, and the background of the toolbar with the title and the line under it. |
| **MacFont.swift** | The fonts of the panes, in Mac points. |
| **MacNavigator.swift** | The navigator: the sections of Home, the open folder, the development servers, the recently opened projects, and the account. |
| **MacInspector.swift** | The inspector: the Developer tab, the Settings tab, and the Info tab. |
| **MacInspectorRows.swift** | The parts of an inspector tab: a section with its header, and the rows of a section. |
| **MacInspectorTabs.swift** | The tabs of the inspector, and what a click on the icon of a tab does. It has no Mac-only API, so `Tests/MacInspectorTabsTests.swift` runs on the iOS Simulator. |
| **DeviceControlBar.swift** | The control bar below the device: **Reload**, the developer menu, **Copy Screenshot**, and **Fold** or **Unfold**. |
| **MacHomeSections.swift** | Home between the panes: one section at a time, without a tab bar, and the Account section. |
| **MacWindowController+Sheets.swift** | What the panes show in the preview and open over the window: a section of Home, the account, the URL prompt, and the source code explorer. |
| **EXKernel+ProjectBehindHome.swift** | The project that keeps running behind Home: how Home shows it again, and how it stops. |
| **DevicePreset.swift** | The device sizes with the corners of their displays, and the geometry that places a device and the drawer in the Mac window. It has no Mac-only API, so `Tests/DevicePresetTests.swift` runs on the iOS Simulator. |
| **AppDelegate+MacMenus.swift** | The File, View, Project, and Window menu commands. |
| **LocalProject.swift** | The folder check, the Expo CLI and install commands, the search for Node.js, the split of command output into lines, and what Expo Go reads in the output of Expo CLI. It has no Mac-only API, so `Tests/LocalProjectTests.swift` runs on the iOS Simulator. |
| **DevServerProcess.swift** | Runs a command, such as Expo CLI, in a process group of its own, and stops the group with Expo Go. |
| **LocalProjectController.swift** | Opens a folder: checks it, installs its dependencies, starts Expo CLI, waits for Metro, and opens the project. Keeps the recent folders. |
| **DevServerLogView.swift** | The drawer: the state of the development server, its buttons, and its log. |
| **FolderSection.swift** | The Folder section of Home: the state of the development server, its buttons, and the last lines of its log. |
| **AgentControl/** | The agent control endpoint, in Debug builds only: the HTTP server, the request rules and the endpoint file, the commands, and the React Native touches. See [Agent control](#agent-control). `AgentControlProtocol.swift` has no Mac-only API, so `Tests/AgentControlProtocolTests.swift` can run it. |

The directory is a synchronized folder of the Expo Go target in **Exponent.xcodeproj**. A new Swift file here is part of the app. The project file excludes this README and the patches from the app bundle.

### Window

`MacWindowController` is a singleton. The scene delegate attaches it to the app window. `EXRootViewController` tells it when a project comes to the front and when Home does, and the name of the project. `LocalProjectController` tells it when a folder is open. The panes, the toolbar, and the menus read its state and change it.

The scene has two windows:

- **The project's window** shows Home or the project. It is the key window.
- **The backdrop window** is one window level lower and fills the scene. It is the well around a device, it draws the frame of the device, and it holds the five panes as SwiftUI views: the background of the toolbar, the navigator, the inspector, the drawer, and the control bar. So no pane covers the project's window.

The backdrop window never becomes the key window. React Native puts its alerts and its error screens in the key window, so that window must stay the project's window. A pane gets clicks, but no key presses. Thus no pane has a text field: the URL prompt and the source code explorer open as sheets of the project's window, the account shows in the preview, the navigator has no search field, and the drawer has **Copy Log**.

#### Regions

| Region | Size | Holds |
| --- | --- | --- |
| Navigator | 312 pt wide, full height | From the top: the sections of Home, **Folder** with the open folder, **Development Servers**, **Recently Opened**, and **Account** at the bottom. Its head is under the title bar, which shows the traffic lights there, and the navigator toggle and the "+" menu at the trailing edge of the head. |
| Toolbar | The height of the title bar, between the side panes | The title. With a project in front: the line under the title, and four groups of icons: **Reload**, the **Device Size** menu, the zoom controls, and **Device Only**. |
| Preview | The rest. At least 320 x 320 pt | Home, or the project. A project shows as a device, centred in the well, with the control bar below it. |
| Inspector | 390 pt wide, full height | The **Developer** tab, the **Settings** tab, or the **Info** tab. Its head is under the title bar and names the tab. The title bar shows an icon for each tab there. Home has no project, so it has no **Developer** tab. |
| Drawer | As wide as the preview, at its bottom | The bar of 44 pt with the state of the development server, and the log below the bar when the drawer is expanded. |

- The navigator toggle and the "+" menu move beside the traffic lights when the navigator is closed. The icons of the inspector tabs stay in the top right corner when the inspector is closed.
- A click on **Home**, **Learn**, **Diagnostics**, or **Account** with a project in front does the same as **Project** > **Go Home**, and shows that section. The project keeps running behind Home. See [Project and Home](#project-and-home).
- A click on the folder row opens the project of the folder, the way **Open Folder…** does for the folder that is open already.
- The minimum window width is the width of the open side panes plus 320 pt. The window is also at least as wide as its toolbar: the open side panes, and with a project in front the controls of the project, with a space at each side. A closed pane counts with the width of the controls that the title bar shows at its edge. The window measures the controls each time AppKit shows all of them, and when the icon of the **Device Size** menu changes, because the icons have different widths. Until the first project shows its controls, and when a control is in the overflow menu at that width, it counts 400 pt for them and measures again. On macOS 27.2 the controls of a project with the Phone size take 279 Mac points with the space at each side, and with both panes open the window is at least 821 Mac points wide. When you open a pane, the window grows as far as it must. Home is at least 375 Mac points wide, the width that its sections are laid out for, although its toolbar needs only about 290. Outside Device Only, the window is never less high than the minimum that the system gives the scene at launch. UIKit gives the AppKit window a minimum size only when it makes the window, so the controller gives the AppKit window each new minimum of the scene in Mac points. Without it, a drag stops at the minimum that the window had at launch.
- The window keeps these between launches, in user defaults: whether the navigator and the inspector are open, the tab of the inspector, the height of the expanded drawer, and the zoom. The device size, Device Only, and the expanded state of the drawer start again with each launch.

#### Text of the panes

Mac Catalyst draws the iPad idiom at 77 % of its size, so a font of 13 pt shows at 10 Mac points. The panes, the title in the toolbar, and the control bar set their fonts in Mac points with `Font.mac`: 13 for a row, and 11 for a second line and a section header. These are the sizes of other Mac apps. The panes keep the scale of the window. A pane at 100 % would need a transform of its own, and the drawer measures its drag against the window.

Every other size in this document is in iOS points, as in the code. Home and the project keep the fonts of iOS.

#### Navigator

A row has an icon in a rounded square, a title, a second line, and a detail at its trailing edge. A section header names each group. The selected row has the accent color.

| Row | Second line | Detail |
| --- | --- | --- |
| **Home**, **Learn**, **Diagnostics** | | |
| The open folder, under **Folder** | The path of the folder | The SDK of its project while the project is in front. A spinner while Expo Go checks the folder, installs the dependencies, or starts the server, and a green dot while the server runs. |
| A development server, under **Development Servers** | The host and the port | A green dot while the server runs, a grey dot when it does not. |
| A project, under **Recently Opened** | The path of its folder, or the host and the port | |
| **Account** | The name of the account, or `Not signed in` | |

- The development servers are the servers that Home found on the network. A click opens the project the way a click in Home does. The server of the open folder shows in the folder row only.
- Home looks for development servers only while it is in front. With a project in front, the rows show the servers that Home found last.
- The navigator has no search field, because a pane gets no key presses.

#### Title bar

The title bar holds an `NSToolbar` in the unified style, with the system title hidden. The title bar takes every click in its area, so each control in it is a toolbar item, and AppKit places the items. UIKit content shows through the title bar. So the panes reach up into it, and the background of the toolbar draws the title at the start of the space between the panes.

- **Title.** With a project in front, the title has two lines: the project name, and a smaller line with the device size, the SDK, and the state of the project, such as `Phone · SDK 59 · Running`. The state is `Loading`, `Running`, or `Error`. The line leaves out a part that is not known yet. Home has one line with the name of the section.
- **Controls of a project.** Each control is an icon, and its tooltip gives the text: `Device Size: Phone`, or `Zoom: Fit · 93%`. The icon of the **Device Size** menu follows the size in use. macOS 26 and later draw toolbar buttons that follow each other in one capsule, so a fixed space parts the four groups. AppKit centres the controls between the items at their two sides. An empty item fills the head of each open pane beside the controls that the title bar shows there, so the controls of a project are centred between the panes and never cover the head of a pane. In the navigator, the empty item comes before the navigator toggle and the "+" menu, on Home too, so that they end at the trailing edge of the navigator. AppKit puts navigational items first, so that empty item is a navigational item too.
- **Inspector tabs.** The icons of the tabs are one item at the trailing edge: **Developer** (a wrench), **Settings** (sliders), and **Info**. Home has **Settings** and **Info**. A click on an icon opens the inspector at that tab. A click on the icon of the tab that shows closes the inspector. The icon of the tab that shows is selected.

AppKit does not tell where it places the items. The accessibility element of each item has its frame, so the window reads the width of the controls of a project from those elements. The title uses that width, and estimates of the widths of the other items, to stay clear of them, and it hides when the toolbar has no room for it. The empty items use the widths that the leading controls and the inspector tabs have on macOS 27.2, in Mac points: the title bar does not scale the view of an item.

The set of items follows the state: Home, a project, or Device Only. Each set has its own `NSToolbar`, and the controller installs the new toolbar after the current event. When a pane opens or closes, the toolbar stays, and the controller adds or removes the empty item of that pane after the current event.

#### Inspector

A tab is a list of sections. A section has a small header and rows without a card: a label with its value, a button, or a switch.

| Tab | Shows | Opens with |
| --- | --- | --- |
| **Developer** | **Tools**: **Source Code Explorer…**, the performance monitor, the element inspector, **Open DevTools**, and **Fast Refresh**. **Host**: the URL of the development server, and **Copy URL**. | Its icon, <kbd>Cmd ⌘</kbd> + <kbd>D</kbd>, and the wrench button of the control bar. Only with a project in front. |
| **Settings** | **Appearance**: the theme, as a small segmented control. | Its icon, and <kbd>Cmd ⌘</kbd> + <kbd>4</kbd>. |
| **Info** | The project in front: its icon, its name, and its versions, with **Copy System Info**. **Expo Go**: the client version, the supported SDK, and **Copy Build Info**. | Its icon. |

**View** > **Show Inspector** opens the inspector at the tab that it showed last. When that tab is **Developer** and Home is in front, the inspector shows **Settings**, and the project gets **Developer** back.

#### Project and Home

- Home fills the preview. The toolbar shows the name of the section, so the navigation bar of the section is hidden. A screen that a section opens keeps its own navigation bar with the back button.
- The content of a section is centred in the preview, with a margin of 40 pt at each side. The sections hide the scroll edge effect at their top. The preview is below the title bar, but the system draws that effect as if the title bar covered the top of the preview.
- A project at a device size gets a `UIWindow` of exactly that size, in iOS points. `Dimensions.get('window')` in React Native reports the device size. Expo Go gives React Native its own source for `Dimensions` on the Mac: `projectSize` of `MacWindowController`, which is the size of the project's window while the project is in front. See [Hooks in shared code](#hooks-in-shared-code).
- With the Free size, the project fills the preview inside its frame and a margin of 26 pt. It is at least 160 x 160 pt.
- The project's window clips its content to the corners of the display, so that nothing of a project shows outside its device.
- **Account** in the navigator and **View** > **Account** show the account in the preview: the accounts that are signed in, or the sign-in. **Delete Account** shows below them while an account is signed in. The sign-in has text fields, and only the project's window gets key presses, so the account is a section and not a tab of the inspector. The account starts again each time it shows.

A project that runs keeps running behind Home, with its JavaScript state:

- When Home comes to the front, the kernel keeps the app record of the project. The view of the project leaves the window before the window takes the size of the preview, and `projectSize` stays the size of the device. So the project gets no `Dimensions` change.
- When the URL of that project opens again, Home shows the project as it is. The project does not load again. The folder row, **Recently Opened**, **Open in Expo Go**, and **Enter URL…** all open a URL.
- The project stops when another project opens, when **Close Folder** closes its folder, and when a new development server starts for its folder, for example after **Restart** from Home. Without its server, the project could show again but could not load again.
- **Reload** loads the project again, as before.
- A project that is still loading, or that shows an error, stops when Home comes to the front, as on iOS.

#### Device frame and control bar

A project shows as a device. The project's window keeps the size of the device, and the frame is in the backdrop window. So the frame and the corners do not change the size, the safe area, or the `Dimensions` of the project, and a click goes to the project as before.

- **Corners.** The project's window has the corner radius of the display of its device. See [Device sizes](#device-sizes). The folded Duo has small corners at its hinge and large corners at the other side, so its window uses a mask in place of a corner radius. The loading bar is a window of its own above the bottom edge of the project, so it gets a mask with the same corners.
- **Frame.** The backdrop window draws a black frame of 16 pt around the device, with a grey rim. The frame scales with the device. Every device has the same frame, without buttons, a camera, or a status bar.
- **Control bar.** A capsule of 44 pt floats 14 pt below the frame: **Reload**, the developer menu, and **Copy Screenshot**. A Duo has a round **Fold** or **Unfold** button beside the capsule. The preview keeps 58 pt below the device for the bar, so the bar never covers the device. The bar shows only with a project in front.
- **Copy Screenshot** copies a picture of the project to the clipboard, at the size of the device, with square corners and without the frame. The button shows a check mark for 1.5 seconds. **Project** > **Copy Screenshot** does the same. The picture goes to the clipboard and not to a file, so Expo Go asks for no access to a folder and leaves no files behind.

#### Zoom

- **Zoom to Fit** is the default. The device with its frame keeps 26 pt (20 Mac points) free on each side of the preview and never shows larger than its size. The scale is a `transform` on the project's window, so the window keeps the device size as its `bounds`, and the project does not see the zoom. Zoom to Fit never changes the size of the Mac window, and it shows every device size.
- **Actual Size** shows the device at its size. The Mac window grows to hold the device with its frame, the control bar, the open side panes, and the drawer, and it moves only as far as it must to stay on the display. Its minimum size holds them too. A device that does not fit on the display that way is disabled in the menus, and its title says why. When the device in use stops fitting, for example after you open the inspector, it shows at Zoom to Fit until it fits again. To find the usable area of the display, the controller reads `NSScreen` through the Objective-C runtime, because UIKit has no API for it.
- **Zoom In** and **Zoom Out** go through the steps 10 %, 25 %, 33 %, 50 %, 67 %, 75 %, 90 %, and 100 %. Each goes to the next step from the scale that the device shows at, also from Zoom to Fit. The window then holds the device at that step, as it does for Actual Size: it grows when it must, and it never gets smaller. **Zoom In** stops at the largest step that the display has room for. **Zoom Out** stops at 10 %, which is the least scale of Zoom to Fit.
- The **Zoom** menu of the toolbar has **Zoom to Fit**, **Actual Size**, and the steps below 100 %. A step that the display has no room for is disabled. The tooltip of the menu shows the scale against the size of the device: `Zoom: Fit · 90%` or `Zoom: 100%`. The Free size has no zoom.
- When the size of the device changes while the window has a scale, the controller sets the transform to identity, sets the frame, and sets the transform again. `frame` is not defined under a transform.

#### Device Only

**Device Only** hides the navigator, the inspector, and the drawer. The Mac window becomes the device at its size, with its frame, below a short title bar, and it cannot be resized. The title bar uses the compact toolbar style and shows the project name, **Reload**, the **Device Size** menu, and **Show Full Window**.

- The three controls are icons, so that they fit beside the traffic lights in the width of a phone with its frame, which is 350 Mac points. The tooltip of the **Device Size** menu names the size.
- The toolbar background draws the project name between the traffic lights and the controls, on one line and in a smaller font, and cuts it short when the room is short. A title of the title bar itself takes its room first, and AppKit then moves the controls into the overflow menu.
- The control bar shows below the device when the display has room for the device and the bar. Without that room, the window has no control bar.
- The **View** menu shows **Show Navigator** and **Show Inspector**, both disabled, and keeps the check at the zoom that was chosen for the full window.
- **View** > **Device Only** and **Show Full Window** end it. The window returns to the frame that it had, and the panes come back as they were.
- Device Only needs a display with room for the device, its frame, and the title bar, and it does not have the Free size.
- Opening the inspector, for example with <kbd>Cmd ⌘</kbd> + <kbd>D</kbd> or the wrench button of the control bar, ends Device Only. So does Home when it comes to the front.

#### Drawer

- With a project in front, the bar of the drawer always shows while a folder is open. Home shows the drawer only while it is expanded.
- Collapsed, the drawer is a bar of 44 pt. Expanded, it is 300 pt high at first, and at least 160 pt. A drag of its top edge changes the height.
- With Zoom to Fit, the Free size, and Home, the drawer grows as far as the preview keeps 320 pt. The device gets smaller, and the window keeps its size.
- With Actual Size or a zoom step, the preview keeps the height of the device, its frame, and the control bar. Expanding the drawer grows the window to hold them and the drawer, as far as the display has room. A drag up grows the window at its bottom edge, as far as the display has room below the window. The window does not move during a drag, because the drag is measured against the window. To get more room, move the window up, then drag again.

### Folders

**File** > **Open Folder…** and **Open Folder…** in the "+" menu open the same steps:

1. Expo Go stops the development server of the folder that is open, if there is one.
2. It checks the folder. The folder must have a **package.json** file that lists `expo` in `dependencies` or `devDependencies`. The `expo` package must be installed, in **node_modules** of the folder or of a parent folder, for the SDK of this Expo Go. When the **package.json** file of the installed `expo` package has no valid `version`, the installation can be damaged. Expo Go then shows an error that names the file, and asks you to delete the **node_modules** folder that holds it and to click **Install Dependencies**.
3. When the dependencies are not installed, the Folder section of Home and the drawer show **Install Dependencies**. The button runs the install command of the package manager that the nearest lockfile names: `bun install`, `pnpm install`, `yarn install`, or `npm install`. Without a lockfile, it runs `npm install`.
4. It starts `expo start --go --localhost --port <port>` in the folder. It uses **node_modules/.bin/expo** of the folder or of a parent folder, or `npx expo` when there is none. The port is the port of the last development server that Expo Go started, when that port is free. Otherwise it is the first free port from 8081. Before Expo Go chooses the port, it waits until no process of a server that it stopped is left, for at most 4 seconds. So **Restart**, and a folder that you open again, keep the port, also when `npx expo` runs Metro in a child process. A port is free when no process listens on it at `127.0.0.1`, `0.0.0.0`, `::1`, or `::`. Only a bind that fails with `EADDRINUSE` or `EACCES` shows a listener. Any other failure does not count, for example for `::1` on a Mac without IPv6, because Expo CLI checks the port again when it starts. Connections that a stopped server left in `TIME_WAIT` do not count, because Node.js listens with `SO_REUSEADDR`. Expo CLI also checks the LAN address, and stops with `Port <port> is unavailable` when a process listens there. When another process takes the port before Metro does, Expo Go tries once more with the next free port.
5. It asks `http://127.0.0.1:<port>/status` for the status of Metro every 0.5 seconds. Metro must answer `packager-status:running`, and its `X-React-Native-Project-Root` header must name the folder. Expo CLI must still run: an answer that arrives after it exited does not count. After 120 seconds, Expo Go stops and shows an error.
6. After **Open Folder…** or **Open Recent**, it opens `exp://127.0.0.1:<port>` the way **Enter URL…** opens a URL. After **Restart**, it opens the project only when the project of the folder is in front, so that the project connects to the new server. **Restart** from Home keeps Home in front.

When you open the folder that is open already, Expo Go compares the two paths after it resolves symlinks. It does not start a second development server. While the server runs, Expo Go opens its project again. While Expo Go checks the folder, installs the dependencies, or starts the server, it only shows the state. When the server is stopped, or a step failed, the steps above run.

**Go Home** does not stop the development server. **Close Folder**, a second folder, and quitting Expo Go stop it. When Metro stops by itself, the error message shows the last lines of the log.

#### How Expo Go finds Node.js

An app that starts from the Finder or the Dock gets a short `PATH` that does not have Node.js. So Expo Go runs `$SHELL -ilc` once and reads the `PATH` that the login shell prints between two markers. Text that the shell startup files print does not change the result. When the shell does not finish in 5 seconds, Expo Go stops it with `SIGKILL`, because an interactive shell can ignore `SIGTERM`. After that `PATH`, Expo Go adds the folders of Homebrew, Volta, mise, asdf, and fnm, the newest Node.js of nvm, and the system folders. Expo CLI and the install command run with this `PATH`, with `FORCE_COLOR=0`, and without `CI`, because `CI` stops Metro from watching files. They also run without the `DYLD_` and `__XPC_` variables, which Xcode sets to load its debugging libraries into Expo Go.

#### Process lifetime

Foundation's `Process` is not available on Mac Catalyst, so `DevServerProcess` starts commands with `posix_spawn`. A command runs in a new process group, so a stop reaches Metro's workers too. A stop sends `SIGTERM` to the group, and `SIGKILL` after 3 seconds to what still runs. The stop is complete when no process of the group is left, so that the server no longer holds its port. Expo Go checks the group every 0.05 seconds. It waits at most 1 second after the `SIGKILL`.

A command ends when its process exits. Expo Go reads its output until the output pipes close, for at most 0.5 seconds after the exit. It does not wait longer, because a process outside the group can keep the pipes open forever. A daemon that a shell startup file starts with `setsid` is an example. After the exit, Expo Go sends `SIGTERM` to what the command left in the group, and `SIGKILL` 3 seconds later. Expo Go reaps the exited process when no process of the group is left, or at most 1 second after that `SIGKILL`. Until then, no other process can get its process ID, which is also the ID of the group. When another part of Expo Go reaps the process first, Expo Go sends no more signals to the group, and the watchdog ends it.

A command does not outlive Expo Go. A watchdog shell in the group reads a pipe whose write end only Expo Go holds. When Expo Go quits, crashes, or is force quit, the system closes that end. The watchdog then sends `SIGTERM` to the group, and `SIGKILL` 3 seconds later. The watchdog ignores `SIGTERM`, so it lives to send the `SIGKILL`. When the command exits while Expo Go runs, Expo Go writes a line to the pipe, and the watchdog exits. Expo Go then ends the group itself, because the group cannot end while the watchdog waits in it. See [Known limits and risks](#known-limits-and-risks).

#### Folder section and drawer

Home shows the **Folder** section at the top while a folder is open. The section shows the name and the path of the folder, the state of the development server, the last 6 lines of the log that have text, and the buttons. While Expo Go checks the folder, installs the dependencies, or starts the server, the state has a spinner. While the server runs, the state is `Running at exp://127.0.0.1:<port>`. When a step fails, a message says what failed and what to do next. The buttons are **Open in Expo Go** while the server runs and its project is not in front, **Stop** while a step or the server runs, **Restart**, **Install Dependencies** when the dependencies are missing, the version of `expo` cannot be read, or the install failed, and **Show Logs**. When Home has no room for the buttons on one line, **Show Logs** moves to a line of its own, so that no label wraps. **Restart** from Home keeps Home in front. **Show Logs** expands the drawer, which shows the whole log below Home.

The bar of the drawer shows the folder name, the state of the development server on one line, the same buttons, and a chevron button that expands and collapses the drawer. When a step fails, the bar shows the message in red, and the expanded drawer shows it in full above the log. The expanded drawer shows the whole log below the bar, and **Copy Log**. **Copy Log** copies the whole log as plain text. The drawer never becomes the key window, so **Edit** > **Copy** cannot copy text that you select in it. When you open a folder, the collapsed drawer shows below the project that is in front: the project of the folder after it opens, or a project that was in front before. **Window** > **Show Dev Server Logs**, **Show Logs** of Home, and the chevron button expand the drawer, and **Hide Dev Server Logs** collapses it. The choice lasts while the folder stays open. **Close Folder** removes the drawer, and the next folder starts with the drawer collapsed. For the layout, see [Window](#window).

The log keeps the last 5000 lines. A line without a newline ends after 64 KiB, so that output without newlines does not fill the memory. Expo Go removes ANSI escape sequences, such as colors, from each line. The log follows new lines while it shows its end. When you scroll up, it stays where you scrolled.

**Open Recent** keeps up to 10 folders as bookmarks in user defaults. A bookmark follows a folder that moves. A folder that no longer exists, or that is in the Trash, leaves the list.

**Recently Opened** in Home opens a folder too. When Expo Go adds the project of a folder to that list, it saves the path of the folder with the entry. A click on the entry opens the folder the way **Open Recent** does, so Expo Go starts the development server again when it is stopped.

### Device sizes

Each device has a size, a horizontal size class, and safe area insets. The size goes on the project window. The size class (`traitOverrides`, Mac Catalyst 17 and later) and the insets (`additionalSafeAreaInsets`) go on the root view controller, which holds the project's view controller. The controller removes both when Home is in front and when the size is Free. A project opens at Phone. A different choice lasts until the app quits.

The device has exactly the insets of its preset. When the system gives the project's window a safe area of its own, the controller takes that part off the insets that it adds. `EXRootViewController` tells the controller when the safe area changes.

| Device | Size (pt) | Size class | Insets: top, left, bottom, right | Display corners (pt) | Source |
| --- | --- | --- | --- | --- | --- |
| Phone | 402 x 874 | compact | 62, 0, 34, 0 | 62 | Measured on the iPhone 17 simulator. |
| Large Phone | 440 x 956 | compact | 62, 0, 34, 0 | 62 | Insets of the iPhone 17 simulator. |
| Tablet | 820 x 1180 | regular | 32, 0, 20, 0 | 18 | Insets of the iPad Pro 13-inch simulator. |
| Duo Folded | 466 x 678 | compact | 0, 0, 34, 84 | 8 at the left, 59 at the right | Measured on the iPhone Duo simulator, cover display. |
| Duo Unfolded (estimated) | 669 x 951 | regular | 32, 0, 34, 0 | 54 | Only the size is known. See [Known limits and risks](#known-limits-and-risks). |

The corners come from the files of the simulator device types: the device frame of the iPhone 17 Pro and the iPhone 17 Pro Max, and the display masks of the iPad Air 11-inch and the iPhone Duo. The Free size has corners of 18 pt.

The iPhone Duo is two entries, one for each posture. **Window** > **Fold / Unfold**, the same command in the **Device Size** menu of the toolbar, and the button beside the control bar switch between them. The project keeps running: React Native gets a `Dimensions` change event and new insets, and JavaScript state stays.

The device sizes do not imitate the device idiom (the Mac reports pad), the hinge and posture APIs, the status bar, the Dynamic Island, or the side rail of the folded Duo. The inset areas show the project's own background.

### Menus

| Menu | Command | Shortcut | Enabled when |
| --- | --- | --- | --- |
| File | Open Folder… | <kbd>Cmd ⌘</kbd> + <kbd>O</kbd> | Always |
| File | Open Recent: the recent folders, and Clear Menu | | Always. Clear Menu: the list has a folder |
| File | Close Folder | | A folder is open |
| View | Home, Learn, Diagnostics | <kbd>Cmd ⌘</kbd> + <kbd>1</kbd> to <kbd>3</kbd> | Always. With a project in front, the command also goes Home |
| View | Settings: opens the inspector at the Settings tab | <kbd>Cmd ⌘</kbd> + <kbd>4</kbd> | Always |
| View | Account: shows the Account section | <kbd>Cmd ⌘</kbd> + <kbd>5</kbd> | Always. With a project in front, the command also goes Home |
| View | Show Navigator, or Hide Navigator | <kbd>Control ⌃</kbd> + <kbd>Cmd ⌘</kbd> + <kbd>S</kbd> | Not in Device Only |
| View | Show Inspector, or Hide Inspector | <kbd>Option ⌥</kbd> + <kbd>Cmd ⌘</kbd> + <kbd>I</kbd> | Not in Device Only |
| View | Zoom to Fit | <kbd>Cmd ⌘</kbd> + <kbd>9</kbd> | A project with a device size is in front, not in Device Only |
| View | Actual Size | <kbd>Cmd ⌘</kbd> + <kbd>0</kbd> | As Zoom to Fit, and the device fits on the display |
| View | Zoom In | <kbd>Cmd ⌘</kbd> + <kbd>+</kbd> | As Zoom to Fit, and the display has room for the next step |
| View | Zoom Out | <kbd>Cmd ⌘</kbd> + <kbd>-</kbd> | As Zoom to Fit, and the device shows larger than 10 % |
| View | Device Only | <kbd>Shift</kbd> + <kbd>Cmd ⌘</kbd> + <kbd>D</kbd> | A project with a device size is in front, and the device fits on the display |
| Project | Go Home | <kbd>Shift</kbd> + <kbd>Cmd ⌘</kbd> + <kbd>H</kbd> | A project is in front |
| Project | Reload | <kbd>Cmd ⌘</kbd> + <kbd>R</kbd> | A project is in front |
| Project | Show Developer Menu, or Hide Developer Menu while the inspector shows the Developer tab | <kbd>Cmd ⌘</kbd> + <kbd>D</kbd> | A project is in front |
| Project | Copy Screenshot | <kbd>Control ⌃</kbd> + <kbd>Cmd ⌘</kbd> + <kbd>C</kbd> | A project is in front |
| Window | Device Size: Phone (402 × 874), Large Phone (440 × 956), Tablet (820 × 1180), Duo Folded (466 × 678), Duo Unfolded (669 × 951, estimated), Free | | A project is in front. With Actual Size and in Device Only, the device must fit on the display. Device Only has no Free size |
| Window | Fold / Unfold | <kbd>Shift</kbd> + <kbd>Cmd ⌘</kbd> + <kbd>F</kbd> | A Duo size is in use |
| Window | Show Dev Server Logs, or Hide Dev Server Logs while the drawer is expanded | <kbd>Option ⌥</kbd> + <kbd>Cmd ⌘</kbd> + <kbd>L</kbd> | A folder is open |

The "+" menu of the toolbar has **Enter URL…** and **Open Folder…**. The **Device Size** menu of the toolbar has the same choices as **Window** > **Device Size**, and **Fold / Unfold** for a Duo. The **Zoom** menu of the toolbar also has the zoom steps. **Show Inspector** opens the inspector at the tab that it showed last, and the icons of the toolbar open it at a tab.

The View menu does not have the system commands **Show Sidebar** and **Hide Toolbar**. The window has its own navigator, and its toolbar holds controls that have no other place.

The Project menu owns <kbd>Cmd ⌘</kbd> + <kbd>D</kbd> on the Mac, so `EXKernelDevKeyCommands` does not register its own key command for it there.

### Hooks in shared code

Small changes in shared files compile for Mac Catalyst only, behind `targetEnvironment(macCatalyst)` or `TARGET_OS_MACCATALYST`:

- **Client/ExpoGoSceneDelegate.swift** attaches `MacWindowController` to the window.
- **Client/EXRootViewController.m** tells `MacWindowController` which view is in front, the name of the project, when the project has its manifest, runs, or fails, and when the safe area of its view changes. It sets the window title to the project name. Two new browser controller events, `appDidLoadManifest:` and `appDidShowError:`, update the title. They fire on every platform. When Home comes to the front, it removes the view of the project before the window changes its size. It gives a view the size of the root view when it adds the view, and the loading overlay follows the size of the window. On iOS, the window fills the display, so a view that has the size of the display until its first layout shows nothing wrong.
- **Exponent/Kernel/Core/EXKernel.m** keeps the app record of a project that runs when Home comes to the front. On iOS, it removes the record.
- **Client/SwiftUI/ExpoGoHomeBridge.swift** shows the project behind Home again when its URL opens, in place of a new load.
- **Exponent/Versioned/Core/EXVersionManagerObjC.mm** builds `RCTDeviceInfo` with a dimensions provider that returns `projectSize` of `MacWindowController`. Without it, React Native measures the key window, which is another window while an alert shows. `MacWindowController` posts a notification when that size changes, and the module then calls `interfaceFrameDidChange`, which sends `didUpdateDimensions`. That method is private in React Native. See [Known limits and risks](#known-limits-and-risks).
- **Exponent/DevMenu/DevMenuManager.swift** opens the inspector at the Developer tab in place of the developer menu window, and never shows the floating button. Closing the menu does nothing, because the inspector covers nothing. Only <kbd>Cmd ⌘</kbd> + <kbd>D</kbd>, the wrench button of the control bar, the icon of the tab in the toolbar, and **Hide Inspector** close the inspector. The developer menu onboarding does not show. **Go Home** keeps the source session of a project that keeps running.
- **Client/AppDelegate.swift** starts agent control when Expo Go starts with `--agent-control`. **Exponent-Bridging-Header.h** imports **EXAgentControlReactTouch.h**, which is empty outside Debug builds for Mac Catalyst.
- **Client/EXRootViewController.h** declares `isAnimatingAppTransition` as a readonly property, so that agent control can see the transition between apps. The class already had the property. This line compiles on all platforms, not only for Mac Catalyst.
- **Exponent/Kernel/DevSupport/EXKernelDevKeyCommands.m** does not register <kbd>Cmd ⌘</kbd> + <kbd>D</kbd>.
- **Exponent/Kernel/Views/Loading/EXAppLoadingProgressWindowController.m** places the loading bar at the bottom of the device area, at the scale of the project's window. It reads the bottom inset from the root view controller, where the device size puts it. `MacWindowController` clips the bar to the corners of the display.
- **Client/SwiftUI** views change the wording, show the Folder section in Home, and skip the phone onboarding. `HomeRootView` shows `MacHomeSections` in place of the tab view, and `HomeViewController` gives its view model to `MacWindowController`. `TabContentLayout` in **DesignSystem.swift** centres the content of a section and gives it the margin of the Mac window.
- **Client/SwiftUI/SettingsTabView.swift** has `BuildInfo` and `DeleteAccountSection` as types of their own, so that the inspector and the Account section can show them. They are not Mac-only: iOS shows the same rows in Settings as before. The Mac does not show `SettingsTabView`.
- **Client/SwiftUI/Account/DeviceAccountView.swift** hides its navigation bar while it is the Account section of the Mac window, which shows the title and has nothing to close. The bar shows for the sign-in for one more account, where its button goes back to the accounts, and for the sign-in after an account mismatch, which is a sheet. While the bar is hidden, the view also hides the scroll edge effect at its top, as the other sections do.
- **Exponent/DevMenu/SwiftUI/DevMenuViewModel.swift** shows the host URL of a project from a development server, for the **Host** section of the Developer tab. iOS keeps the host URL hidden.
- **Exponent/DevMenu/SwiftUI/DevMenuOnboardingView.swift** has a text for the Mac. The Mac does not show the other views of the developer menu: the Developer tab of the inspector has its own rows.
- **Exponent/Kernel/AppLoader/EXAppLoaderExpoUpdates.m** skips the sign-in check for a manifest from a development server that Expo Go started for a folder and that still runs. The manifest URL must have the scheme `exp` or `http`, the host `127.0.0.1`, which is the only host that Expo Go opens for a folder, and the port of that server. The exception ends as soon as the process of the server exits. See [Known limits and risks](#known-limits-and-risks).

The project file sets `SUPPORTS_MACCATALYST` on the app and the notification service extension, in the Debug configuration only. **Build-Phases/cp-bundle-resources-conditionally.sh** copies resources to `UNLOCALIZED_RESOURCES_FOLDER_PATH`, because a Mac app keeps its resources in **Contents/Resources**.

The Podfile passes `:mac_catalyst_enabled => true` to `react_native_post_install`. React Native's helper then writes three settings into every target of the project: `DEAD_CODE_STRIPPING`, `PRESERVE_DEAD_CODE_INITS_AND_TERMS`, and a `LIBRARY_SEARCH_PATHS` that adds the iOSSupport Swift libraries. The project file holds these settings because `pod install` writes them.

## Known limits and risks

- **No real key press was tested.** The menus and their shortcuts are registered, but no shortcut was pressed on a keyboard.
- **The Duo Unfolded values are estimated.** No simulator could show the inner display. The size comes from the device type. The regular size class and the insets are guesses.
- **Presented screens get no device insets.** A React Native `Modal` or a sheet takes its size class and safe area from the window, not from the root view controller. So it gets the Mac window's size class and no insets.
- **A regular-width project moves its tabs into the title bar.** With Tablet or Duo Unfolded, UIKit moves a native tab bar into the Mac title bar. No tab bar is left in the device area. The title bar now holds the toolbar of the Mac window too. How the two share the title bar was not checked.
- **The panes take no key presses.** The backdrop window that holds them never becomes the key window. A control in a pane works with a click only, and **Edit** > **Copy** cannot copy text that you select in a pane.
- **The title is placed with estimates.** AppKit does not tell where it places the toolbar items. The widths of the icon groups are estimates. A system that draws wider items can let an item cover the end of the title.
- **`Dimensions` uses a private React Native method.** `interfaceFrameDidChange` of `RCTDeviceInfo` is not in a public header. If React Native renames it, Expo Go does not call it, and a change of the device size no longer sends `didUpdateDimensions`. React Native has no public way to say that the dimensions of a provider changed.
- **Device Only shows its buttons all the time.** The design shows them only while the pointer is in the title bar, and it has a state dot beside the project name. The title bar is a compact toolbar, which is higher than a plain title bar. The widths of the three controls are estimates too, so a system that draws wider items can move a control into the overflow menu.
- **A project behind Home is in the background for JavaScript.** `AppState` reports `background` while Home is in front, and `active` when the project comes back. A screen that the project presented, such as a React Native `Modal`, closes when Home comes to the front, and it does not open again when the project comes back.
- **The source code explorer opens in a window of its own.** UIKit shows a view controller that Expo Go presents as a panel over the Mac window. A sheet of Home, such as the sign-in after an account mismatch, opens the same way. Only the alerts and the panels of the system, such as the URL prompt and the folder panel, attach to the title bar as a sheet. UIKit has no API that changes this.
- **The navigator is not see-through.** Mac Catalyst gives the sidebar material, which shows the desktop behind the window, only to the primary column of a `UISplitViewController`. The navigator is a view in the backdrop window, where a blur or a glass effect shows only what Expo Go draws below it. A see-through navigator needs a split view controller as the root of the window, or an AppKit view below the scene.
- **The frame is a drawing, not a device.** Every device has the same frame, without buttons, a camera, or a status bar. The corners of the unfolded Duo are the corners of its display mask at the estimated size.
- **The development server rows can be out of date.** Home looks for development servers only while it is in front. With a project in front, the navigator shows the servers that Home found last.
- **The screenshot shows what UIKit draws.** **Copy Screenshot** draws the view hierarchy of the project's window. No project with video or a GPU view was tested.
- **The loading bar does not follow the window.** It takes its place when it shows. When the device moves or changes its scale while a project loads, the bar stays where it was.
- **The developer menu onboarding still names the floating button.** The Mac no longer shows that onboarding.
- **Device sizes rely on undocumented UIKit behaviour.** A `UIWindow` smaller than its scene keeps its frame, and the system resizes a window with its scene only while the window fills the scene. This was seen on macOS 27.2 only. If a later system resets the frame, Home and the project fill the window and cover the panes, and `Dimensions` reports the window size.
- **A Mac window cannot match every device size.** Catalyst draws at 77 %, and a Mac window measures whole Mac points. So the scene can be 1 pt wider than the device, and a thin strip of backdrop shows.
- **The local network permission screen can show at launch.** Until Expo Go has local network access, a launch shows the full-window permission screen before Home.
- **expo-gl and Skia are excluded.** The Mac build has neither module.
- **The patches must land upstream.** The Hermes build and `react-native-screens` fail to build for Mac Catalyst without them.
- **A folder needs Node.js.** Expo Go does not include Node.js. When it cannot find Node.js, the Folder section and the drawer say so. No setting can give Expo Go the path to Node.js.
- **Old versions of Expo CLI.** Expo Go waits for the `/status` answer of Metro, so a project with an older Expo CLI starts too. Only the retry on a taken port depends on the message of Expo CLI: `Port <port> is unavailable`.
- **The project must match the SDK of Expo Go.** A project of another SDK does not start. The Folder section and the drawer give the upgrade command.
- **The install runs in the project folder.** In a workspace, the lockfile of the workspace root names the package manager, but the command runs in the project folder.
- **A process that ignores `SIGTERM` can outlive a crash of Expo Go.** After the command exits, by itself or on **Stop**, the watchdog has exited, and only Expo Go sends the `SIGKILL` 3 seconds later. When Expo Go crashes or is force quit in those 3 seconds, a process of the group that ignores `SIGTERM` keeps running. Metro exits on `SIGTERM`.
- **The sign-in exception trusts the port, not the process.** Expo Go skips the account check for a manifest from `127.0.0.1` at the port of the development server that it started for a folder. Metro listens on all addresses. So another process on this Mac can listen on `127.0.0.1` at the same port and answer in place of Metro. Expo Go then skips the account check for that process too. Only a process on this Mac can do this.

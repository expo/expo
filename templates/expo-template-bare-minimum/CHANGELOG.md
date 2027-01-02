# expo-template-bare-minimum

## 59.0.8

### Patch Changes

- Updated dependencies. ([#56041](https://github.com/expo/expo/pull/56041), [#56040](https://github.com/expo/expo/pull/56040))
  - expo@59.0.8

## 59.0.7

### Patch Changes

- Updated dependencies. ([#55901](https://github.com/expo/expo/pull/55901))
  - expo@59.0.7

## 59.0.6

### Patch Changes

- Updated dependencies. ([#54109](https://github.com/expo/expo/pull/54109))
  - expo@59.0.6

## 59.0.5

### Patch Changes

- Updated dependencies. ([#55687](https://github.com/expo/expo/pull/55687), [#55733](https://github.com/expo/expo/pull/55733))
  - expo@59.0.5

## 59.0.4

### Patch Changes

- Updated dependencies. ([#55716](https://github.com/expo/expo/pull/55716), [#55630](https://github.com/expo/expo/pull/55630), [#54985](https://github.com/expo/expo/pull/54985))
  - expo@59.0.4

## 59.0.3

### Patch Changes

- [Android] Apps now use OkHttp 5 by default. **android/app/build.gradle** adds `com.squareup.okhttp3:okhttp` and `com.squareup.okhttp3:okhttp-urlconnection` 5.5.1 when `expo.useOkHttp5` is `true` in **android/gradle.properties**, and Gradle uses that version in place of the OkHttp 4 version that React Native depends on. OkHttp 5 enables fast fallback (Happy Eyeballs) by default.

  A library that does not work with OkHttp 5 can fail to build or fail at runtime. To stay on OkHttp 4, set `android.useOkHttp5` to `false` in the `expo-build-properties` config plugin, or set `expo.useOkHttp5=false` in **android/gradle.properties**.

  ([#55615](https://github.com/expo/expo/pull/55615) by [@gabrieldonadel](https://github.com/gabrieldonadel))

- Updated dependencies. ([#55685](https://github.com/expo/expo/pull/55685), [#54210](https://github.com/expo/expo/pull/54210), [#54209](https://github.com/expo/expo/pull/54209), [#55651](https://github.com/expo/expo/pull/55651), [#55647](https://github.com/expo/expo/pull/55647))
  - expo@59.0.3

## 59.0.2

### Patch Changes

- Updated dependencies. ([#55461](https://github.com/expo/expo/pull/55461), [#55450](https://github.com/expo/expo/pull/55450), [#54735](https://github.com/expo/expo/pull/54735), [#54849](https://github.com/expo/expo/pull/54849), [#54389](https://github.com/expo/expo/pull/54389), [#55467](https://github.com/expo/expo/pull/55467), [#55516](https://github.com/expo/expo/pull/55516))
  - expo@59.0.2

## 59.0.1

### Patch Changes

- Updated dependencies. ([#55252](https://github.com/expo/expo/pull/55252), [#55249](https://github.com/expo/expo/pull/55249), [#55250](https://github.com/expo/expo/pull/55250), [#55255](https://github.com/expo/expo/pull/55255), [#55256](https://github.com/expo/expo/pull/55256), [#55257](https://github.com/expo/expo/pull/55257), [#55259](https://github.com/expo/expo/pull/55259), [#55258](https://github.com/expo/expo/pull/55258), [#55254](https://github.com/expo/expo/pull/55254), [#55219](https://github.com/expo/expo/pull/55219), [#54315](https://github.com/expo/expo/pull/54315), [#55274](https://github.com/expo/expo/pull/55274), [#55009](https://github.com/expo/expo/pull/55009))
  - expo@59.0.1

## 59.0.0

### Major Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- Remove the obsolete iOS `sourceURL(for:)` override. ([#52765](https://github.com/expo/expo/pull/52765) by [@vonovak](https://github.com/vonovak))
- Upgrade React Native to 0.88.1. ([#52403](https://github.com/expo/expo/pull/52403) by [@intergalacticspacehighway](https://github.com/intergalacticspacehighway))
- [iOS] Remove the unused `FB_SONARKIT_ENABLED` preprocessor define from the Xcode project. ([#53748](https://github.com/expo/expo/pull/53748) by [@chrfalch](https://github.com/chrfalch))
- [iOS] Set `UIViewControllerBasedStatusBarAppearance` to `true` so `StatusBar` works in apps built with the iOS 27 SDK. ([#52730](https://github.com/expo/expo/pull/52730) by [@alanjhughes](https://github.com/alanjhughes))
- Updated dependencies. ([#55076](https://github.com/expo/expo/pull/55076), [#53040](https://github.com/expo/expo/pull/53040), [#52403](https://github.com/expo/expo/pull/52403), [#52968](https://github.com/expo/expo/pull/52968), [#53874](https://github.com/expo/expo/pull/53874), [#53883](https://github.com/expo/expo/pull/53883), [#52852](https://github.com/expo/expo/pull/52852), [#52447](https://github.com/expo/expo/pull/52447), [#54938](https://github.com/expo/expo/pull/54938), [#53007](https://github.com/expo/expo/pull/53007), [#54284](https://github.com/expo/expo/pull/54284), [#54635](https://github.com/expo/expo/pull/54635), [#50484](https://github.com/expo/expo/pull/50484), [#47286](https://github.com/expo/expo/pull/47286), [#54943](https://github.com/expo/expo/pull/54943), [#55048](https://github.com/expo/expo/pull/55048), [#51475](https://github.com/expo/expo/pull/51475), [#54228](https://github.com/expo/expo/pull/54228), [#53282](https://github.com/expo/expo/pull/53282), [#49324](https://github.com/expo/expo/pull/49324), [#52728](https://github.com/expo/expo/pull/52728), [#54404](https://github.com/expo/expo/pull/54404), [#54477](https://github.com/expo/expo/pull/54477), [#54048](https://github.com/expo/expo/pull/54048), [#53611](https://github.com/expo/expo/pull/53611), [#53337](https://github.com/expo/expo/pull/53337), [#53500](https://github.com/expo/expo/pull/53500), [#53559](https://github.com/expo/expo/pull/53559), [#52077](https://github.com/expo/expo/pull/52077), [#53203](https://github.com/expo/expo/pull/53203), [#54015](https://github.com/expo/expo/pull/54015), [#54585](https://github.com/expo/expo/pull/54585), [#53376](https://github.com/expo/expo/pull/53376), [#54541](https://github.com/expo/expo/pull/54541), [#54530](https://github.com/expo/expo/pull/54530), [#54035](https://github.com/expo/expo/pull/54035), [#53323](https://github.com/expo/expo/pull/53323), [#54601](https://github.com/expo/expo/pull/54601), [#54494](https://github.com/expo/expo/pull/54494), [#54677](https://github.com/expo/expo/pull/54677), [#53029](https://github.com/expo/expo/pull/53029), [#52867](https://github.com/expo/expo/pull/52867), [#53320](https://github.com/expo/expo/pull/53320), [#52961](https://github.com/expo/expo/pull/52961), [#54466](https://github.com/expo/expo/pull/54466), [#53466](https://github.com/expo/expo/pull/53466), [#53663](https://github.com/expo/expo/pull/53663), [#54017](https://github.com/expo/expo/pull/54017), [#55229](https://github.com/expo/expo/pull/55229), [#54618](https://github.com/expo/expo/pull/54618), [#54611](https://github.com/expo/expo/pull/54611), [#54544](https://github.com/expo/expo/pull/54544), [#54564](https://github.com/expo/expo/pull/54564), [#54984](https://github.com/expo/expo/pull/54984), [#54609](https://github.com/expo/expo/pull/54609), [#54697](https://github.com/expo/expo/pull/54697), [#54508](https://github.com/expo/expo/pull/54508), [#54549](https://github.com/expo/expo/pull/54549), [#52846](https://github.com/expo/expo/pull/52846), [#54565](https://github.com/expo/expo/pull/54565), [#54550](https://github.com/expo/expo/pull/54550), [#54972](https://github.com/expo/expo/pull/54972), [#54862](https://github.com/expo/expo/pull/54862), [#54335](https://github.com/expo/expo/pull/54335), [#54617](https://github.com/expo/expo/pull/54617), [#54495](https://github.com/expo/expo/pull/54495), [#54577](https://github.com/expo/expo/pull/54577), [#54959](https://github.com/expo/expo/pull/54959), [#54961](https://github.com/expo/expo/pull/54961), [#54661](https://github.com/expo/expo/pull/54661), [#54599](https://github.com/expo/expo/pull/54599), [#54598](https://github.com/expo/expo/pull/54598), [#54998](https://github.com/expo/expo/pull/54998), [#54602](https://github.com/expo/expo/pull/54602), [#54338](https://github.com/expo/expo/pull/54338), [#53383](https://github.com/expo/expo/pull/53383), [#54744](https://github.com/expo/expo/pull/54744), [#54357](https://github.com/expo/expo/pull/54357), [#52926](https://github.com/expo/expo/pull/52926), [#53103](https://github.com/expo/expo/pull/53103))
  - expo@59.0.0
  - expo-status-bar@59.0.0

## 58.0.28

### Patch Changes

- Updated dependencies.
  - expo@58.0.19

## 58.0.27

### Patch Changes

- Updated dependencies. ([#52073](https://github.com/expo/expo/pull/52073), [#51661](https://github.com/expo/expo/pull/51661))
  - expo@58.0.18

## 58.0.26

### Patch Changes

- Updated dependencies. ([#51751](https://github.com/expo/expo/pull/51751), [#51588](https://github.com/expo/expo/pull/51588), [#51996](https://github.com/expo/expo/pull/51996), [#51928](https://github.com/expo/expo/pull/51928), [#51927](https://github.com/expo/expo/pull/51927))
  - expo@58.0.17
  - expo-status-bar@58.0.4

## 58.0.25

### Patch Changes

- Updated dependencies. ([#51805](https://github.com/expo/expo/pull/51805))
  - expo@58.0.16

## 58.0.24

### Patch Changes

- Updated dependencies. ([#51755](https://github.com/expo/expo/pull/51755))
  - expo@58.0.15

## 58.0.23

### Patch Changes

- Updated dependencies.
  - expo@58.0.14

## 58.0.22

### Patch Changes

- Updated dependencies.
  - expo@58.0.13

## 58.0.21

### Patch Changes

- Updated dependencies.
  - expo@58.0.12

## 58.0.20

### Patch Changes

- Upgrade React Native to 0.88.0. ([#51613](https://github.com/expo/expo/pull/51613) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Updated dependencies. ([#51613](https://github.com/expo/expo/pull/51613), [#51615](https://github.com/expo/expo/pull/51615), [#51540](https://github.com/expo/expo/pull/51540))
  - expo@58.0.11

## 58.0.19

### Patch Changes

- Updated dependencies. ([#51489](https://github.com/expo/expo/pull/51489), [#51549](https://github.com/expo/expo/pull/51549), [#51536](https://github.com/expo/expo/pull/51536))
  - expo@58.0.10

## 58.0.18

### Patch Changes

- Updated dependencies.
  - expo@58.0.9

## 58.0.17

### Patch Changes

- Updated dependencies. ([#49784](https://github.com/expo/expo/pull/49784), [#50536](https://github.com/expo/expo/pull/50536))
  - expo@58.0.8

## 58.0.16

### Patch Changes

- Updated dependencies. ([#50610](https://github.com/expo/expo/pull/50610))
  - expo@58.0.7

## 58.0.15

### Patch Changes

- Updated dependencies. ([#50863](https://github.com/expo/expo/pull/50863), [#50862](https://github.com/expo/expo/pull/50862), [#50860](https://github.com/expo/expo/pull/50860))
  - expo@58.0.6

## 58.0.14

### Patch Changes

- Updated dependencies.
  - expo@58.0.5

## 58.0.13

### Patch Changes

- Updated dependencies. ([#50997](https://github.com/expo/expo/pull/50997), [#50988](https://github.com/expo/expo/pull/50988))
  - expo@58.0.4

## 58.0.12

### Patch Changes

- Updated dependencies. ([#50458](https://github.com/expo/expo/pull/50458), [#50853](https://github.com/expo/expo/pull/50853))
  - expo@58.0.3

## 58.0.11

### Patch Changes

- Updated dependencies. ([#50881](https://github.com/expo/expo/pull/50881), [#50885](https://github.com/expo/expo/pull/50885), [#50549](https://github.com/expo/expo/pull/50549))
  - expo-status-bar@58.0.3
  - expo@58.0.2

## 58.0.10

### Patch Changes

- Updated dependencies. ([#50824](https://github.com/expo/expo/pull/50824), [#50815](https://github.com/expo/expo/pull/50815), [#50770](https://github.com/expo/expo/pull/50770), [#50547](https://github.com/expo/expo/pull/50547), [#50548](https://github.com/expo/expo/pull/50548))
  - expo@58.0.1

## 58.0.9

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))
- Updated dependencies. ([#50762](https://github.com/expo/expo/pull/50762), [#47647](https://github.com/expo/expo/pull/47647), [#49823](https://github.com/expo/expo/pull/49823), [#49910](https://github.com/expo/expo/pull/49910), [#50032](https://github.com/expo/expo/pull/50032), [#50057](https://github.com/expo/expo/pull/50057), [#50084](https://github.com/expo/expo/pull/50084), [#50108](https://github.com/expo/expo/pull/50108), [#50135](https://github.com/expo/expo/pull/50135), [#50141](https://github.com/expo/expo/pull/50141), [#50235](https://github.com/expo/expo/pull/50235), [#50277](https://github.com/expo/expo/pull/50277), [#50507](https://github.com/expo/expo/pull/50507), [#50612](https://github.com/expo/expo/pull/50612))
  - expo@58.0.0
  - expo-status-bar@58.0.2

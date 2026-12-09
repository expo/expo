package expo.modules.plugin

/**
 * The minor API level to compile against for each default compile SDK. Jetpack Compose UI 1.13
 * requires API level 37.1, and the React Native version catalog does not declare a minor level yet.
 * A compile SDK that is not in this map gets no minor level, because that platform may not exist.
 */
private val defaultCompileSdkMinorVersions = mapOf(37 to 1)

/**
 * Resolves the minor API level for [compileSdk]. The version catalog value wins. That value can come
 * from the `android.compileSdkMinorVersion` Gradle property. `0` means no minor level.
 */
internal fun resolveCompileSdkMinorVersion(compileSdk: Int, catalogVersion: String?): Int =
  catalogVersion?.let(Integer::parseInt) ?: defaultCompileSdkMinorVersions[compileSdk] ?: 0

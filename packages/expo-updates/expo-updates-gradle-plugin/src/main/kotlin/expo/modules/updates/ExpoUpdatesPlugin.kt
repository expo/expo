package expo.modules.updates

import com.android.build.api.variant.AndroidComponentsExtension
import com.facebook.react.ReactExtension
import com.facebook.react.tasks.BundleHermesCTask
import org.apache.tools.ant.taskdefs.condition.Os
import org.gradle.api.DefaultTask
import org.gradle.api.Plugin
import org.gradle.api.Project
import org.gradle.api.file.DirectoryProperty
import org.gradle.api.provider.ListProperty
import org.gradle.api.provider.Property
import org.gradle.api.tasks.Input
import org.gradle.api.tasks.Optional
import org.gradle.api.tasks.OutputDirectory
import org.gradle.api.tasks.TaskAction
import org.gradle.process.ExecOperations
import org.slf4j.LoggerFactory
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.Locale
import javax.inject.Inject

abstract class ExpoUpdatesPlugin : Plugin<Project> {
  override fun apply(project: Project) {
    val reactExtension = project.extensions.findByType(ReactExtension::class.java) ?: run {
      logger.warn("Stop expo-updates resource generation because ReactExtension is not registered")
      return
    }
    val entryFile = detectedEntryFile(reactExtension)
    val androidComponents = project.extensions.getByType(AndroidComponentsExtension::class.java)

    if (isNativeDebuggingEnabled(project)) {
      logger.warn("Disable all react.debuggableVariants because EX_UPDATES_NATIVE_DEBUG=1")
      reactExtension.debuggableVariants.set(listOf())
    }

    val cliSupportsSidecar by lazy {
      cliSupportsAssetsJsonOutput(project, reactExtension)
    }

    androidComponents.onVariants(androidComponents.selector().all()) { variant ->
      val targetName = variant.name.replaceFirstChar { if (it.isLowerCase()) it.titlecase(Locale.ROOT) else it.toString() }
      val projectRoot = project.rootProject.projectDir.parentFile.toPath()
      val isDebuggableVariant =
        reactExtension.debuggableVariants.get().any { it.equals(variant.name, ignoreCase = true) }

      val bundleTaskName = "createBundle${targetName}JsAndAssets"
      val hasBundleTask = bundleTaskName in project.tasks.names
      val assetsJsonFile = project.layout.buildDirectory.file("intermediates/expo-updates/${variant.name}/assets.json")
      val bundleTaskProvider = if (hasBundleTask) {
        project.tasks.named(bundleTaskName, BundleHermesCTask::class.java)
      } else {
        null
      }

      // Derive both producer and consumer gating lazily from the bundle task's actual `bundleCommand`
      // so late task-level overrides cannot desync flag injection from sidecar consumption.
      val useSidecarForVariant = !isDebuggableVariant && cliSupportsSidecar && bundleTaskProvider != null
      val assetsJsonPathProvider = assetsJsonFile.map { file -> file.asFile.absolutePath }
      val emptyPathProvider = project.objects.property(String::class.java)

      if (useSidecarForVariant) {
        bundleTaskProvider!!.configure { bundleTask ->
          val isExportEmbed = bundleTask.bundleCommand.map { it == "export:embed" }.orElse(false)
          bundleTask.doFirst {
            assetsJsonFile.get().asFile.delete()
          }
          bundleTask.extraPackagerArgs.addAll(
            isExportEmbed.zip(assetsJsonFile) { enabled, file ->
              if (enabled) listOf("--unstable-assets-json-output", file.asFile.absolutePath)
              else emptyList()
            }
          )
          bundleTask.outputs.files(
            isExportEmbed.zip(assetsJsonFile) { enabled, file ->
              if (enabled) listOf(file) else emptyList()
            }
          )
        }
      }

      val createUpdatesResourcesTask = project.tasks.register("create${targetName}UpdatesResources", CreateUpdatesResourcesTask::class.java) {
        it.description = "expo-updates: Create updates resources for ${targetName}."
        it.projectRoot.set(projectRoot.toString())
        it.nodeExecutableAndArgs.set(reactExtension.nodeExecutableAndArgs.get())
        it.debuggableVariant.set(isDebuggableVariant)
        it.entryFile.set(entryFile.toPath().toString())
        if (hasBundleTask) it.inputs.files(project.tasks.named(bundleTaskName))
        if (useSidecarForVariant) {
          val sidecarEnabledProvider =
            bundleTaskProvider!!.flatMap { task -> task.bundleCommand }.map { it == "export:embed" }.orElse(false)
          it.assetsJsonPath.set(
            sidecarEnabledProvider.flatMap { enabled ->
              if (enabled) assetsJsonPathProvider else emptyPathProvider
            }
          )
        }
        // The fingerprint depends on native files, patches, and config that are not inputs of this task.
        it.outputs.upToDateWhen { false }
      }
      variant.sources.assets?.addGeneratedSourceDirectory(createUpdatesResourcesTask, CreateUpdatesResourcesTask::assetDir)
    }
  }

  abstract class CreateUpdatesResourcesTask : DefaultTask() {
    @get:Inject
    abstract val execOperations: ExecOperations

    @get:Input
    abstract val projectRoot: Property<String>

    @get:Input
    abstract val nodeExecutableAndArgs: ListProperty<String>

    @get:Input
    abstract val debuggableVariant: Property<Boolean>

    @get:Input
    abstract val entryFile: Property<String>

    @get:Optional
    @get:Input
    abstract val assetsJsonPath: Property<String>

    @get:OutputDirectory
    abstract val assetDir: DirectoryProperty

    @TaskAction
    fun exec() {
      assetDir.get().asFile.deleteRecursively()
      assetDir.get().asFile.mkdirs()
      val expoUpdatesDir = getExpoUpdatesPackageDir()
      execOperations.exec {
        val args = mutableListOf<String>().apply {
          addAll(nodeExecutableAndArgs.get())
          add("${expoUpdatesDir}/utils/build/createUpdatesResources.js")
          add("android")
          add(projectRoot.get())
          add(assetDir.get().toString())
          add(if (debuggableVariant.get()) "only-fingerprint" else "all")
          add(entryFile.get())
          add(if (debuggableVariant.get()) "development" else "production")
          val precomputedAssetsJson = assetsJsonPath.orNull?.takeIf { File(it).isFile }
          if (precomputedAssetsJson != null) {
            add(precomputedAssetsJson)
          }
        }

        if (Os.isFamily(Os.FAMILY_WINDOWS)) {
          it.commandLine("cmd", "/c", *args.toTypedArray())
        } else {
          it.commandLine(args)
        }

        it.workingDir(projectRoot)
      }
    }

    private fun getExpoUpdatesPackageDir(): String {
      val stdoutBuffer = ByteArrayOutputStream()
      execOperations.exec {
        val args = listOf(*nodeExecutableAndArgs.get().toTypedArray(), "-e", "console.log(require('path').dirname(require.resolve('expo-updates/package.json')));")
        if (Os.isFamily(Os.FAMILY_WINDOWS)) {
          it.commandLine("cmd", "/c", *args.toTypedArray())
        } else {
          it.commandLine(args)
        }
        it.workingDir(projectRoot.get())
        it.standardOutput = stdoutBuffer
      }
      return String(stdoutBuffer.toByteArray()).trim()
    }
  }

  companion object {
    internal val logger by lazy {
      LoggerFactory.getLogger(ExpoUpdatesPlugin::class.java)
    }
  }
}

/**
 * Synced implementation from [RNGP](https://github.com/facebook/react-native/blob/9bdd777fd766ff/packages/react-native-gradle-plugin/src/main/kotlin/com/facebook/react/utils/PathUtils.kt#L20-L33)
 */
private fun detectedEntryFile(config: ReactExtension): File {
  val envVariableOverride = System.getenv("ENTRY_FILE") ?: null
  val entryFile = config.entryFile.orNull?.asFile
  val reactRoot = config.root.get().asFile
  return when {
    envVariableOverride != null -> File(reactRoot, envVariableOverride)
    entryFile != null -> entryFile
    File(reactRoot, "index.android.js").exists() -> File(reactRoot, "index.android.js")
    else -> File(reactRoot, "index.js")
  }
}

private fun isNativeDebuggingEnabled(project: Project): Boolean {
  if (System.getenv("EX_UPDATES_NATIVE_DEBUG") == "1") {
    return true
  }
  return project.findProperty("EX_UPDATES_NATIVE_DEBUG") == "true"
}

/**
 * Resolves the `export/embed/index.js` file belonging to the exact `cliFile` configured on
 * `ReactExtension`, returning `null` for non-`@expo/cli` or unrecognized layouts.
 */
internal fun resolveEmbedCommandIndexFile(cliFile: File): File? {
  val resolved = try {
    cliFile.canonicalFile
  } catch (_: Exception) {
    cliFile
  }
  val parentDir = resolved.parentFile ?: return null
  val candidates = listOfNotNull(
    // Standard Expo `react.cliFile`: `<@expo/cli>/build/src/index.js`
    File(parentDir, "export/embed/index.js"),
    // Package root entry: `<@expo/cli>/main.js`
    File(parentDir, "build/src/export/embed/index.js"),
    // Bin entry: `<@expo/cli>/bin/cli.js`
    parentDir.parentFile?.let { File(it, "build/src/export/embed/index.js") }
  )
  return candidates.firstOrNull { it.isFile }
}

/**
 * Checks whether the exact `@expo/cli` configured via `reactExtension.cliFile` supports
 * `--unstable-assets-json-output`, reading through Gradle's `ProviderFactory` so Configuration
 * Cache tracks the file as an input. Older `@expo/cli` versions reject unknown flags in
 * `assertUnknownArgs`, so any unrecognized layout conservatively returns `false`.
 */
internal fun cliSupportsAssetsJsonOutput(project: Project, reactExtension: ReactExtension): Boolean {
  val cliFile = reactExtension.cliFile.orNull?.asFile ?: return false
  val embedIndexFile = resolveEmbedCommandIndexFile(cliFile) ?: return false
  val contents = project.providers
    .fileContents(project.layout.file(project.provider { embedIndexFile }))
    .asText
    .orNull
    ?: return false
  return contents.contains("--unstable-assets-json-output")
}

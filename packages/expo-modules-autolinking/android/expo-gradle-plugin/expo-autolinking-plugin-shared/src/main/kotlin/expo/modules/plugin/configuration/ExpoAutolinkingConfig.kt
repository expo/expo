package expo.modules.plugin.configuration

import kotlinx.serialization.Serializable
import kotlinx.serialization.Transient
import kotlinx.serialization.json.Json
import kotlinx.serialization.modules.SerializersModule

@Serializable
data class ExpoAutolinkingConfig(
  val modules: List<ExpoModule> = emptyList(),
  val extraDependencies: List<MavenRepo> = emptyList(),
  val coreFeatures: List<String> = emptyList(),
  val configuration: Configuration = Configuration()
) {
  /**
   * Returns all gradle projects from all modules.
   */
  val allProjects: List<GradleProject>
    get() = modules.flatMap { it.projects }

  /**
   * Returns all plugins from all modules.
   */
  val allPlugins: List<GradlePlugin>
    get() = modules.flatMap { it.plugins }

  /**
   * Returns all AAR projects from all modules.
   */
  val allAarProjects: List<GradleAarProject>
    get() = modules.flatMap { it.projects }.flatMap { it.aarProjects }

  /**
   * Returns the name under which `expo.packages` exports the modules of the given gradle project,
   * or `null` when no module declares that project.
   */
  fun getExportedPackageName(projectName: String): String? {
    val module = modules.find { module -> module.projects.any { it.name == projectName } }
    return module?.exportedPackageName ?: module?.packageName
  }

  fun toJson(): String {
    return Json.encodeToString(serializer(), this)
  }

  companion object {
    private val jsonDecoder by lazy {
      val module = SerializersModule {
        polymorphicDefaultDeserializer(MavenCredentials::class) { MavenCredentialsSerializer }
      }

      Json {
        // We don't want to fail on an unknown key
        ignoreUnknownKeys = true
        serializersModule = module
      }
    }

    /**
     * Decodes the `ExpoAutolinkingConfig` from given string.
     */
    fun decodeFromString(input: String): ExpoAutolinkingConfig {
      return jsonDecoder.decodeFromString(input)
    }
  }
}

@Serializable
data class Configuration(
  val buildFromSource: List<String> = emptyList<String>()
) {
  val buildFromSourceRegex by lazy {
    buildFromSource.map { it.toRegex() }
  }
}

/**
 * Object representing a maven repository
 */
@Serializable
data class MavenRepo(
  val url: String,
  val credentials: MavenCredentials? = null,
  val authentication: String? = null
)

/**
 * Object representing a module.
 */
@Serializable
data class ExpoModule(
  val packageName: String,
  val packageVersion: String,
  /**
   * Set when `expo.packages` exports the modules under a name other than [packageName].
   * Local modules use `$local`.
   */
  val exportedPackageName: String? = null,
  val projects: List<GradleProject> = emptyList(),
  val plugins: List<GradlePlugin> = emptyList(),
)

@Serializable
data class Publication(
  val groupId: String,
  val artifactId: String,
  val version: String,
  val repository: String
)

/**
 * Object representing a gradle project.
 */
@Serializable
data class GradleProject(
  val name: String,
  val sourceDir: String,
  val publication: Publication? = null,
  val aarProjects: List<GradleAarProject> = emptyList(),
  val modules: List<ModuleInfo> = emptyList(),
  val services: List<String> = emptyList(),
  val packages: List<String> = emptyList(),
  val shouldUsePublicationScriptPath: String? = null,
  @Transient val configuration: GradleProjectConfiguration = GradleProjectConfiguration()
) {
  /**
   * Returns whether the publication was defined and should be used.
   */
  val usePublication: Boolean
    get() = publication != null && configuration.shouldUsePublication
}

data class GradleProjectConfiguration(
  var shouldUsePublication: Boolean = false
)

/**
 * Object representing a module with name and classifier
 */
@Serializable
data class ModuleInfo(
  val classifier: String,
  val name: String?,
)

/**
 * Object representing a gradle plugin.
 *
 * A plugin is either built from sources shipped with the module ([sourceDir] is set and the
 * build is included into the project) or resolved from a published artifact ([version] is set).
 */
@Serializable
data class GradlePlugin(
  val id: String,
  val group: String,
  val sourceDir: String? = null,
  val version: String? = null,
  val applyToRootProject: Boolean = true
) {
  val classpathCoordinate: String
    get() = when {
      sourceDir != null -> "$group:$id"
      version != null -> "$id:$id.gradle.plugin:$version"
      else -> throw IllegalArgumentException(
        "The gradle plugin '$id' declares neither a 'sourceDir' nor a 'version'."
      )
    }
}

/**
 * Object representing a gradle project containing AAR file
 */
@Serializable
data class GradleAarProject(
  val name: String,
  val aarFilePath: String,
  val projectDir: String
)

package expo.modules.plugin

import org.gradle.api.Project
import java.io.File

interface AutolinkingIntegration {
  fun getExpoDependency(project: Project, name: String): Any

  fun getShouldUsePublicationScriptPath(project: Project): File?

  /**
   * Returns the name under which `expo.packages` exports the modules of the given project,
   * or `null` when it's unknown.
   */
  fun getExportedPackageName(project: Project): String?
}

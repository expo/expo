package expo.modules.plugin

import com.google.common.truth.Truth.assertThat
import org.gradle.testfixtures.ProjectBuilder
import org.junit.Test

class CmakeObjectPathMaxTest {
  @Test
  fun `uses CMake's default on Windows and 1024 elsewhere`() {
    val project = ProjectBuilder.builder().build()
    for (value in listOf(null, "", "  ", "invalid", "127")) {
      if (value != null) {
        project.extensions.extraProperties.set("expo.android.cmakeObjectPathMax", value)
      }
      assertThat(project.cmakeObjectPathMax(isWindows = true)).isNull()
      assertThat(project.cmakeObjectPathMax(isWindows = false)).isEqualTo(1024)
    }
  }

  @Test
  fun `honors an explicit limit or opt-out on every host`() {
    val project = ProjectBuilder.builder().build()

    project.extensions.extraProperties.set("expo.android.cmakeObjectPathMax", "128")
    assertThat(project.cmakeObjectPathMax(isWindows = true)).isEqualTo(128)
    assertThat(project.cmakeObjectPathMax(isWindows = false)).isEqualTo(128)

    project.extensions.extraProperties.set("expo.android.cmakeObjectPathMax", "0")
    assertThat(project.cmakeObjectPathMax(isWindows = true)).isNull()
    assertThat(project.cmakeObjectPathMax(isWindows = false)).isNull()
  }
}

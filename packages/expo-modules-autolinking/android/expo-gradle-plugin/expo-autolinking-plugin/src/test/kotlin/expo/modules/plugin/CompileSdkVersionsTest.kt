package expo.modules.plugin

import com.google.common.truth.Truth.assertThat
import org.junit.Test

class CompileSdkVersionsTest {
  @Test
  fun `uses minor level 1 for the default compile SDK 37`() {
    assertThat(resolveCompileSdkMinorVersion(compileSdk = 37, catalogVersion = null)).isEqualTo(1)
  }

  @Test
  fun `uses no minor level for another compile SDK`() {
    assertThat(resolveCompileSdkMinorVersion(compileSdk = 36, catalogVersion = null)).isEqualTo(0)
    assertThat(resolveCompileSdkMinorVersion(compileSdk = 38, catalogVersion = null)).isEqualTo(0)
  }

  @Test
  fun `prefers the version catalog`() {
    assertThat(resolveCompileSdkMinorVersion(compileSdk = 37, catalogVersion = "0")).isEqualTo(0)
    assertThat(resolveCompileSdkMinorVersion(compileSdk = 38, catalogVersion = "2")).isEqualTo(2)
  }
}

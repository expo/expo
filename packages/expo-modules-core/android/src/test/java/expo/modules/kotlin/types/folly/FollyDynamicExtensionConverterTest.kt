package expo.modules.kotlin.types.folly

import com.google.common.truth.Truth
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [30])
internal class FollyDynamicExtensionConverterTest {
  @Test
  fun `should return null for strings that only look like a handle`() {
    Truth.assertThat(FollyDynamicExtensionConverter.get("${DYNAMIC_EXTENSION_PREFIX}x")).isNull()
    Truth.assertThat(FollyDynamicExtensionConverter.get("${DYNAMIC_EXTENSION_PREFIX}999999")).isNull()
  }
}

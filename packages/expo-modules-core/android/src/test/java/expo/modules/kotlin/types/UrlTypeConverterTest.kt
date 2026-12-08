package expo.modules.kotlin.types

import com.facebook.react.bridge.DynamicFromObject
import com.google.common.truth.Truth
import expo.modules.assertThrows
import expo.modules.kotlin.types.net.JavaURITypeConverter
import expo.modules.kotlin.types.net.URLTypConverter
import expo.modules.kotlin.types.net.UriTypeConverter
import expo.modules.kotlin.types.net.UrlBackslashAfterSchemeException
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [30])
internal class UrlTypeConverterTest {
  private val urlConverter = URLTypConverter()
  private val uriConverter = UriTypeConverter()
  private val javaUriConverter = JavaURITypeConverter()

  private fun <T : Any> TypeConverter<T>.convertBothWays(value: String): T {
    val fromDynamic = convert(DynamicFromObject(value))
    val fromAny = convert(value)
    Truth.assertThat(fromAny.toString()).isEqualTo(fromDynamic.toString())
    return requireNotNull(fromAny)
  }

  private fun <T : Any> TypeConverter<T>.assertRejectsBothWays(value: String) {
    assertThrows<UrlBackslashAfterSchemeException> { convert(DynamicFromObject(value)) }
    assertThrows<UrlBackslashAfterSchemeException> { convert(value) }
  }

  // java.net.URL

  @Test
  fun `URL treats backslash before userinfo as a slash`() {
    val url = urlConverter.convertBothWays("https://trusted.example\\@evil.example/")

    Truth.assertThat(url.host).isEqualTo("trusted.example")
    Truth.assertThat(url.userInfo).isNull()
  }

  @Test
  fun `URL treats backslash after port as a slash`() {
    val url = urlConverter.convertBothWays("http://localhost:8098\\@127.0.0.1:8099/x")

    Truth.assertThat(url.host).isEqualTo("localhost")
    Truth.assertThat(url.port).isEqualTo(8098)
  }

  @Test
  fun `URL treats backslash in path as a slash`() {
    Truth.assertThat(urlConverter.convertBothWays("http://a.example/b\\c").path).isEqualTo("/b/c")
  }

  @Test
  fun `URL treats backslash as a slash for uppercase scheme`() {
    Truth.assertThat(urlConverter.convertBothWays("HTTPS://a.example\\b").host).isEqualTo("a.example")
  }

  @Test
  fun `URL keeps backslash in query and fragment`() {
    val url = urlConverter.convertBothWays("https://a.example\\p?q=a\\b#f\\g")

    Truth.assertThat(url.host).isEqualTo("a.example")
    Truth.assertThat(url.path).isEqualTo("/p")
    Truth.assertThat(url.query).isEqualTo("q=a\\b")
    Truth.assertThat(url.ref).isEqualTo("f\\g")
  }

  @Test
  fun `URL ignores leading space before the scheme`() {
    Truth.assertThat(urlConverter.convertBothWays(" https://trusted.example\\@evil.example/").host).isEqualTo("trusted.example")
  }

  @Test
  fun `URL ignores tab inside the scheme`() {
    Truth.assertThat(urlConverter.convertBothWays("ht\ttps://trusted.example\\@evil.example/").host).isEqualTo("trusted.example")
  }

  @Test
  fun `URL rejects a backslash after the two scheme slashes`() {
    urlConverter.assertRejectsBothWays("https://\\user@b.example/")
  }

  @Test
  fun `URL rejects a single backslash after the scheme`() {
    urlConverter.assertRejectsBothWays("https:\\b.example")
  }

  // android.net.Uri

  @Test
  fun `Uri treats backslash before userinfo as a slash`() {
    val uri = uriConverter.convertBothWays("https://trusted.example\\@evil.example/")

    Truth.assertThat(uri.host).isEqualTo("trusted.example")
    Truth.assertThat(uri.userInfo).isNull()
    Truth.assertThat(uri.path).isEqualTo("/@evil.example/")
  }

  @Test
  fun `Uri treats backslash after port as a slash`() {
    val uri = uriConverter.convertBothWays("http://localhost:8098\\@127.0.0.1:8099/x")

    Truth.assertThat(uri.host).isEqualTo("localhost")
    Truth.assertThat(uri.port).isEqualTo(8098)
    Truth.assertThat(uri.path).isEqualTo("/@127.0.0.1:8099/x")
  }

  @Test
  fun `Uri treats backslash in path as a slash`() {
    Truth.assertThat(uriConverter.convertBothWays("http://a.example/b\\c").path).isEqualTo("/b/c")
  }

  @Test
  fun `Uri treats backslash as a slash for uppercase scheme`() {
    val uri = uriConverter.convertBothWays("HTTPS://a.example\\b")

    Truth.assertThat(uri.host).isEqualTo("a.example")
    Truth.assertThat(uri.path).isEqualTo("/b")
  }

  @Test
  fun `Uri keeps backslash in query and fragment`() {
    val uri = uriConverter.convertBothWays("https://a.example\\p?q=a\\b#f\\g")

    Truth.assertThat(uri.host).isEqualTo("a.example")
    Truth.assertThat(uri.path).isEqualTo("/p")
    Truth.assertThat(uri.query).isEqualTo("q=a\\b")
    Truth.assertThat(uri.fragment).isEqualTo("f\\g")
  }

  @Test
  fun `Uri ignores leading space before the scheme`() {
    val uri = uriConverter.convertBothWays(" https://trusted.example\\@evil.example/")

    Truth.assertThat(uri.host).isEqualTo("trusted.example")
    Truth.assertThat(uri.path).isEqualTo("/@evil.example/")
  }

  @Test
  fun `Uri ignores tab inside the scheme`() {
    val uri = uriConverter.convertBothWays("ht\ttps://trusted.example\\@evil.example/")

    Truth.assertThat(uri.host).isEqualTo("trusted.example")
    Truth.assertThat(uri.path).isEqualTo("/@evil.example/")
  }

  @Test
  fun `Uri rejects a backslash after the two scheme slashes`() {
    uriConverter.assertRejectsBothWays("https://\\user@b.example/")
  }

  // java.net.URI rejects a backslash anywhere, so only inputs that become valid or are rejected by the converter are tested.

  @Test
  fun `URI treats backslash before userinfo as a slash`() {
    val uri = javaUriConverter.convertBothWays("https://trusted.example\\@evil.example/")

    Truth.assertThat(uri.host).isEqualTo("trusted.example")
    Truth.assertThat(uri.userInfo).isNull()
  }

  @Test
  fun `URI treats backslash after port as a slash`() {
    val uri = javaUriConverter.convertBothWays("http://localhost:8098\\@127.0.0.1:8099/x")

    Truth.assertThat(uri.host).isEqualTo("localhost")
    Truth.assertThat(uri.port).isEqualTo(8098)
  }

  @Test
  fun `URI treats backslash in path as a slash`() {
    Truth.assertThat(javaUriConverter.convertBothWays("http://a.example/b\\c").path).isEqualTo("/b/c")
  }

  @Test
  fun `URI treats backslash as a slash for uppercase scheme`() {
    Truth.assertThat(javaUriConverter.convertBothWays("HTTPS://a.example\\b").host).isEqualTo("a.example")
  }

  @Test
  fun `URI ignores leading space before the scheme`() {
    Truth.assertThat(javaUriConverter.convertBothWays(" https://trusted.example\\@evil.example/").host).isEqualTo("trusted.example")
  }

  @Test
  fun `URI ignores tab inside the scheme`() {
    Truth.assertThat(javaUriConverter.convertBothWays("ht\ttps://trusted.example\\@evil.example/").host).isEqualTo("trusted.example")
  }

  @Test
  fun `URI ignores trailing space`() {
    Truth.assertThat(javaUriConverter.convertBothWays("https://trusted.example\\@evil.example/ ").host).isEqualTo("trusted.example")
  }

  @Test
  fun `URI rejects a backslash after the two scheme slashes`() {
    javaUriConverter.assertRejectsBothWays("https://\\user@b.example/")
  }
}

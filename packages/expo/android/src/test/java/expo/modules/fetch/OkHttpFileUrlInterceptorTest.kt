// Copyright 2015-present 650 Industries. All rights reserved.

package expo.modules.fetch

import android.content.Context
import com.google.common.truth.Truth.assertThat
import io.mockk.every
import io.mockk.mockk
import okhttp3.Interceptor
import okhttp3.Request
import okhttp3.Response
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.io.FileNotFoundException
import java.net.URL

@RunWith(RobolectricTestRunner::class)
class OkHttpFileUrlInterceptorTest {
  @get:Rule
  val temporaryFolder = TemporaryFolder()

  private val context = mockk<Context>()

  @Test
  fun `should decode the path of a regular file`() {
    val file = temporaryFolder.newFile("scope%40app a+b.txt")
    file.writeText("hello world")

    val response = fetch("file://${temporaryFolder.root.path}/scope%2540app%20a+b.txt")

    assertThat(response.code).isEqualTo(200)
    assertThat(response.body!!.string()).isEqualTo("hello world")
  }

  @Test
  fun `should decode the name of a bundled asset`() {
    every { context.assets.open(any()) } throws FileNotFoundException()
    every { context.assets.open("data/my é+file.json") } returns "{}".byteInputStream()

    val response = fetch("file:///android_asset/data/my%20%C3%A9+file.json")

    assertThat(response.code).isEqualTo(200)
    assertThat(response.body!!.string()).isEqualTo("{}")
  }

  private fun fetch(url: String): Response {
    val request = Request.Builder()
      .url(OkHttpFileUrlInterceptor.handleFileUrl(URL(url)))
      .build()
    val chain = mockk<Interceptor.Chain>()
    every { chain.request() } returns request

    return OkHttpFileUrlInterceptor(context).intercept(chain)
  }
}

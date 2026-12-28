// Copyright 2015-present 650 Industries. All rights reserved.

package expo.modules.fetch

import android.content.Context
import android.content.pm.ApplicationInfo
import com.google.common.truth.Truth.assertThat
import io.mockk.every
import io.mockk.mockk
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import org.junit.Assert.assertThrows
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.io.IOException
import java.net.URL

class OkHttpFileUrlInterceptorTest {
  @get:Rule
  val folder = TemporaryFolder()

  @Test
  fun `reads a file that the project can read`() {
    val file = folder.newFile("own.txt").apply { writeText("own") }

    fetch(file, readable = listOf(file)).use {
      assertThat(it.code).isEqualTo(200)
      assertThat(it.body?.string()).isEqualTo("own")
    }
  }

  @Test
  fun `fails for a file that the project cannot read`() {
    val file = folder.newFile("other.txt").apply { writeText("other") }

    val error = assertThrows(IOException::class.java) { fetch(file).close() }

    assertThat(error).hasMessageThat().contains("outside the directories that this project can access")
  }

  @Test
  fun `fails for a missing file that the project cannot read`() {
    val dataDirectory = folder.newFolder("data")
    val present = File(dataDirectory, "present.txt").apply { writeText("other") }
    val missing = File(dataDirectory, "missing.txt")

    val messages = listOf(present, missing).map { file ->
      val error = assertThrows(IOException::class.java) { fetch(file, dataDirectory = dataDirectory).close() }
      error.message?.replace(file.path, "")
    }

    assertThat(messages[0]).isEqualTo(messages[1])
  }

  @Test
  fun `returns 404 for a missing file that the project can read`() {
    val missing = File(folder.root, "missing.txt")

    fetch(missing, readable = listOf(missing), dataDirectory = folder.root).use {
      assertThat(it.code).isEqualTo(404)
    }
  }

  @Test
  fun `returns 404 for a missing file in a data directory that the app can read`() {
    fetch(File(folder.root, "missing.txt"), readable = listOf(folder.root), dataDirectory = folder.root).use {
      assertThat(it.code).isEqualTo(404)
    }
  }

  @Test
  fun `returns 404 for a missing file outside the data directory`() {
    fetch(File(folder.root, "missing.txt")).use {
      assertThat(it.code).isEqualTo(404)
    }
  }

  @Test
  fun `decodes the path of a file URL`() {
    for (name in listOf("with space.txt", "%40scope%2Fslug.txt", "100%.txt", "caf\u00e9.txt", "a+b.txt")) {
      val file = folder.newFile(name).apply { writeText(name) }

      fetch(file, readable = listOf(file)).use {
        assertThat(it.code).isEqualTo(200)
        assertThat(it.body?.string()).isEqualTo(name)
      }
    }
  }

  @Test
  fun `reads a file URL with a space that is not encoded`() {
    val file = folder.newFile("with space.txt").apply { writeText("own") }

    fetch(file, readable = listOf(file), url = URL("file://${file.path}")).use {
      assertThat(it.body?.string()).isEqualTo("own")
    }
  }

  @Test
  fun `does not handle hosts that start with the file host`() {
    val client = OkHttpClient.Builder()
      .addInterceptor(OkHttpFileUrlInterceptor(mockContext(folder.root)) { true })
      .addInterceptor { throw IOException("passed on") }
      .build()
    val request = Request.Builder().url("http://filesystem.local.example.test/a.txt").build()

    val error = assertThrows(IOException::class.java) { client.newCall(request).execute() }

    assertThat(error).hasMessageThat().isEqualTo("passed on")
  }

  private fun mockContext(dataDirectory: File) = mockk<Context> {
    every { applicationInfo } returns ApplicationInfo().apply { dataDir = dataDirectory.path }
  }

  private fun fetch(
    file: File,
    readable: List<File> = emptyList(),
    dataDirectory: File = File(folder.root, "app-data"),
    url: URL = file.toURI().toURL()
  ): Response {
    val readablePaths = readable.flatMap { listOf(it.path, it.canonicalPath) }
    val client = OkHttpClient.Builder()
      .addInterceptor(OkHttpFileUrlInterceptor(mockContext(dataDirectory)) { it in readablePaths })
      .build()
    val request = Request.Builder().url(OkHttpFileUrlInterceptor.handleFileUrl(url)).build()
    return client.newCall(request).execute()
  }
}

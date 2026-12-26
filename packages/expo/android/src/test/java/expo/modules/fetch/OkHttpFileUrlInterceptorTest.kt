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

  private fun fetch(
    file: File,
    readable: List<File> = emptyList(),
    dataDirectory: File = folder.newFolder("app-data")
  ): Response {
    val context = mockk<Context> {
      every { applicationInfo } returns ApplicationInfo().apply { dataDir = dataDirectory.path }
    }
    val readablePaths = readable.flatMap { listOf(it.path, it.canonicalPath) }
    val client = OkHttpClient.Builder()
      .addInterceptor(OkHttpFileUrlInterceptor(context) { it in readablePaths })
      .build()
    val request = Request.Builder().url(OkHttpFileUrlInterceptor.handleFileUrl(file.toURI().toURL())).build()
    return client.newCall(request).execute()
  }
}

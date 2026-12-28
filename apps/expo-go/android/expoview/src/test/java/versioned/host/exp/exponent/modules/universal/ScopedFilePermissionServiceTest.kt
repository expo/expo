package versioned.host.exp.exponent.modules.universal

import expo.modules.kotlin.services.FilePermissionService.Permission
import host.exp.exponent.TestApplication
import host.exp.exponent.kernel.ExperienceKey
import host.exp.exponent.utils.ScopedContext
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = TestApplication::class)
class ScopedFilePermissionServiceTest {
  private val context = RuntimeEnvironment.getApplication()
  private val scopedContext = ScopedContext(context, ExperienceKey("@test/own"))
  private val updates = File(context.applicationInfo.dataDir, "files/.expo-internal")
  private val ownAsset = File(updates, "own.db")
  private val otherAsset = File(updates, "other.db")
  private val service = ScopedFilePermissionService(scopedContext) { listOf(ownAsset) }

  @Before
  fun setUp() {
    updates.mkdirs()
    ownAsset.writeText("own")
    otherAsset.writeText("other")
  }

  private fun permissions(file: File): Set<Permission> = service.getPathPermissions(context, file.path)

  @Test
  fun `gives read access to the assets of the running update`() {
    assertEquals(setOf(Permission.READ), permissions(ownAsset))
  }

  @Test
  fun `denies the other files of the updates directory`() {
    assertEquals(emptySet<Permission>(), permissions(otherAsset))
    assertEquals(emptySet<Permission>(), permissions(updates))
  }

  @Test
  fun `gives full access to the project directories`() {
    assertEquals(setOf(Permission.READ, Permission.WRITE), permissions(File(scopedContext.filesDir, "a.txt")))
  }
}

package expo.modules.sqlite

import expo.modules.kotlin.services.FilePermissionService.Permission
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class DatabasePathPolicyTest {
  @get:Rule
  val tempFolder = TemporaryFolder()

  private lateinit var own: File
  private lateinit var other: File
  private lateinit var scoped: DatabasePathPolicy
  private lateinit var unscoped: DatabasePathPolicy

  @Before
  fun setUp() {
    own = tempFolder.newFolder("%40scope%2Fown")
    other = tempFolder.newFolder("%40scope%2Fother")
    val dataDir = tempFolder.root.canonicalPath
    scoped = DatabasePathPolicy(dataDir) { path ->
      if (File(path).canonicalPath.startsWith(own.canonicalPath)) {
        setOf(Permission.READ, Permission.WRITE)
      } else {
        emptySet()
      }
    }
    unscoped = DatabasePathPolicy(dataDir) { path ->
      if (File(path).exists()) {
        setOf(Permission.READ, Permission.WRITE)
      } else {
        emptySet()
      }
    }
  }

  @Test
  fun `a scoped policy allows only the directories of the project`() {
    val ownDatabase = File(own, "new/a.db")
    val otherDatabase = File(other, "a.db").apply { writeText("data") }

    assertTrue(scoped.canOpen(ownDatabase))
    assertTrue(scoped.canWrite(ownDatabase))
    assertFalse(scoped.canRead(otherDatabase))
    assertFalse(scoped.canOpen(otherDatabase))
    assertFalse(scoped.canWrite(otherDatabase))
    assertFalse(scoped.canOpen(File(own, "../${other.name}/a.db")))
  }

  @Test
  fun `a scoped policy does not open a read-only file that SQLite could change`() {
    val asset = File(other, "asset.db").apply { writeText("data") }
    val policy = DatabasePathPolicy(tempFolder.root.path) { path ->
      if (path == asset.path) {
        setOf(Permission.READ)
      } else {
        emptySet()
      }
    }

    assertTrue(policy.canRead(asset))
    assertFalse(policy.canOpen(asset))
    assertFalse(policy.canAttach(asset.path))
  }

  @Test
  fun `an unscoped policy allows a new database outside the files directory`() {
    assertTrue(unscoped.canOpen(File(tempFolder.root, "databases/new.db")))
    assertTrue(unscoped.canWrite(File(tempFolder.root, "databases/new.db")))
  }

  @Test
  fun `a scoped policy checks the file name of an attached database`() {
    assertTrue(scoped.canAttach(File(own, "a.db").path))
    assertTrue(scoped.canAttach(":memory:"))
    assertTrue(scoped.canAttach(""))
    assertFalse(scoped.canAttach(File(other, "a.db").path))
    assertFalse(scoped.canAttach("relative.db"))
  }

  @Test
  fun `a scoped policy denies an attached file name that SQLite cannot report`() {
    assertFalse(scoped.canAttach(null))
  }

  @Test
  fun `a plain path keeps its percent escapes`() {
    val path = File(own, "a.db").path

    assertEquals(File(path), scoped.resolveDatabaseFile(path, path.replace("%40", "@").replace("%2F", "/")))
  }

  @Test
  fun `a file URI is decoded`() {
    assertEquals(File("/data/My Dir/a.db"), scoped.resolveDatabaseFile("file:///data/My%20Dir/a.db", "/data/My Dir/a.db"))
  }

  @Test
  fun `a database saved under the decoded name still opens`() {
    val decoded = File(tempFolder.root, "my db.db").apply { writeText("data") }
    val path = File(tempFolder.root, "my%20db.db").path

    assertEquals(decoded, unscoped.resolveDatabaseFile(path, decoded.path))
    File(path).writeText("data")
    assertEquals(File(path), unscoped.resolveDatabaseFile(path, decoded.path))
  }

  @Test
  fun `the legacy file is not used when only the exact file is allowed`() {
    val decoded = File(tempFolder.root, "my db.db").apply { writeText("data") }
    val path = File(tempFolder.root, "my%20db.db").path

    assertEquals(File(path), unscoped.resolveDatabaseFile(path, decoded.path, useLegacyFile = false))
    assertEquals(decoded, unscoped.resolveDatabaseFile("file://$path", decoded.path, useLegacyFile = false))
  }

  @Test
  fun `a scoped policy does not fall back to a decoded path outside the project directories`() {
    val decoded = File(other, "a.db").apply { writeText("data") }
    val path = File(own, "a.db").path

    assertEquals(File(path), scoped.resolveDatabaseFile(path, decoded.path))
  }
}

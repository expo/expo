package expo.modules.ui.graphics

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Rect
import android.graphics.RenderNode
import android.graphics.drawable.BitmapDrawable
import android.util.Xml
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.vector.VectorGroup
import androidx.compose.ui.graphics.vector.VectorPath
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.IntSize
import androidx.test.core.app.ApplicationProvider
import com.google.common.truth.Truth.assertThat
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.async
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okhttp3.mockwebserver.SocketPolicy
import org.junit.After
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class ImageLoaderTest {

  private lateinit var context: Context
  private lateinit var okHttpClient: OkHttpClient
  private lateinit var loader: ImageLoader
  private lateinit var mockWebServer: MockWebServer

  @Before
  fun setup() {
    context = ApplicationProvider.getApplicationContext()
    okHttpClient = OkHttpClient.Builder().build()
    loader = ImageLoader(context, okHttpClient)
    mockWebServer = MockWebServer()
    mockWebServer.start()
  }

  @After
  fun tearDown() {
    mockWebServer.shutdown()
  }

  // ========== XML Parsing Tests ==========

  @Test
  fun `should parse simple material symbol xml to ImageVector`() {
    val xml = """
      <vector xmlns:android="http://schemas.android.com/apk/res/android"
          android:width="24dp"
          android:height="24dp"
          android:viewportWidth="960"
          android:viewportHeight="960">
        <path
            android:fillColor="#000000"
            android:pathData="M160,840L160,360L480,120L800,360L800,840L560,840L560,560L400,560L400,840L160,840Z"/>
      </vector>
    """.trimIndent()

    val imageVector = loader.parseXmlToImageVector(xml.toByteArray())

    assertThat(imageVector).isNotNull()
    assertThat(imageVector!!.defaultWidth.value).isWithin(0.01f).of(24f)
    assertThat(imageVector.defaultHeight.value).isWithin(0.01f).of(24f)
    assertThat(imageVector.viewportWidth).isWithin(0.01f).of(960f)
    assertThat(imageVector.viewportHeight).isWithin(0.01f).of(960f)
  }

  @Test
  fun `should parse xml with multiple paths`() {
    val xml = """
      <vector xmlns:android="http://schemas.android.com/apk/res/android"
          android:width="24dp"
          android:height="24dp"
          android:viewportWidth="24"
          android:viewportHeight="24">
        <path
            android:fillColor="#FF0000"
            android:pathData="M12,2L2,12h10V2z"/>
        <path
            android:fillColor="#00FF00"
            android:pathData="M12,12h10L12,22V12z"/>
      </vector>
    """.trimIndent()

    val imageVector = loader.parseXmlToImageVector(xml.toByteArray())

    assertThat(imageVector).isNotNull()
    assertThat(imageVector!!.viewportWidth).isWithin(0.01f).of(24f)
    assertThat(imageVector.viewportHeight).isWithin(0.01f).of(24f)
  }

  @Test
  fun `should handle xml with different dimension units`() {
    val xml = """
      <vector xmlns:android="http://schemas.android.com/apk/res/android"
          android:width="48dp"
          android:height="48dip"
          android:viewportWidth="100"
          android:viewportHeight="100">
        <path android:fillColor="#000000" android:pathData="M0,0L100,100"/>
      </vector>
    """.trimIndent()

    val imageVector = loader.parseXmlToImageVector(xml.toByteArray())

    assertThat(imageVector).isNotNull()
    assertThat(imageVector!!.defaultWidth.value).isWithin(0.01f).of(48f)
    assertThat(imageVector.defaultHeight.value).isWithin(0.01f).of(48f)
  }

  @Test
  fun `should return null for invalid xml`() {
    val invalidXml = "not xml content"

    val imageVector = loader.parseXmlToImageVector(invalidXml.toByteArray())

    assertThat(imageVector).isNull()
  }

  @Test
  fun `should return null for xml without vector element`() {
    val xml = """
      <svg xmlns="http://www.w3.org/2000/svg">
        <path d="M0,0L100,100"/>
      </svg>
    """.trimIndent()

    val imageVector = loader.parseXmlToImageVector(xml.toByteArray())

    assertThat(imageVector).isNull()
  }

  @Test
  fun `should handle empty path data gracefully`() {
    val xml = """
      <vector xmlns:android="http://schemas.android.com/apk/res/android"
          android:width="24dp"
          android:height="24dp"
          android:viewportWidth="24"
          android:viewportHeight="24">
        <path android:fillColor="#000000" android:pathData=""/>
      </vector>
    """.trimIndent()

    val imageVector = loader.parseXmlToImageVector(xml.toByteArray())

    assertThat(imageVector).isNotNull()
  }

  @Test
  fun `should preserve vector path fill types`() {
    val xml = """
      <vector xmlns:android="http://schemas.android.com/apk/res/android"
          android:width="24dp"
          android:height="24dp"
          android:viewportWidth="24"
          android:viewportHeight="24">
        <path
            android:fillColor="#000000"
            android:fillType="evenOdd"
            android:pathData="M0,0L24,0L24,24L0,24ZM6,6L6,18L18,18L18,6Z"/>
        <path
            android:fillColor="#000000"
            android:fillType="1"
            android:pathData="M0,0L24,0L24,24L0,24ZM6,6L6,18L18,18L18,6Z"/>
        <path
            android:fillColor="#000000"
            android:pathData="M0,0L24,24"/>
      </vector>
    """.trimIndent()

    val imageVector = loader.parseXmlToImageVector(xml.toByteArray())

    assertThat(imageVector).isNotNull()
    assertThat((imageVector!!.root[0] as VectorPath).pathFillType).isEqualTo(PathFillType.EvenOdd)
    assertThat((imageVector.root[1] as VectorPath).pathFillType).isEqualTo(PathFillType.EvenOdd)
    assertThat((imageVector.root[2] as VectorPath).pathFillType).isEqualTo(PathFillType.NonZero)
  }

  // ========== URI Loading Tests ==========

  @Test
  @Config(sdk = [29])
  @GraphicsMode(GraphicsMode.Mode.NATIVE)
  fun `large photos can be drawn on a hardware canvas`() = runBlocking {
    val file = File.createTempFile("photo", ".png", context.cacheDir)
    try {
      val photo = Bitmap.createBitmap(6000, 4800, Bitmap.Config.ARGB_8888)
      file.outputStream().use { photo.compress(Bitmap.CompressFormat.PNG, 100, it) }
      photo.recycle()

      val result = loader.loadFromUri(file.toURI().toString())

      assertThat(result.error).isNull()
      val bitmap = (result.drawable as BitmapDrawable).bitmap
      assertThat(bitmap.width).isEqualTo(3000)
      assertThat(bitmap.height).isEqualTo(2400)
      assertThat(result.sourceSize).isEqualTo(Size(6000f, 4800f))

      val node = RenderNode("thumbnail")
      val canvas = node.beginRecording(96, 96)
      try {
        canvas.drawBitmap(bitmap, null, Rect(0, 0, 96, 96), null)
      } finally {
        node.endRecording()
      }
    } finally {
      file.delete()
    }
  }

  @Test
  @Config(sdk = [29])
  @GraphicsMode(GraphicsMode.Mode.NATIVE)
  fun `should decode the same photo for different sizes and content scales`() = runBlocking {
    val file = File.createTempFile("photo", ".png", context.cacheDir)
    try {
      val photo = Bitmap.createBitmap(1024, 512, Bitmap.Config.ARGB_8888)
      file.outputStream().use { photo.compress(Bitmap.CompressFormat.PNG, 100, it) }
      photo.recycle()

      val uri = file.toURI().toString()
      val target = IntSize(96, 96)
      val fit = loader.loadFromUri(uri, target)
      val bitmap = (fit.drawable as BitmapDrawable).bitmap
      assertThat(bitmap.width).isEqualTo(128)
      assertThat(bitmap.height).isEqualTo(64)
      assertThat(fit.sourceSize).isEqualTo(Size(1024f, 512f))

      val crop = loader.loadFromUri(uri, target, ContentScale.Crop)
      val cropped = (crop.drawable as BitmapDrawable).bitmap
      assertThat(cropped.width).isEqualTo(256)
      assertThat(cropped.height).isEqualTo(128)

      val larger = loader.loadFromUri(uri, IntSize(512, 256))
      assertThat((larger.drawable as BitmapDrawable).bitmap.width).isEqualTo(512)
    } finally {
      file.delete()
    }
  }

  @Test
  fun `should return empty result for null uri`() = runBlocking {
    val result = loader.loadFromUri(null)

    assertThat(result.imageVector).isNull()
    assertThat(result.drawable).isNull()
  }

  @Test
  fun `should return empty result for empty uri`() = runBlocking {
    val result = loader.loadFromUri("")

    assertThat(result.imageVector).isNull()
    assertThat(result.drawable).isNull()
  }

  @Test
  fun `should load xml from http url`() = runBlocking {
    val xml = """
      <vector xmlns:android="http://schemas.android.com/apk/res/android"
          android:width="24dp"
          android:height="24dp"
          android:viewportWidth="24"
          android:viewportHeight="24">
        <path android:fillColor="#000000" android:pathData="M0,0L24,24"/>
      </vector>
    """.trimIndent()

    mockWebServer.enqueue(MockResponse().setBody(xml).setResponseCode(200))

    val result = loader.loadFromUri(mockWebServer.url("/icon.xml").toString())

    assertThat(result.imageVector).isNotNull()
    assertThat(result.drawable).isNull()
  }

  @Test
  fun `overlapping loads share a request even if the first caller leaves`() = runBlocking {
    val uri = mockWebServer.url("/shared.xml").toString()
    val respond = CountDownLatch(1)
    mockWebServer.dispatcher = object : Dispatcher() {
      override fun dispatch(request: RecordedRequest): MockResponse {
        respond.await(5, TimeUnit.SECONDS)
        return MockResponse().setBody(
          """<vector xmlns:android="http://schemas.android.com/apk/res/android"
            android:width="24dp" android:height="24dp"
            android:viewportWidth="24" android:viewportHeight="24">
            <path android:fillColor="#000000" android:pathData="M0,0L24,24"/>
          </vector>"""
        )
      }
    }

    val first = async(start = CoroutineStart.UNDISPATCHED) { loader.loadFromUri(uri) }
    assertThat(mockWebServer.takeRequest(5, TimeUnit.SECONDS)).isNotNull()
    val second = async(start = CoroutineStart.UNDISPATCHED) { loader.loadFromUri(uri) }
    val third = async(start = CoroutineStart.UNDISPATCHED) { loader.loadFromUri(uri) }
    first.cancelAndJoin()
    respond.countDown()

    val image = second.await().imageVector
    assertThat(image).isNotNull()
    assertThat(third.await().imageVector).isSameInstanceAs(image)
    assertThat(loader.loadFromUri(uri).imageVector).isSameInstanceAs(image)
    assertThat(mockWebServer.requestCount).isEqualTo(1)
  }

  @Test
  fun `only the last cancellation stops a shared download`() = runBlocking {
    val uri = mockWebServer.url("/pending.png").toString()
    mockWebServer.enqueue(MockResponse().setSocketPolicy(SocketPolicy.NO_RESPONSE))

    val first = async(start = CoroutineStart.UNDISPATCHED) { loader.loadFromUri(uri) }
    assertThat(mockWebServer.takeRequest(5, TimeUnit.SECONDS)).isNotNull()
    val call = okHttpClient.dispatcher.runningCalls().single()
    val second = async(start = CoroutineStart.UNDISPATCHED) { loader.loadFromUri(uri) }

    first.cancelAndJoin()
    assertThat(call.isCanceled()).isFalse()
    second.cancelAndJoin()
    assertThat(call.isCanceled()).isTrue()
  }

  @Test
  fun `should handle http download failure`() = runBlocking {
    mockWebServer.enqueue(MockResponse().setResponseCode(404))

    val result = loader.loadFromUri(mockWebServer.url("/notfound.xml").toString())

    assertThat(result.imageVector).isNull()
    assertThat(result.drawable).isNull()
  }

  @Test
  fun `should handle http server error`() = runBlocking {
    mockWebServer.enqueue(MockResponse().setResponseCode(500))

    val result = loader.loadFromUri(mockWebServer.url("/error.xml").toString())

    assertThat(result.imageVector).isNull()
    assertThat(result.drawable).isNull()
  }

  // ========== XML Detection Tests ==========

  @Test
  fun `should detect xml content`() {
    val xmlBytes = "<?xml version=\"1.0\"?><vector></vector>".toByteArray()
    val loader = ImageLoader(context, okHttpClient)

    // Use reflection to access private method for testing
    val method = ImageLoader::class.java.getDeclaredMethod("isXmlContent", ByteArray::class.java)
    method.isAccessible = true

    val result = method.invoke(loader, xmlBytes) as Boolean

    assertThat(result).isTrue()
  }

  @Test
  fun `should detect xml with bom`() {
    val bom = byteArrayOf(0xEF.toByte(), 0xBB.toByte(), 0xBF.toByte())
    val xmlContent = "<vector></vector>".toByteArray()
    val xmlBytes = bom + xmlContent

    val method = ImageLoader::class.java.getDeclaredMethod("isXmlContent", ByteArray::class.java)
    method.isAccessible = true

    val result = method.invoke(loader, xmlBytes) as Boolean

    assertThat(result).isTrue()
  }

  @Test
  fun `should not detect non-xml content`() {
    val pngHeader = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)

    val method = ImageLoader::class.java.getDeclaredMethod("isXmlContent", ByteArray::class.java)
    method.isAccessible = true

    val result = method.invoke(loader, pngHeader) as Boolean

    assertThat(result).isFalse()
  }

  @Test
  fun `should handle very small byte arrays`() {
    val tinyBytes = byteArrayOf(0x01, 0x02)

    val method = ImageLoader::class.java.getDeclaredMethod("isXmlContent", ByteArray::class.java)
    method.isAccessible = true

    val result = method.invoke(loader, tinyBytes) as Boolean

    assertThat(result).isFalse()
  }

  // ========== Color Parsing Tests ==========

  @Test
  fun `should parse hex colors`() {
    val xml = """
      <vector xmlns:android="http://schemas.android.com/apk/res/android"
          android:width="24dp"
          android:height="24dp"
          android:viewportWidth="24"
          android:viewportHeight="24">
        <path android:fillColor="#FF0000" android:pathData="M0,0L24,24"/>
        <path android:fillColor="#00FF00" android:pathData="M0,0L24,24"/>
        <path android:fillColor="#0000FF" android:pathData="M0,0L24,24"/>
      </vector>
    """.trimIndent()

    val imageVector = loader.parseXmlToImageVector(xml.toByteArray())

    assertThat(imageVector).isNotNull()
  }

  @Test
  fun `should handle theme color attributes`() {
    val xml = """
      <vector xmlns:android="http://schemas.android.com/apk/res/android"
          android:width="24dp"
          android:height="24dp"
          android:viewportWidth="24"
          android:viewportHeight="24">
        <path android:fillColor="?attr/colorControlNormal" android:pathData="M0,0L24,24"/>
      </vector>
    """.trimIndent()

    val imageVector = loader.parseXmlToImageVector(xml.toByteArray())

    assertThat(imageVector).isNotNull()
  }

  // ========== XmlPullParser Overload Tests ==========

  @Test
  fun `should parse ImageVector from XmlPullParser`() {
    val xml = """
      <vector xmlns:android="http://schemas.android.com/apk/res/android"
          android:width="24dp"
          android:height="24dp"
          android:viewportWidth="960"
          android:viewportHeight="960">
        <path
            android:fillColor="#000000"
            android:pathData="M160,840L160,360L480,120L800,360L800,840L560,840L560,560L400,560L400,840L160,840Z"/>
      </vector>
    """.trimIndent()

    val parser = Xml.newPullParser()
    parser.setInput(xml.byteInputStream(), "UTF-8")

    val imageVector = loader.parseXmlToImageVector(parser)

    assertThat(imageVector).isNotNull()
    assertThat(imageVector!!.defaultWidth.value).isWithin(0.01f).of(24f)
    assertThat(imageVector.viewportWidth).isWithin(0.01f).of(960f)
  }

  @Test
  fun `should return null from XmlPullParser without vector element`() {
    val xml = """
      <svg xmlns="http://www.w3.org/2000/svg">
        <path d="M0,0L100,100"/>
      </svg>
    """.trimIndent()

    val parser = Xml.newPullParser()
    parser.setInput(xml.byteInputStream(), "UTF-8")

    val imageVector = loader.parseXmlToImageVector(parser)

    assertThat(imageVector).isNull()
  }

  // ========== Resource URI Loading Tests ==========

  @Test
  fun `should return empty result for res uri with invalid resource id`() = runBlocking {
    val result = loader.loadFromUri("res:/notanumber")

    assertThat(result.imageVector).isNull()
    assertThat(result.drawable).isNull()
  }

  @Test
  fun `should return empty result for res uri with zero resource id`() = runBlocking {
    val result = loader.loadFromUri("res:/0")

    assertThat(result.imageVector).isNull()
    assertThat(result.drawable).isNull()
  }

  @Test
  fun `should return empty result for res uri with negative resource id`() = runBlocking {
    val result = loader.loadFromUri("res:/-1")

    assertThat(result.imageVector).isNull()
    assertThat(result.drawable).isNull()
  }

  @Test
  fun `should return empty result for res uri with nonexistent resource`() = runBlocking {
    val result = loader.loadFromUri("res:/99999999")

    assertThat(result.imageVector).isNull()
    assertThat(result.drawable).isNull()
  }

  @Test
  @Config(sdk = [29], qualifiers = "xxxhdpi")
  @GraphicsMode(GraphicsMode.Mode.NATIVE)
  fun `should account for density when downsampling a bitmap resource`() = runBlocking {
    // API 29 supplies this 32 dp icon up to xxhdpi, so decodeResource scales it to 128 px.
    val result = loader.loadFromUri("res:/${android.R.drawable.ic_menu_gallery}", IntSize(16, 16))

    val bitmap = (result.drawable as BitmapDrawable).bitmap
    assertThat(bitmap.width).isEqualTo(16)
    assertThat(bitmap.height).isEqualTo(16)
    assertThat(result.sourceSize).isEqualTo(Size(128f, 128f))
  }

  @Test
  fun `should keep group transforms of a vector drawable resource`() = runBlocking {
    val resourceId = context.resources.getIdentifier("test_grouped_vector", "drawable", context.packageName)
    assertThat(resourceId).isNotEqualTo(0)

    val result = loader.loadFromUri("res:/$resourceId")

    val root = result.imageVector!!.root
    assertThat(root.size).isEqualTo(1)
    assertThat(root[0]).isInstanceOf(VectorGroup::class.java)
    val group = root[0] as VectorGroup
    assertThat(group.translationX).isWithin(0.01f).of(4f)
    assertThat(group.translationY).isWithin(0.01f).of(2f)
    assertThat(group[0]).isInstanceOf(VectorPath::class.java)
  }

  // ========== Integration Tests ==========

  @Test
  fun `should handle complete material symbol workflow`() = runBlocking {
    val materialSymbolXml = """
      <vector xmlns:android="http://schemas.android.com/apk/res/android"
          android:width="24dp"
          android:height="24dp"
          android:viewportWidth="960"
          android:viewportHeight="960"
          android:tint="?attr/colorControlNormal">
        <path
            android:fillColor="@android:color/white"
            android:pathData="M480,880L80,480L480,80L880,480L480,880ZM480,784L784,480L480,176L176,480L480,784Z"/>
      </vector>
    """.trimIndent()

    mockWebServer.enqueue(MockResponse().setBody(materialSymbolXml).setResponseCode(200))

    val result = loader.loadFromUri(mockWebServer.url("/symbol.xml").toString())

    assertThat(result.imageVector).isNotNull()
    assertThat(result.imageVector!!.defaultWidth.value).isWithin(0.01f).of(24f)
    assertThat(result.imageVector.viewportWidth).isWithin(0.01f).of(960f)
  }
}

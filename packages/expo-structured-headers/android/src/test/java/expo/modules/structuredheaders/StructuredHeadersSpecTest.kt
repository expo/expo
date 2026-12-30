package expo.modules.structuredheaders

import org.apache.commons.codec.binary.Base32
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import javax.json.Json
import javax.json.JsonArray
import javax.json.JsonNumber
import javax.json.JsonObject
import javax.json.JsonString
import javax.json.JsonValue

@RunWith(Parameterized::class)
class StructuredHeadersSpecTest(
  @Suppress("unused") private val displayName: String,
  private val testCase: FixtureCase
) {
  data class FixtureCase(
    val name: String,
    val raw: List<String>,
    val headerType: String,
    val mustFail: Boolean,
    val canFail: Boolean,
    val expected: JsonValue?,
    val canonical: List<String>?
  )

  @Test
  fun runSpecificationCase() {
    if (testCase.mustFail) {
      try {
        val parsed = parse()
        fail("Expected failure for '${testCase.name}', got: ${serialize(parsed)}")
      } catch (_: StructuredHeadersException) {
        return
      }
    }

    val parsed = try {
      parse()
    } catch (ex: StructuredHeadersException) {
      if (testCase.canFail) {
        return
      }
      throw ex
    }

    val expected = testCase.expected ?: fail("Missing expected value for '${testCase.name}'")
    assertMatchesTopLevel(parsed, expected as JsonValue)

    val actualSerialized = serialize(parsed)
    val expectedSerialized = (testCase.canonical ?: testCase.raw).joinToString(", ")
    assertEquals("Canonical mismatch for '${testCase.name}'", expectedSerialized, actualSerialized)
  }

  private fun parse(): Any = when (testCase.headerType) {
    "item" -> StructuredHeaders.parseItem(testCase.raw)
    "list" -> StructuredHeaders.parseList(testCase.raw)
    "dictionary" -> StructuredHeaders.parseDictionary(testCase.raw)
    else -> error("Unknown header_type: ${testCase.headerType}")
  }

  private fun serialize(parsed: Any): String = when (parsed) {
    is StructuredItem -> StructuredHeaders.serialize(parsed)
    is StructuredList -> StructuredHeaders.serialize(parsed)
    is StructuredDictionary -> StructuredHeaders.serialize(parsed)
    else -> error("Unexpected parsed type: ${parsed::class}")
  }

  private fun assertMatchesTopLevel(parsed: Any, expected: JsonValue) {
    when (parsed) {
      is StructuredItem -> assertItem(parsed, expected)
      is StructuredList -> {
        val array = expected as JsonArray
        assertEquals("List size mismatch", array.size, parsed.size)
        for (i in 0 until array.size) {
          assertMember(parsed[i], array[i])
        }
      }
      is StructuredDictionary -> {
        val array = expected as JsonArray
        assertEquals("Dictionary size mismatch", array.size, parsed.size)
        val entries = parsed.entries.toList()
        for (i in 0 until array.size) {
          val pair = array.getJsonArray(i)
          assertEquals(2, pair.size)
          assertEquals(pair.getString(0), entries[i].key)
          assertMember(entries[i].value, pair[1])
        }
      }
      else -> fail("Unexpected top-level type: ${parsed::class}")
    }
  }

  private fun assertMember(member: ListMember, expected: JsonValue) {
    val tuple = expected as JsonArray
    assertEquals(2, tuple.size)
    when (member) {
      is StructuredItem -> {
        assertBareItem(member.value, tuple[0])
        assertParameters(member.parameters, tuple.getJsonArray(1))
      }
      is InnerList -> {
        val expectedItems = tuple.getJsonArray(0)
        assertEquals("InnerList size mismatch", expectedItems.size, member.items.size)
        for (i in 0 until expectedItems.size) {
          assertItem(member.items[i], expectedItems[i])
        }
        assertParameters(member.parameters, tuple.getJsonArray(1))
      }
    }
  }

  private fun assertItem(item: StructuredItem, expected: JsonValue) {
    val tuple = expected as JsonArray
    assertEquals(2, tuple.size)
    assertBareItem(item.value, tuple[0])
    assertParameters(item.parameters, tuple.getJsonArray(1))
  }

  private fun assertParameters(parameters: StructuredParameters, expected: JsonArray) {
    assertEquals("Parameters size mismatch", expected.size, parameters.size)
    val entries = parameters.entries.toList()
    for (i in 0 until expected.size) {
      val pair = expected.getJsonArray(i)
      assertEquals(2, pair.size)
      assertEquals(pair.getString(0), entries[i].key)
      assertBareItem(entries[i].value, pair[1])
    }
  }

  private fun assertBareItem(bareItem: BareItem, expected: JsonValue) {
    when (expected) {
      is JsonObject -> {
        when (val type = expected.getString("__type")) {
          "token" -> assertEquals(BareItem.Token(expected.getString("value")), bareItem)
          "binary" -> {
            assertTrue("Expected ByteSequence, got $bareItem", bareItem is BareItem.ByteSequence)
            val expectedBytes = Base32().decode(expected.getString("value"))
            assertArrayEquals(expectedBytes, (bareItem as BareItem.ByteSequence).value)
          }
          else -> fail("Unsupported fixture __type: $type")
        }
      }
      is JsonString -> assertEquals(BareItem.String(expected.string), bareItem)
      is JsonNumber -> {
        if (expected.isIntegral) {
          assertTrue("Expected Integer, got $bareItem", bareItem is BareItem.Integer)
          assertEquals(expected.longValueExact(), (bareItem as BareItem.Integer).value)
        } else {
          assertTrue("Expected Decimal, got $bareItem", bareItem is BareItem.Decimal)
          assertEquals(expected.bigDecimalValue().toDouble(), (bareItem as BareItem.Decimal).value.toDouble(), 1e-9)
        }
      }
      else -> when (expected) {
        JsonValue.TRUE -> assertEquals(BareItem.Boolean(true), bareItem)
        JsonValue.FALSE -> assertEquals(BareItem.Boolean(false), bareItem)
        else -> fail("Unexpected expected JSON value: $expected")
      }
    }
  }

  companion object {
    private val FIXTURES = listOf(
      "binary.json",
      "boolean.json",
      "dictionary.json",
      "examples.json",
      "item.json",
      "key-generated.json",
      "large-generated.json",
      "list.json",
      "listlist.json",
      "number.json",
      "number-generated.json",
      "param-dict.json",
      "param-list.json",
      "param-listlist.json",
      "string.json",
      "string-generated.json",
      "token.json",
      "token-generated.json"
    )

    @JvmStatic
    @Parameterized.Parameters(name = "{0}")
    fun parameters(): Collection<Array<Any>> {
      val result = ArrayList<Array<Any>>()
      for (filename in FIXTURES) {
        val basename = filename.removeSuffix(".json")
        val stream = requireNotNull(StructuredHeadersSpecTest::class.java.classLoader?.getResourceAsStream(filename)) {
          "Missing test fixture: $filename"
        }
        stream.use { input ->
          val array = Json.createReader(input).readArray()
          for (entry in array) {
            val obj = entry as JsonObject
            val raw = obj.getJsonArray("raw").map { (it as JsonString).string }
            val canonical = if (obj.containsKey("canonical")) {
              obj.getJsonArray("canonical").map { (it as JsonString).string }
            } else {
              null
            }
            val fixture = FixtureCase(
              name = obj.getString("name"),
              raw = raw,
              headerType = obj.getString("header_type"),
              mustFail = obj.getBoolean("must_fail", false),
              canFail = obj.getBoolean("can_fail", false),
              expected = obj["expected"],
              canonical = canonical
            )
            result.add(arrayOf("$basename: ${fixture.name}", fixture))
          }
        }
      }
      return result
    }
  }
}

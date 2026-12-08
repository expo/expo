package expo.modules.structuredheaders

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.math.BigDecimal
import java.math.BigInteger

class StructuredHeadersTest {
  @Test
  fun serializesDecimalsPreservingLeadingFractionalZeros() {
    val cases = listOf(
      0L to "0.0",
      50L to "0.05",
      5L to "0.005",
      1020L to "1.02",
      -1L to "-0.001",
      -50L to "-0.05",
      500L to "0.5",
      1230L to "1.23",
      999_999_999_999_999L to "999999999999.999",
      -999_999_999_999_999L to "-999999999999.999"
    )
    for ((scaled, expected) in cases) {
      val decimal = StructuredDecimal.ofScaled(scaled)
      assertEquals(expected, StructuredItem.decimal(decimal).serialize())
    }
  }

  @Test
  fun roundsDecimalsUsingHalfToEvenAndRejectsOverflow() {
    assertEquals(1000L, StructuredDecimal.of(BigDecimal("1.0005")).scaledValue)
    assertEquals(1002L, StructuredDecimal.of(BigDecimal("1.0015")).scaledValue)
    assertEquals(1001L, StructuredDecimal.of(BigDecimal("1.0009")).scaledValue)
    assertEquals(1000L, StructuredDecimal.of(1.0005).scaledValue)
    assertEquals(1002L, StructuredDecimal.of(1.0015).scaledValue)
    assertEquals(2000L, StructuredDecimal.of(2.0005).scaledValue)
    assertEquals(2002L, StructuredDecimal.of(2.0015).scaledValue)
    assertEquals(0L, StructuredDecimal.of(-0.0).scaledValue)
    assertEquals(0L, StructuredDecimal.of(1e-200).scaledValue)

    assertThrowsHeadersException { StructuredDecimal.of(BigDecimal("10000000000000000000")) }
    assertThrowsHeadersException { StructuredDecimal.of(BigDecimal("-1000000000000.0")) }
    assertThrowsHeadersException { StructuredDecimal.of(BigDecimal(BigInteger.ONE, Int.MIN_VALUE)) }
    assertThrowsHeadersException { StructuredDecimal.of(BigDecimal(BigInteger.ONE, -1_000_000_000)) }
    assertEquals(0L, StructuredDecimal.of(BigDecimal(BigInteger.ONE, Int.MAX_VALUE)).scaledValue)
    assertThrowsHeadersException { StructuredDecimal.of(Double.NaN) }
    assertThrowsHeadersException { StructuredDecimal.of(Double.POSITIVE_INFINITY) }
    assertThrowsHeadersException { StructuredDecimal.of(1e15) }
    assertThrowsHeadersException { StructuredDecimal.ofScaled(1_000_000_000_000_000L) }
  }

  @Test
  fun serializesLongByteSequencesWithoutNewlinesAndDefensivelyCopies() {
    val payload = ByteArray(120) { 0xAB.toByte() }
    val item = StructuredItem.byteSequence(payload)
    payload[0] = 0x00

    val serialized = item.serialize()
    assertFalse("Must not contain LF", serialized.contains('\n'))
    assertFalse("Must not contain CR", serialized.contains('\r'))

    val reparsed = StructuredHeaders.parseItem(serialized)
    val expected = ByteArray(120) { 0xAB.toByte() }
    assertArrayEquals(expected, reparsed.bytesValue)

    val returnedBytes = item.bytesValue!!
    returnedBytes[0] = 0x00
    assertArrayEquals(expected, item.bytesValue)
  }

  @Test
  fun clearsExistingParametersWhenWithParametersEmptyIsCalled() {
    val item = StructuredItem.string("a", StructuredParameters("foo" to BareItem.Integer(1)))
    val cleared = item.withParameters(StructuredParameters.EMPTY)
    assertTrue(cleared.parameters.isEmpty())
    assertEquals("\"a\"", cleared.serialize())

    val inner = InnerList(listOf(item), StructuredParameters("bar" to BareItem.Boolean(true)))
    val clearedInner = inner.withParameters(StructuredParameters.EMPTY)
    assertTrue(clearedInner.parameters.isEmpty())
  }

  @Test
  fun trimsLeadingAndTrailingSpacesOnAllParseMethods() {
    assertEquals(listOf(StructuredItem.integer(1), StructuredItem.integer(2)), StructuredHeaders.parseList("  1, 2  ").members)
    assertEquals(StructuredItem.integer(1), StructuredHeaders.parseDictionary("  a=1  ")["a"])
    assertEquals(StructuredItem.integer(1), StructuredHeaders.parseItem("  1  "))
  }

  @Test
  fun distinguishesStringsFromTokens() {
    val dict = StructuredHeaders.parseDictionary("a=\"hello\", b=hello")
    assertEquals("hello", dict["a"]?.asItem()?.stringValue)
    assertNull(dict["a"]?.asItem()?.tokenValue)
    assertEquals("hello", dict["b"]?.asItem()?.tokenValue)
    assertNull(dict["b"]?.asItem()?.stringValue)
  }

  @Test
  fun preservesOrderAndOverwritesDuplicateKeysInPlace() {
    val dict = StructuredHeaders.parseDictionary("a=1, b=2, a=3;x=1;y=2;x=9")
    assertEquals(listOf("a", "b"), dict.keys.toList())
    assertEquals(3L, dict["a"]?.asItem()?.intValue)
    assertEquals(listOf("x", "y"), dict["a"]?.parameters?.keys?.toList())
    assertEquals(9L, dict["a"]?.parameters?.get("x")?.intValue)
    assertEquals("a=3;x=9;y=2, b=2", dict.serialize())
  }

  @Test
  fun acceptsUnpaddedBase64ByteSequencesPerRfc8941() {
    val decoded = StructuredHeaders.parseItem(":aGVsbG8:")
    assertArrayEquals("hello".toByteArray(), decoded.bytesValue)
    assertEquals(":aGVsbG8=:", decoded.serialize())
    assertArrayEquals("a".toByteArray(), StructuredHeaders.parseItem(":YQ:").bytesValue)
    assertArrayEquals("ab".toByteArray(), StructuredHeaders.parseItem(":YWI:").bytesValue)
  }

  @Test
  fun rejectsInvalidKeysStringsTokensBase64AndSplitLines() {
    for (badKey in listOf("", "Hello", "hell&o", "1abc", "-abc")) {
      assertThrowsHeadersException { StructuredDictionary(badKey to StructuredItem.string("ok")).serialize() }
    }
    for (badString in listOf("\n", "\u0000", "\u007F", "\u0080")) {
      assertThrowsHeadersException { StructuredItem.string(badString).serialize() }
    }
    for (badToken in listOf("", "123", ".x", "a(b)")) {
      assertThrowsHeadersException { StructuredItem.token(badToken).serialize() }
    }
    for (badBase64 in listOf(":a:", ":a=a=:", ":====:", ":========:", ":aGVsbG8==:", ":AA=A:", ":AAA==:", ":A===:", ":AA=:")) {
      assertThrowsHeadersException { StructuredHeaders.parseItem(badBase64) }
    }
    assertThrowsHeadersException { StructuredHeaders.parseList(listOf("\"hello", "world\"")) }
    assertThrowsHeadersException { StructuredHeaders.parseDictionary(emptyList()) }
  }

  @Test
  fun providesDiagnosticsOnParseErrors() {
    try {
      StructuredHeaders.parseDictionary("a=1, B=2")
      fail("Expected parse failure")
    } catch (ex: StructuredHeadersException) {
      assertEquals(5, ex.position)
      assertTrue(ex.diagnostics.contains("^ "))
    }

    val cases = listOf(
      Triple(listOf("\u0080"), "item", 0),
      Triple(listOf("   \u0080"), "item", 3),
      Triple(listOf("-a"), "item", 1),
      Triple(listOf("1234567890123.2"), "item", 13),
      Triple(listOf("12345678901234567"), "item", 15),
      Triple(listOf("123456789012.5556"), "item", 16),
      Triple(listOf("123456789012."), "item", 13),
      Triple(listOf("0.1234"), "item", 5),
      Triple(listOf("\"foo", "bar\""), "item", 4),
      Triple(listOf("\"\\"), "item", 2),
      Triple(listOf("\"\\a\""), "item", 2),
      Triple(listOf("\"\u007f\""), "item", 1),
      Triple(listOf("\"incomplete"), "item", 11),
      Triple(listOf(":empty"), "item", 6),
      Triple(listOf(":em pty:"), "item", 3),
      Triple(listOf(":empty:"), "item", 1),
      Triple(listOf("?"), "item", 1),
      Triple(listOf("??"), "item", 1),
      Triple(listOf("1;"), "item", 2),
      Triple(listOf("1;_"), "item", 2),
      Triple(listOf("<uri>"), "item", 0),
      Triple(listOf("1 2"), "list", 2),
      Triple(listOf("1, 2,"), "list", 5),
      Triple(listOf("(1 2"), "list", 4),
      Triple(listOf("(1 2#"), "list", 4),
      Triple(listOf("a b"), "dictionary", 2),
      Triple(listOf("a,b,"), "dictionary", 4)
    )
    for ((lines, type, expectedPosition) in cases) {
      try {
        when (type) {
          "item" -> StructuredHeaders.parseItem(lines)
          "list" -> StructuredHeaders.parseList(lines)
          "dictionary" -> StructuredHeaders.parseDictionary(lines)
        }
        fail("Expected parse failure for $lines")
      } catch (ex: StructuredHeadersException) {
        assertEquals("Wrong error position for $lines (${ex.message})", expectedPosition, ex.position)
      }
    }
  }

  @Test
  fun defensivelyCopiesCollectionsAndComparesOrder() {
    val mutableMap = linkedMapOf<String, ListMember>("a" to StructuredItem.integer(1))
    val dict = StructuredDictionary(mutableMap)
    mutableMap["b"] = StructuredItem.integer(2)
    assertEquals(1, dict.size)

    val mutableList = mutableListOf<ListMember>(StructuredItem.integer(1))
    val list = StructuredList(mutableList)
    mutableList.add(StructuredItem.integer(2))
    assertEquals(1, list.size)

    val plainMap = mapOf<String, ListMember>("a" to StructuredItem.integer(1))
    assertEquals(plainMap, dict.toMap())

    val ab = StructuredHeaders.parseDictionary("a=1, b=2")
    val ab2 = StructuredHeaders.parseDictionary("a=1, b=2")
    val ba = StructuredHeaders.parseDictionary("b=2, a=1")
    assertEquals(ab, ab2)
    assertEquals(ab.hashCode(), ab2.hashCode())
    assertNotEquals(ab, ba)

    val p1 = StructuredParameters("x" to BareItem.Integer(1), "y" to BareItem.Integer(2))
    val p2 = StructuredParameters("x" to BareItem.Integer(1), "y" to BareItem.Integer(2))
    val p3 = StructuredParameters("y" to BareItem.Integer(2), "x" to BareItem.Integer(1))
    assertEquals(p1, p2)
    assertEquals(p1.hashCode(), p2.hashCode())
    assertNotEquals(p1, p3)

    val plainList = listOf<ListMember>(StructuredItem.integer(1))
    assertEquals(plainList, list)
    assertEquals(list, plainList)
    assertEquals(plainList.hashCode(), list.hashCode())
  }

  @Test
  fun compatShimSupportsExpoUpdatesCallSites() {
    val parsed = Parser("sig=\"abc\", keyid=\"root\", num=47.5, flag=?1").parseDictionary().get()
    assertEquals("abc", (parsed["sig"] as StringItem).get())
    assertEquals(BigDecimal("47.500"), (parsed["num"] as NumberItem<*>).get())
    assertEquals(true, (parsed["flag"] as BooleanItem).get())

    val serializedDict = Dictionary.valueOf(
      mapOf(
        "sig" to BooleanItem.valueOf(true),
        "keyid" to StringItem.valueOf("root")
      )
    ).serialize()
    assertEquals("sig, keyid=\"root\"", serializedDict)

    val serializedList = OuterList.valueOf(listOf(StringItem.valueOf("a"), StringItem.valueOf("b"))).serialize()
    assertEquals("\"a\", \"b\"", serializedList)
  }

  @Test
  fun supportsKotlinDslBuilders() {
    val dict = structuredDictionary {
      "sig" to true
      "keyid" to "root"
      "count" to 42
      "nested".innerList {
        add(1)
        add("two")
      }
    }
    assertEquals("sig, keyid=\"root\", count=42, nested=(1 \"two\")", dict.serialize())

    val list = structuredList {
      add("10")
      add("20")
      innerList {
        add(1)
        add("two")
      }
    }
    assertEquals("\"10\", \"20\", (1 \"two\")", list.serialize())

    val params = structuredParameters {
      "a" to 1
      "flag" to true
    }
    assertEquals("foo;a=1;flag", StructuredItem.token("foo", params).serialize())
  }

  private fun assertThrowsHeadersException(block: () -> Unit) {
    try {
      block()
      fail("Expected StructuredHeadersException")
    } catch (_: StructuredHeadersException) {
      // expected
    }
  }
}

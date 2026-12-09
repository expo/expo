package expo.modules.structuredheaders

import kotlin.io.encoding.Base64

internal class StructuredHeadersParser private constructor(
  private val input: String,
  private val lineBoundaries: Set<Int>
) {
  private var position: Int = 0

  fun parseItem(): StructuredItem {
    skipSpaces()
    val item = parseItemInternal()
    skipSpaces()
    ensureEnd()
    return item
  }

  fun parseList(): StructuredList {
    skipSpaces()
    val list = parseListInternal()
    skipSpaces()
    ensureEnd()
    return list
  }

  fun parseDictionary(): StructuredDictionary {
    skipSpaces()
    val dictionary = parseDictionaryInternal()
    skipSpaces()
    ensureEnd()
    return dictionary
  }

  private fun ensureEnd() {
    if (hasRemaining) {
      throw fail("Unexpected trailing characters")
    }
  }

  private fun parseListInternal(): StructuredList {
    val members = buildList {
      while (hasRemaining) {
        add(parseItemOrInnerList())
        skipOWS()
        if (!hasRemaining) {
          break
        }
        if (consume() != ',') {
          throw fail("Expected ',' in list", position - 1)
        }
        skipOWS()
        if (!hasRemaining) {
          throw fail("List cannot have a trailing comma")
        }
      }
    }
    return StructuredList(members)
  }

  private fun parseItemOrInnerList(): ListMember =
    if (peek() == '(') {
      parseInnerList()
    } else {
      parseItemInternal()
    }

  private fun parseInnerList(): InnerList {
    if (!hasRemaining || consume() != '(') {
      throw fail("Inner list must start with '('")
    }
    val items = mutableListOf<StructuredItem>()
    while (hasRemaining) {
      skipSpaces()
      if (peek() == ')') {
        position++
        val parameters = parseParameters()
        return InnerList(items, parameters)
      }
      items.add(parseItemInternal())
      val next = peek()
      if (next != ' ' && next != ')') {
        throw fail("Expected SP or ')' after inner list item")
      }
    }
    throw fail("Inner list must end with ')'")
  }

  private fun parseDictionaryInternal(): StructuredDictionary {
    val map = buildMap {
      while (hasRemaining) {
        val key = parseKey()
        val member: ListMember = if (peek() == '=') {
          position++
          parseItemOrInnerList()
        } else {
          val parameters = parseParameters()
          StructuredItem(BareItem.Boolean(true), parameters)
        }
        put(key, member)
        skipOWS()
        if (!hasRemaining) {
          break
        }
        if (consume() != ',') {
          throw fail("Expected ',' in dictionary", position - 1)
        }
        skipOWS()
        if (!hasRemaining) {
          throw fail("Dictionary cannot have a trailing comma")
        }
      }
    }
    return StructuredDictionary.fromBuilt(map)
  }

  private fun parseItemInternal(): StructuredItem {
    val bareItem = parseBareItem()
    val parameters = parseParameters()
    return StructuredItem(bareItem, parameters)
  }

  private fun parseBareItem(): BareItem {
    val first = peek() ?: throw fail("Expected bare item")
    return when {
      first.isRFC8941Digit || first == '-' -> parseNumber()
      first == '"' -> BareItem.String(parseString())
      first.isRFC8941Alpha || first == '*' -> BareItem.Token(parseToken())
      first == ':' -> BareItem.ByteSequence(parseByteSequence())
      first == '?' -> BareItem.Boolean(parseBoolean())
      else -> throw fail("Unrecognized bare item start: '$first'")
    }
  }

  private fun parseParameters(): StructuredParameters {
    if (peek() != ';') {
      return StructuredParameters.EMPTY
    }
    val map = buildMap {
      while (peek() == ';') {
        position++
        skipSpaces()
        val key = parseKey()
        val value: BareItem = if (peek() == '=') {
          position++
          parseBareItem()
        } else {
          BareItem.Boolean(true)
        }
        put(key, value)
      }
    }
    return StructuredParameters.fromBuilt(map)
  }

  private fun parseKey(): String {
    val first = peek()
    if (first == null || (!first.isRFC8941LowercaseAlpha && first != '*')) {
      throw fail("Key must begin with a lowercase letter or '*'")
    }
    val start = position
    position++
    while (hasRemaining && input[position].isRFC8941KeyChar) {
      position++
    }
    return input.substring(start, position)
  }

  private fun parseNumber(): BareItem {
    var sign = 1L
    if (peek() == '-') {
      sign = -1L
      position++
    }
    val first = peek()
    if (first == null || !first.isRFC8941Digit) {
      throw fail("Number must begin with a digit")
    }

    var isDecimal = false
    var integerDigits = 0
    var fractionalDigits = 0
    var integerPart = 0L
    var fractionalPart = 0L

    while (hasRemaining) {
      val next = input[position]
      if (next.isRFC8941Digit) {
        val digit = (next - '0').toLong()
        if (!isDecimal) {
          integerDigits++
          if (integerDigits > 15) {
            throw fail("Integer cannot have more than 15 digits")
          }
          integerPart = integerPart * 10L + digit
        } else {
          fractionalDigits++
          if (fractionalDigits > 3) {
            throw fail("Decimal cannot have more than 3 fractional digits")
          }
          if (integerDigits + 1 + fractionalDigits > 16) {
            throw fail("Decimal cannot have more than 16 characters")
          }
          fractionalPart = fractionalPart * 10L + digit
        }
        position++
      } else if (!isDecimal && next == '.') {
        if (integerDigits > 12) {
          throw fail("Decimal cannot have more than 12 integer digits")
        }
        isDecimal = true
        position++
      } else {
        break
      }
    }

    if (!isDecimal) {
      return BareItem.Integer(integerPart * sign)
    }
    if (fractionalDigits < 1) {
      throw fail("Decimal cannot end with '.'")
    }
    val multiplier = when (fractionalDigits) {
      1 -> 100L
      2 -> 10L
      else -> 1L
    }
    val scaled = (integerPart * 1000L + fractionalPart * multiplier) * sign
    return BareItem.Decimal(StructuredDecimal.unchecked(scaled))
  }

  private fun parseString(): String {
    if (!hasRemaining || consume() != '"') {
      throw fail("String must begin with '\"'")
    }
    val sb = StringBuilder()
    while (hasRemaining) {
      if (lineBoundaries.isNotEmpty() && position in lineBoundaries) {
        throw fail("String crosses field line boundary")
      }
      val next = consume()
      when {
        next == '\\' -> {
          if (!hasRemaining) {
            throw fail("String cannot end with '\\'")
          }
          val escaped = consume()
          if (escaped != '"' && escaped != '\\') {
            throw fail("Invalid escape sequence in string", position - 1)
          }
          sb.append(escaped)
        }
        next == '"' -> return sb.toString()
        !next.isRFC8941PrintableAscii -> throw fail("Invalid character in string", position - 1)
        else -> sb.append(next)
      }
    }
    throw fail("String must have a closing '\"'")
  }

  private fun parseToken(): String {
    val first = peek()
    if (first == null || (!first.isRFC8941Alpha && first != '*')) {
      throw fail("Token must begin with an alphabetic character or '*'")
    }
    val start = position
    position++
    while (hasRemaining && input[position].isRFC8941TokenChar) {
      position++
    }
    return input.substring(start, position)
  }

  private fun parseByteSequence(): ByteArray {
    if (!hasRemaining || consume() != ':') {
      throw fail("Byte sequence must begin with ':'")
    }
    val contentStart = position
    var paddingCount = 0
    while (hasRemaining) {
      val next = consume()
      if (next == ':') {
        val contentEnd = position - 1
        val length = contentEnd - contentStart
        val base64 = if (paddingCount > 0) {
          if (length % 4 != 0 || paddingCount > 2) {
            throw StructuredHeadersException("Invalid base64 byte sequence", input, contentStart)
          }
          input.substring(contentStart, contentEnd)
        } else {
          when (length % 4) {
            0 -> input.substring(contentStart, contentEnd)
            2 -> input.substring(contentStart, contentEnd) + "=="
            3 -> input.substring(contentStart, contentEnd) + "="
            else -> throw StructuredHeadersException("Invalid base64 byte sequence", input, contentStart)
          }
        }
        return try {
          Base64.decode(base64)
        } catch (ex: IllegalArgumentException) {
          throw StructuredHeadersException("Invalid base64 byte sequence", input, contentStart, ex)
        }
      }
      if (!next.isRFC8941Base64Char) {
        throw fail("Byte sequence can only contain valid base64 characters", position - 1)
      }
      if (next == '=') {
        paddingCount++
      } else if (paddingCount > 0) {
        throw StructuredHeadersException("Invalid base64 byte sequence", input, position - 1)
      }
    }
    throw fail("Byte sequence must have a closing ':'")
  }

  private fun parseBoolean(): Boolean {
    if (!hasRemaining || consume() != '?') {
      throw fail("Boolean must begin with '?'")
    }
    return when (peek()) {
      '1' -> {
        position++
        true
      }
      '0' -> {
        position++
        false
      }
      null -> throw fail("Incomplete boolean value")
      else -> throw fail("Invalid boolean value")
    }
  }

  private val hasRemaining: Boolean
    get() = position < input.length

  private fun peek(): Char? = if (hasRemaining) {
    input[position]
  } else {
    null
  }

  private fun consume(): Char = input[position++]

  private fun skipSpaces() {
    while (hasRemaining && input[position] == ' ') {
      position++
    }
  }

  private fun skipOWS() {
    while (hasRemaining && (input[position] == ' ' || input[position] == '\t')) {
      position++
    }
  }

  private fun fail(message: String, at: Int = position): StructuredHeadersException =
    StructuredHeadersException(message, input, at)

  companion object {
    fun of(raw: String): StructuredHeadersParser {
      validateAscii(raw)
      return StructuredHeadersParser(raw, emptySet())
    }

    fun of(fieldLines: Iterable<String>): StructuredHeadersParser {
      val iterator = fieldLines.iterator()
      if (!iterator.hasNext()) {
        throw StructuredHeadersException("Empty field lines", "", 0)
      }
      val first = iterator.next()
      if (!iterator.hasNext()) {
        return of(first)
      }
      val sb = StringBuilder()
      val boundaries = mutableSetOf<Int>()
      validateAscii(first)
      sb.append(first)
      while (iterator.hasNext()) {
        boundaries.add(sb.length)
        sb.append(',')
        val line = iterator.next()
        validateAscii(line)
        sb.append(line)
      }
      return StructuredHeadersParser(sb.toString(), boundaries)
    }

    private fun validateAscii(value: String) {
      for (i in value.indices) {
        val code = value[i].code
        if (code > 0x7F) {
          val hex = code.toString(16).padStart(4, '0')
          throw StructuredHeadersException(
            "Invalid character 0x$hex at position $i",
            value,
            i
          )
        }
      }
    }
  }
}

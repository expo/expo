package expo.modules.structuredheaders

import java.math.BigDecimal

// Temporary compatibility shims for expo-updates until PR 3 migrates its Kotlin call sites.
typealias ParseException = StructuredHeadersException

interface LegacyItem<T> {
  fun get(): T
  fun toMember(): ListMember
}

class StringItem private constructor(private val item: StructuredItem) : LegacyItem<String> {
  override fun get(): String = item.stringValue!!
  override fun toMember(): ListMember = item

  companion object {
    fun valueOf(value: String): StringItem {
      RFC8941.validateString(value)
      return StringItem(StructuredItem.string(value))
    }
  }
}

class BooleanItem private constructor(private val item: StructuredItem) : LegacyItem<Boolean> {
  override fun get(): Boolean = item.boolValue!!
  override fun toMember(): ListMember = item

  companion object {
    fun valueOf(value: Boolean): BooleanItem = BooleanItem(StructuredItem.boolean(value))
  }
}

interface NumberItem<T> : LegacyItem<T>

private class LegacyIntegerItem(private val item: StructuredItem) : NumberItem<Long> {
  override fun get(): Long = item.intValue!!
  override fun toMember(): ListMember = item
}

private class LegacyDecimalItem(private val item: StructuredItem) : NumberItem<BigDecimal> {
  override fun get(): BigDecimal = item.decimalValue!!.toBigDecimal()
  override fun toMember(): ListMember = item
}

private class LegacyOpaqueItem(private val member: ListMember) : LegacyItem<Any> {
  override fun get(): Any = member
  override fun toMember(): ListMember = member
}

class Dictionary private constructor(private val dictionary: StructuredDictionary) {
  fun get(): Map<String, LegacyItem<*>> = dictionary.toMap().mapValues { (_, member) -> wrap(member) }

  fun serialize(): String = dictionary.serialize()

  companion object {
    fun valueOf(map: Map<String, LegacyItem<*>>): Dictionary {
      val converted = map.mapValues { (key, item) ->
        RFC8941.validateKey(key)
        item.toMember()
      }
      return Dictionary(StructuredDictionary(converted))
    }

    internal fun wrap(member: ListMember): LegacyItem<*> {
      val item = member as? StructuredItem ?: return LegacyOpaqueItem(member)
      return when (item.value) {
        is BareItem.String -> StringItem.valueOf(item.value.value)
        is BareItem.Boolean -> BooleanItem.valueOf(item.value.value)
        is BareItem.Integer -> LegacyIntegerItem(item)
        is BareItem.Decimal -> LegacyDecimalItem(item)
        is BareItem.Token, is BareItem.ByteSequence -> LegacyOpaqueItem(member)
      }
    }

    internal fun from(dictionary: StructuredDictionary): Dictionary = Dictionary(dictionary)
  }
}

class OuterList private constructor(private val list: StructuredList) {
  fun serialize(): String = list.serialize()

  companion object {
    fun valueOf(items: List<LegacyItem<*>>): OuterList =
      OuterList(StructuredList(items.map { it.toMember() }))
  }
}

class Parser(private val input: String?) {
  fun parseDictionary(): Dictionary {
    val raw = input ?: throw StructuredHeadersException("Input must not be null", "", 0)
    return Dictionary.from(StructuredHeaders.parseDictionary(raw))
  }
}

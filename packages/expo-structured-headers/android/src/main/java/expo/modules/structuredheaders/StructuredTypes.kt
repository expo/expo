package expo.modules.structuredheaders

@DslMarker
annotation class StructuredHeadersDsl

internal val Char.isRFC8941Digit: Boolean
  get() = this in '0'..'9'

internal val Char.isRFC8941LowercaseAlpha: Boolean
  get() = this in 'a'..'z'

internal val Char.isRFC8941Alpha: Boolean
  get() = this in 'A'..'Z' || isRFC8941LowercaseAlpha

internal val Char.isRFC8941KeyChar: Boolean
  get() = isRFC8941LowercaseAlpha || isRFC8941Digit || this == '_' || this == '-' || this == '.' || this == '*'

internal val Char.isRFC8941PrintableAscii: Boolean
  get() = code in 0x20..0x7E

internal val Char.isRFC8941TokenChar: Boolean
  get() {
    if (code !in 0x21..0x7E) {
      return false
    }
    return when (this) {
      '"', '(', ')', ',', ';', '<', '=', '>', '?', '@', '[', '\\', ']', '{', '}' -> false
      else -> true
    }
  }

internal val Char.isRFC8941Base64Char: Boolean
  get() = isRFC8941Alpha || isRFC8941Digit || this == '+' || this == '/' || this == '='

internal object RFC8941 {
  const val MIN_INTEGER: Long = -999_999_999_999_999L
  const val MAX_INTEGER: Long = 999_999_999_999_999L

  fun validateKey(key: String) {
    if (key.isEmpty()) {
      throw StructuredHeadersException("Invalid structured header key: ''")
    }
    val first = key[0]
    if (!first.isRFC8941LowercaseAlpha && first != '*') {
      throw StructuredHeadersException("Invalid structured header key: '$key'")
    }
    for (i in 1 until key.length) {
      if (!key[i].isRFC8941KeyChar) {
        throw StructuredHeadersException("Invalid structured header key: '$key'")
      }
    }
  }

  fun validateString(value: String) {
    for (i in value.indices) {
      if (!value[i].isRFC8941PrintableAscii) {
        throw StructuredHeadersException("Invalid structured header string at position $i")
      }
    }
  }

  fun validateToken(value: String) {
    if (value.isEmpty()) {
      throw StructuredHeadersException("Invalid structured header token: ''")
    }
    val first = value[0]
    if (!first.isRFC8941Alpha && first != '*') {
      throw StructuredHeadersException("Invalid structured header token: '$value'")
    }
    for (i in 1 until value.length) {
      if (!value[i].isRFC8941TokenChar) {
        throw StructuredHeadersException("Invalid structured header token: '$value'")
      }
    }
  }

  fun validateInteger(value: Long) {
    if (value !in MIN_INTEGER..MAX_INTEGER) {
      throw StructuredHeadersException("Structured header integer out of range: $value")
    }
  }
}

sealed interface BareItem {
  data class Integer(val value: Long) : BareItem
  data class Decimal(val value: StructuredDecimal) : BareItem
  data class String(val value: kotlin.String) : BareItem
  data class Token(val value: kotlin.String) : BareItem
  data class Boolean(val value: kotlin.Boolean) : BareItem

  class ByteSequence(bytes: ByteArray) : BareItem {
    private val rawBytes: ByteArray = bytes.copyOf()

    val value: ByteArray
      get() = rawBytes.copyOf()

    internal val unsafeBytes: ByteArray
      get() = rawBytes

    override fun equals(other: Any?): kotlin.Boolean =
      other is ByteSequence && rawBytes.contentEquals(other.rawBytes)

    override fun hashCode(): Int = rawBytes.contentHashCode()

    override fun toString(): kotlin.String = "ByteSequence(size=${rawBytes.size})"
  }

  val intValue: Long?
    get() = (this as? Integer)?.value

  val decimalValue: StructuredDecimal?
    get() = (this as? Decimal)?.value

  val stringValue: kotlin.String?
    get() = (this as? String)?.value

  val tokenValue: kotlin.String?
    get() = (this as? Token)?.value

  val bytesValue: ByteArray?
    get() = (this as? ByteSequence)?.value

  val boolValue: kotlin.Boolean?
    get() = (this as? Boolean)?.value

  fun serialize(): kotlin.String = buildString {
    StructuredHeadersSerializer.serializeBareItem(this@BareItem, this)
  }

  companion object {
    fun validatedInteger(value: Long): Integer {
      RFC8941.validateInteger(value)
      return Integer(value)
    }

    fun validatedString(value: kotlin.String): String {
      RFC8941.validateString(value)
      return String(value)
    }

    fun validatedToken(value: kotlin.String): Token {
      RFC8941.validateToken(value)
      return Token(value)
    }
  }
}

class StructuredParameters private constructor(
  private val backing: Map<String, BareItem>
) : Iterable<Map.Entry<String, BareItem>> {
  val size: Int get() = backing.size
  val keys: Set<String> get() = backing.keys
  val values: Collection<BareItem> get() = backing.values
  val entries: Set<Map.Entry<String, BareItem>> get() = backing.entries

  fun isEmpty(): Boolean = backing.isEmpty()

  fun isNotEmpty(): Boolean = backing.isNotEmpty()

  fun containsKey(key: String): Boolean = backing.containsKey(key)

  operator fun get(key: String): BareItem? = backing[key]

  override fun iterator(): Iterator<Map.Entry<String, BareItem>> = backing.entries.iterator()

  fun toMap(): Map<String, BareItem> = backing

  fun serialize(): String = buildString {
    StructuredHeadersSerializer.serializeParameters(this@StructuredParameters, this)
  }

  override fun equals(other: Any?): Boolean {
    if (this === other) {
      return true
    }
    if (other !is StructuredParameters || backing.size != other.backing.size) {
      return false
    }
    val it1 = backing.entries.iterator()
    val it2 = other.backing.entries.iterator()
    while (it1.hasNext()) {
      val e1 = it1.next()
      val e2 = it2.next()
      if (e1.key != e2.key || e1.value != e2.value) {
        return false
      }
    }
    return true
  }

  override fun hashCode(): Int {
    var result = 1
    for ((key, value) in backing) {
      result = 31 * result + key.hashCode()
      result = 31 * result + value.hashCode()
    }
    return result
  }

  override fun toString(): String = backing.toString()

  companion object {
    val EMPTY: StructuredParameters = StructuredParameters(emptyMap())

    operator fun invoke(pairs: List<Pair<String, BareItem>>): StructuredParameters {
      if (pairs.isEmpty()) {
        return EMPTY
      }
      return StructuredParameters(
        buildMap(pairs.size) {
          for ((key, value) in pairs) {
            put(key, value)
          }
        }
      )
    }

    operator fun invoke(vararg pairs: Pair<String, BareItem>): StructuredParameters =
      invoke(pairs.toList())

    operator fun invoke(map: Map<String, BareItem>): StructuredParameters =
      if (map.isEmpty()) {
        EMPTY
      } else {
        StructuredParameters(buildMap(map.size) { putAll(map) })
      }

    internal fun fromBuilt(map: Map<String, BareItem>): StructuredParameters =
      if (map.isEmpty()) {
        EMPTY
      } else {
        StructuredParameters(map)
      }
  }
}

sealed interface ListMember {
  val parameters: StructuredParameters

  fun asItem(): StructuredItem? = this as? StructuredItem

  fun asInnerList(): InnerList? = this as? InnerList
}

data class StructuredItem(
  val value: BareItem,
  override val parameters: StructuredParameters = StructuredParameters.EMPTY
) : ListMember {
  val intValue: Long? get() = value.intValue
  val decimalValue: StructuredDecimal? get() = value.decimalValue
  val stringValue: String? get() = value.stringValue
  val tokenValue: String? get() = value.tokenValue
  val bytesValue: ByteArray? get() = value.bytesValue
  val boolValue: Boolean? get() = value.boolValue

  fun withParameters(parameters: StructuredParameters): StructuredItem =
    copy(parameters = parameters)

  fun serialize(): String = StructuredHeaders.serialize(this)

  companion object {
    fun integer(value: Long, parameters: StructuredParameters = StructuredParameters.EMPTY): StructuredItem =
      StructuredItem(BareItem.Integer(value), parameters)

    fun decimal(value: StructuredDecimal, parameters: StructuredParameters = StructuredParameters.EMPTY): StructuredItem =
      StructuredItem(BareItem.Decimal(value), parameters)

    fun string(value: String, parameters: StructuredParameters = StructuredParameters.EMPTY): StructuredItem =
      StructuredItem(BareItem.String(value), parameters)

    fun token(value: String, parameters: StructuredParameters = StructuredParameters.EMPTY): StructuredItem =
      StructuredItem(BareItem.Token(value), parameters)

    fun byteSequence(value: ByteArray, parameters: StructuredParameters = StructuredParameters.EMPTY): StructuredItem =
      StructuredItem(BareItem.ByteSequence(value), parameters)

    fun boolean(value: Boolean, parameters: StructuredParameters = StructuredParameters.EMPTY): StructuredItem =
      StructuredItem(BareItem.Boolean(value), parameters)
  }
}

class InnerList private constructor(
  val items: List<StructuredItem>,
  override val parameters: StructuredParameters
) : ListMember {
  fun withParameters(parameters: StructuredParameters): InnerList =
    InnerList(items, parameters)

  fun serialize(): String = buildString {
    StructuredHeadersSerializer.serializeInnerList(this@InnerList, this)
  }

  override fun equals(other: Any?): Boolean =
    other is InnerList && items == other.items && parameters == other.parameters

  override fun hashCode(): Int = 31 * items.hashCode() + parameters.hashCode()

  override fun toString(): String = "InnerList(items=$items, parameters=$parameters)"

  companion object {
    operator fun invoke(
      items: List<StructuredItem> = emptyList(),
      parameters: StructuredParameters = StructuredParameters.EMPTY
    ): InnerList = InnerList(buildList(items.size) { addAll(items) }, parameters)

    operator fun invoke(vararg items: StructuredItem): InnerList = invoke(items.toList())
  }
}

class StructuredList private constructor(
  val members: List<ListMember>
) : List<ListMember> by members {
  fun serialize(): String = StructuredHeaders.serialize(this)

  override fun equals(other: Any?): Boolean = members == other

  override fun hashCode(): Int = members.hashCode()

  override fun toString(): String = members.toString()

  companion object {
    val EMPTY: StructuredList = StructuredList(emptyList())

    operator fun invoke(members: List<ListMember> = emptyList()): StructuredList =
      if (members.isEmpty()) {
        EMPTY
      } else {
        StructuredList(buildList(members.size) { addAll(members) })
      }

    operator fun invoke(vararg members: ListMember): StructuredList = invoke(members.toList())
  }
}

class StructuredDictionary private constructor(
  private val backing: Map<String, ListMember>
) : Iterable<Map.Entry<String, ListMember>> {
  val size: Int get() = backing.size
  val keys: Set<String> get() = backing.keys
  val values: Collection<ListMember> get() = backing.values
  val entries: Set<Map.Entry<String, ListMember>> get() = backing.entries

  fun isEmpty(): Boolean = backing.isEmpty()

  fun isNotEmpty(): Boolean = backing.isNotEmpty()

  fun containsKey(key: String): Boolean = backing.containsKey(key)

  operator fun get(key: String): ListMember? = backing[key]

  override fun iterator(): Iterator<Map.Entry<String, ListMember>> = backing.entries.iterator()

  fun toMap(): Map<String, ListMember> = backing

  fun serialize(): String = StructuredHeaders.serialize(this)

  override fun equals(other: Any?): Boolean {
    if (this === other) {
      return true
    }
    if (other !is StructuredDictionary || backing.size != other.backing.size) {
      return false
    }
    val it1 = backing.entries.iterator()
    val it2 = other.backing.entries.iterator()
    while (it1.hasNext()) {
      val e1 = it1.next()
      val e2 = it2.next()
      if (e1.key != e2.key || e1.value != e2.value) {
        return false
      }
    }
    return true
  }

  override fun hashCode(): Int {
    var result = 1
    for ((key, value) in backing) {
      result = 31 * result + key.hashCode()
      result = 31 * result + value.hashCode()
    }
    return result
  }

  override fun toString(): String = backing.toString()

  companion object {
    val EMPTY: StructuredDictionary = StructuredDictionary(emptyMap())

    operator fun invoke(pairs: List<Pair<String, ListMember>>): StructuredDictionary {
      if (pairs.isEmpty()) {
        return EMPTY
      }
      return StructuredDictionary(
        buildMap(pairs.size) {
          for ((key, value) in pairs) {
            put(key, value)
          }
        }
      )
    }

    operator fun invoke(vararg pairs: Pair<String, ListMember>): StructuredDictionary =
      invoke(pairs.toList())

    operator fun invoke(map: Map<String, ListMember>): StructuredDictionary =
      if (map.isEmpty()) {
        EMPTY
      } else {
        StructuredDictionary(buildMap(map.size) { putAll(map) })
      }

    internal fun fromBuilt(map: Map<String, ListMember>): StructuredDictionary =
      if (map.isEmpty()) {
        EMPTY
      } else {
        StructuredDictionary(map)
      }
  }
}

@StructuredHeadersDsl
class StructuredParametersBuilder @PublishedApi internal constructor() {
  private val entries = mutableMapOf<String, BareItem>()

  infix fun String.to(value: BareItem) {
    entries[this] = value
  }

  infix fun String.to(value: Long) {
    entries[this] = BareItem.Integer(value)
  }

  infix fun String.to(value: Int) {
    entries[this] = BareItem.Integer(value.toLong())
  }

  infix fun String.to(value: StructuredDecimal) {
    entries[this] = BareItem.Decimal(value)
  }

  infix fun String.to(value: String) {
    entries[this] = BareItem.String(value)
  }

  infix fun String.to(value: Boolean) {
    entries[this] = BareItem.Boolean(value)
  }

  infix fun String.to(value: ByteArray) {
    entries[this] = BareItem.ByteSequence(value)
  }

  @PublishedApi
  internal fun build(): StructuredParameters = StructuredParameters(entries)
}

@StructuredHeadersDsl
class InnerListBuilder @PublishedApi internal constructor() {
  private val items = mutableListOf<StructuredItem>()

  fun add(item: StructuredItem) {
    items.add(item)
  }

  fun add(value: BareItem) {
    items.add(StructuredItem(value))
  }

  fun add(value: Long) {
    items.add(StructuredItem.integer(value))
  }

  fun add(value: Int) {
    items.add(StructuredItem.integer(value.toLong()))
  }

  fun add(value: StructuredDecimal) {
    items.add(StructuredItem.decimal(value))
  }

  fun add(value: String) {
    items.add(StructuredItem.string(value))
  }

  fun add(value: Boolean) {
    items.add(StructuredItem.boolean(value))
  }

  fun add(value: ByteArray) {
    items.add(StructuredItem.byteSequence(value))
  }

  @PublishedApi
  internal fun build(parameters: StructuredParameters): InnerList = InnerList(items, parameters)
}

@StructuredHeadersDsl
class StructuredListBuilder @PublishedApi internal constructor() {
  private val members = mutableListOf<ListMember>()

  fun add(member: ListMember) {
    members.add(member)
  }

  fun add(value: BareItem) {
    members.add(StructuredItem(value))
  }

  fun add(value: Long) {
    members.add(StructuredItem.integer(value))
  }

  fun add(value: Int) {
    members.add(StructuredItem.integer(value.toLong()))
  }

  fun add(value: StructuredDecimal) {
    members.add(StructuredItem.decimal(value))
  }

  fun add(value: String) {
    members.add(StructuredItem.string(value))
  }

  fun add(value: Boolean) {
    members.add(StructuredItem.boolean(value))
  }

  fun add(value: ByteArray) {
    members.add(StructuredItem.byteSequence(value))
  }

  fun innerList(
    parameters: StructuredParameters = StructuredParameters.EMPTY,
    block: InnerListBuilder.() -> Unit
  ) {
    members.add(InnerListBuilder().apply(block).build(parameters))
  }

  @PublishedApi
  internal fun build(): StructuredList = StructuredList(members)
}

@StructuredHeadersDsl
class StructuredDictionaryBuilder @PublishedApi internal constructor() {
  private val entries = mutableMapOf<String, ListMember>()

  infix fun String.to(value: ListMember) {
    entries[this] = value
  }

  infix fun String.to(value: BareItem) {
    entries[this] = StructuredItem(value)
  }

  infix fun String.to(value: Long) {
    entries[this] = StructuredItem.integer(value)
  }

  infix fun String.to(value: Int) {
    entries[this] = StructuredItem.integer(value.toLong())
  }

  infix fun String.to(value: StructuredDecimal) {
    entries[this] = StructuredItem.decimal(value)
  }

  infix fun String.to(value: String) {
    entries[this] = StructuredItem.string(value)
  }

  infix fun String.to(value: Boolean) {
    entries[this] = StructuredItem.boolean(value)
  }

  infix fun String.to(value: ByteArray) {
    entries[this] = StructuredItem.byteSequence(value)
  }

  fun String.innerList(
    parameters: StructuredParameters = StructuredParameters.EMPTY,
    block: InnerListBuilder.() -> Unit
  ) {
    entries[this] = InnerListBuilder().apply(block).build(parameters)
  }

  @PublishedApi
  internal fun build(): StructuredDictionary = StructuredDictionary(entries)
}

inline fun structuredParameters(block: StructuredParametersBuilder.() -> Unit): StructuredParameters =
  StructuredParametersBuilder().apply(block).build()

inline fun structuredList(block: StructuredListBuilder.() -> Unit): StructuredList =
  StructuredListBuilder().apply(block).build()

inline fun structuredDictionary(block: StructuredDictionaryBuilder.() -> Unit): StructuredDictionary =
  StructuredDictionaryBuilder().apply(block).build()

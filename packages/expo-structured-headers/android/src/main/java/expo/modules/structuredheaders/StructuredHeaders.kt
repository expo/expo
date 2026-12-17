package expo.modules.structuredheaders

object StructuredHeaders {
  fun parseItem(raw: String): StructuredItem =
    StructuredHeadersParser.of(raw).parseItem()

  fun parseItem(fieldLines: Iterable<String>): StructuredItem =
    StructuredHeadersParser.of(fieldLines).parseItem()

  fun parseList(raw: String): StructuredList =
    StructuredHeadersParser.of(raw).parseList()

  fun parseList(fieldLines: Iterable<String>): StructuredList =
    StructuredHeadersParser.of(fieldLines).parseList()

  fun parseDictionary(raw: String): StructuredDictionary =
    StructuredHeadersParser.of(raw).parseDictionary()

  fun parseDictionary(fieldLines: Iterable<String>): StructuredDictionary =
    StructuredHeadersParser.of(fieldLines).parseDictionary()

  fun serialize(item: StructuredItem): String = buildString {
    StructuredHeadersSerializer.serializeItem(item, this)
  }

  fun serialize(list: StructuredList): String = buildString {
    StructuredHeadersSerializer.serializeList(list, this)
  }

  fun serialize(dictionary: StructuredDictionary): String = buildString {
    StructuredHeadersSerializer.serializeDictionary(dictionary, this)
  }
}

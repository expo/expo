package expo.modules.structuredheaders

import kotlin.io.encoding.Base64

internal object StructuredHeadersSerializer {
  fun serializeItem(item: StructuredItem, sb: StringBuilder) {
    serializeBareItem(item.value, sb)
    serializeParameters(item.parameters, sb)
  }

  fun serializeList(list: StructuredList, sb: StringBuilder) {
    list.members.forEachIndexed { index, member ->
      if (index > 0) {
        sb.append(", ")
      }
      serializeMember(member, sb)
    }
  }

  fun serializeDictionary(dictionary: StructuredDictionary, sb: StringBuilder) {
    var index = 0
    for ((key, member) in dictionary) {
      if (index++ > 0) {
        sb.append(", ")
      }
      RFC8941.validateKey(key)
      sb.append(key)
      if (member is StructuredItem && member.value == BareItem.Boolean(true)) {
        serializeParameters(member.parameters, sb)
      } else {
        sb.append('=')
        serializeMember(member, sb)
      }
    }
  }

  fun serializeInnerList(innerList: InnerList, sb: StringBuilder) {
    sb.append('(')
    innerList.items.forEachIndexed { index, item ->
      if (index > 0) {
        sb.append(' ')
      }
      serializeItem(item, sb)
    }
    sb.append(')')
    serializeParameters(innerList.parameters, sb)
  }

  fun serializeParameters(parameters: StructuredParameters, sb: StringBuilder) {
    for ((key, value) in parameters) {
      RFC8941.validateKey(key)
      sb.append(';').append(key)
      if (value != BareItem.Boolean(true)) {
        sb.append('=')
        serializeBareItem(value, sb)
      }
    }
  }

  fun serializeBareItem(bareItem: BareItem, sb: StringBuilder) {
    when (bareItem) {
      is BareItem.Integer -> {
        RFC8941.validateInteger(bareItem.value)
        sb.append(bareItem.value)
      }
      is BareItem.Decimal -> bareItem.value.serializeTo(sb)
      is BareItem.String -> {
        val value = bareItem.value
        RFC8941.validateString(value)
        sb.append('"')
        var chunkStart = 0
        for (i in value.indices) {
          val c = value[i]
          if (c == '\\' || c == '"') {
            if (chunkStart < i) {
              sb.append(value, chunkStart, i)
            }
            sb.append('\\').append(c)
            chunkStart = i + 1
          }
        }
        if (chunkStart < value.length) {
          sb.append(value, chunkStart, value.length)
        }
        sb.append('"')
      }
      is BareItem.Token -> {
        RFC8941.validateToken(bareItem.value)
        sb.append(bareItem.value)
      }
      is BareItem.ByteSequence -> {
        sb.append(':')
        sb.append(Base64.encode(bareItem.unsafeBytes))
        sb.append(':')
      }
      is BareItem.Boolean -> sb.append(
        if (bareItem.value) {
          "?1"
        } else {
          "?0"
        }
      )
    }
  }

  private fun serializeMember(member: ListMember, sb: StringBuilder) {
    when (member) {
      is StructuredItem -> serializeItem(member, sb)
      is InnerList -> serializeInnerList(member, sb)
    }
  }
}

package expo.modules.structuredheaders

class StructuredHeadersException(
  message: String,
  val input: String? = null,
  val position: Int? = null,
  cause: Throwable? = null
) : IllegalArgumentException(message, cause) {
  val diagnostics: String
    get() {
      val data = input ?: return message ?: ""
      val pos = position ?: return message ?: ""
      return buildString {
        append(">>").append(data).append("<<\n  ")
        repeat(pos.coerceAtLeast(0)) { append('-') }
        append("^ ")
        if (pos in data.indices) {
          val hex = data[pos].code.toString(16).padStart(2, '0')
          append("(0x").append(hex).append(") ")
        }
        append(message).append('\n')
      }
    }
}

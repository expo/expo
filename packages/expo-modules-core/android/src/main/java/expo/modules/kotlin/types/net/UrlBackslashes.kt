package expo.modules.kotlin.types.net

private val specialSchemes = setOf("http", "https", "ws", "wss", "ftp", "file")

/**
 * Reads a URL with a special scheme the way the WHATWG URL standard (browsers and the JS `URL`) does:
 * C0 controls and spaces around it and tabs or newlines in it are removed, and each `\` before the query
 * or fragment becomes `/`. RFC 3986 parsers keep `\` and can read a different host.
 * Any other string is returned unchanged.
 */
internal fun String.normalizeUrlBackslashes(): String {
  val candidate = trim { it <= ' ' }.filterNot { it == '\t' || it == '\n' || it == '\r' }
  val scheme = candidate.substringBefore(':', missingDelimiterValue = "")
  if (scheme.lowercase() !in specialSchemes) {
    return this
  }
  val end = candidate.indexOfAny(charArrayOf('?', '#')).takeIf { it >= 0 } ?: candidate.length
  return candidate.substring(0, end).replace('\\', '/') + candidate.substring(end)
}

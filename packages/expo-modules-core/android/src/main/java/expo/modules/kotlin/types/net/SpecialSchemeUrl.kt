package expo.modules.kotlin.types.net

import expo.modules.kotlin.exception.CodedException

private val specialSchemes = setOf("http", "https", "ws", "wss", "ftp")

/**
 * Reads an http, https, ws, wss or ftp URL the way the WHATWG URL standard (browsers and the JS `URL`) does:
 * C0 controls and spaces around it and tabs or newlines in it are removed, and each `\` before the query
 * or fragment becomes `/`. RFC 3986 parsers keep `\` and can read a different host.
 * Any other string, including a `file:` URL, is returned unchanged.
 *
 * @throws UrlBackslashAfterSchemeException when the slashes after the scheme contain a `\` and are not
 * exactly two. The WHATWG URL standard skips any number of them before the host, RFC 3986 parsers do not.
 */
internal fun String.normalizeSpecialSchemeUrl(): String {
  val candidate = trim { it <= ' ' }.filterNot { it == '\t' || it == '\n' || it == '\r' }
  val scheme = candidate.substringBefore(':', missingDelimiterValue = "")
  if (scheme.lowercase() !in specialSchemes) {
    return this
  }
  val slashes = candidate.substring(scheme.length + 1).takeWhile { it == '/' || it == '\\' }
  if ('\\' in slashes && slashes.length != 2) {
    throw UrlBackslashAfterSchemeException()
  }
  val end = candidate.indexOfAny(charArrayOf('?', '#')).takeIf { it >= 0 } ?: candidate.length
  return candidate.substring(0, end).replace('\\', '/') + candidate.substring(end)
}

internal class UrlBackslashAfterSchemeException : CodedException(
  "Unable to convert the URL argument: the slashes after the scheme contain a backslash, so native code and the JavaScript URL class can read a different host. Pass `new URL(input).href` instead of the original string."
)

package expo.modules.image.events

import com.bumptech.glide.load.HttpException
import com.bumptech.glide.load.engine.GlideException
import java.io.FileNotFoundException
import java.io.IOException
import java.net.ConnectException
import java.net.NoRouteToHostException
import java.net.SocketException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import javax.net.ssl.SSLException

/**
 * Why an image did not load, in the form the Expo Observe integration reports it. iOS maps its
 * errors to the same codes in `ImageLoadFailure.swift`, and `ExpoImageLoadErrorCode` in
 * `observe.ts` lists them.
 */
internal data class ImageLoadFailure(
  val code: String,
  /** The HTTP status of the response, for the `HttpClientError` and `HttpServerError` codes. */
  val httpStatus: Int? = null,
  /** The class of the root cause, for the `Unknown` code. */
  val detail: String? = null
) {
  fun toEventPayload(url: String): Map<String, Any> = buildMap {
    put("url", url)
    put("code", code)
    httpStatus?.let { put("httpStatus", it) }
    detail?.let { put("detail", it) }
  }

  companion object {
    /** Returns `null` for a cancelled load, which is not a failure. */
    fun from(exception: GlideException?): ImageLoadFailure? {
      val rootCauses = exception?.rootCauses.orEmpty()
      if (rootCauses.any { cause -> causeChain(cause).any(::isCancellation) }) {
        return null
      }
      rootCauses.firstNotNullOfOrNull(::fromThrowable)?.let { return it }
      val detail = rootCauses.firstOrNull()?.javaClass?.name
      return ImageLoadFailure("Unknown", detail = detail)
    }

    private fun fromThrowable(throwable: Throwable): ImageLoadFailure? =
      causeChain(throwable).firstNotNullOfOrNull { current ->
        when (current) {
          is HttpException -> fromHttpStatus(current.statusCode)
          is SocketTimeoutException -> ImageLoadFailure("NetworkTimeout")
          is UnknownHostException,
          is ConnectException,
          is NoRouteToHostException,
          is SocketException -> ImageLoadFailure("NetworkUnreachable")
          is SSLException -> ImageLoadFailure("SecureConnectionFailed")
          is FileNotFoundException -> ImageLoadFailure("FileNotFound")
          else -> null
        }
      }

    private fun causeChain(throwable: Throwable): Sequence<Throwable> =
      generateSequence(throwable) { current -> current.cause?.takeIf { it !== current } }

    // Glide reports a connection failure as an `HttpException` without a status, caused by the
    // `IOException` that the cause chain maps.
    private fun fromHttpStatus(status: Int): ImageLoadFailure? = when {
      status >= 500 -> ImageLoadFailure("HttpServerError", httpStatus = status)
      status >= 400 -> ImageLoadFailure("HttpClientError", httpStatus = status)
      else -> null
    }

    // OkHttp fails a cancelled call with an `IOException` with this message.
    private fun isCancellation(throwable: Throwable): Boolean =
      throwable is IOException && throwable.message == "Canceled"
  }
}

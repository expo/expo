package expo.modules.sharing

import android.content.Context
import android.content.Intent
import android.net.Uri

internal class SimpleShareIntentDataParser {
  companion object {
    fun parse(context: Context, intent: Intent): List<SharePayload> {
      val type = intent.type ?: return emptyList()

      return when (intent.action) {
        Intent.ACTION_SEND -> handleSendAction(context, intent, type)
        Intent.ACTION_SEND_MULTIPLE -> handleSendMultipleAction(context, intent, type)
        else -> emptyList()
      }
    }

    private fun handleSendAction(context: Context, intent: Intent, type: String): List<SharePayload> {
      val uri = intent.getParcelableExtraCompat<Uri>(Intent.EXTRA_STREAM)
      val text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()?.takeUnless { uri != null && it.isBlank() }

      return listOfNotNull(
        text?.let { createTextPayload(it) },
        uri?.let { createUriPayload(context, it, type) }
      )
    }

    private fun handleSendMultipleAction(context: Context, intent: Intent, type: String): List<SharePayload> {
      val uris = intent.getParcelableArrayListExtraCompat<Uri>(Intent.EXTRA_STREAM)
      return uris?.map { createUriPayload(context, it, type) } ?: emptyList()
    }

    private fun createTextPayload(text: String): SharePayload {
      val isUrl = android.util.Patterns.WEB_URL.matcher(text).matches()

      return SharePayload().apply {
        value = text
        shareType = if (isUrl) {
          ShareType.Url
        } else {
          ShareType.Text
        }
        mimeType = "text/plain"
      }
    }

    private fun createUriPayload(context: Context, uri: Uri, defaultType: String): SharePayload {
      val specificType = context.contentResolver.getType(uri) ?: defaultType
      return SharePayload().apply {
        value = uri.toString()
        shareType = ShareType.fromMimeType(specificType)
        mimeType = specificType
      }
    }
  }
}

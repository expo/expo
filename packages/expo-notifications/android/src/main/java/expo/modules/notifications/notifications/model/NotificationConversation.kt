package expo.modules.notifications.notifications.model

import android.os.Bundle
import android.os.Parcelable
import android.util.Log
import androidx.core.app.NotificationCompat
import kotlinx.parcelize.Parcelize
import java.io.Serializable

/**
 * The messages of a conversation notification, drawn with `NotificationCompat.MessagingStyle`.
 *
 * It's stored as part of [NotificationContent], so it implements [Serializable]
 * to be persisted in SharedPreferences with scheduled notifications.
 * Fields added later must be nullable, so that conversations stored before them still read.
 */
@Parcelize
data class NotificationConversation(
  val user: Person,
  val title: String?,
  val messages: List<Message>
) : Parcelable, Serializable {
  @Parcelize
  data class Person(
    val id: String?,
    val name: String,
    val image: String?
  ) : Parcelable, Serializable {
    fun toBundle() = Bundle().apply {
      id?.let { putString("id", it) }
      putString("name", name)
      image?.let { putString("image", it) }
    }

    companion object {
      private const val serialVersionUID = 1L
    }
  }

  @Parcelize
  data class Message(
    val text: String,
    val date: Long,
    val sender: Person?
  ) : Parcelable, Serializable {
    fun toBundle() = Bundle().apply {
      putString("text", text)
      putLong("date", date)
      sender?.let { putBundle("sender", it.toBundle()) }
    }

    companion object {
      private const val serialVersionUID = 1L
    }
  }

  fun toBundle() = Bundle().apply {
    putBundle("user", user.toBundle())
    title?.let { putString("title", it) }
    putParcelableArrayList("messages", ArrayList(messages.map { it.toBundle() }))
  }

  companion object {
    private const val serialVersionUID = 1L

    @JvmStatic
    fun fromValue(value: Any?): NotificationConversation? {
      if (value == null) {
        return null
      }
      return try {
        val map = value as? Map<*, *> ?: invalid("it is not an object")
        val user = person(map["user"] ?: invalid("`user` is missing"), "user")
        val messages = (map["messages"] as? List<*> ?: invalid("`messages` is not an array")).mapIndexed { i, item ->
          val message = item as? Map<*, *> ?: invalid("`messages[$i]` is not an object")
          Message(
            text = message["text"] as? String ?: invalid("`messages[$i].text` is missing"),
            date = (message["date"] as? Number)?.toDouble()?.takeIf { it.isFinite() }?.toLong()
              ?: invalid("`messages[$i].date` is not a number of milliseconds"),
            sender = message["sender"]?.let { person(it, "messages[$i].sender") }
          )
        }
        if (messages.isEmpty()) {
          invalid("`messages` is empty")
        }
        // MessagingStyle keeps only the most recent messages, so the others aren't stored or passed around.
        val recent = messages.takeLast(NotificationCompat.MessagingStyle.MAXIMUM_RETAINED_MESSAGES)
        NotificationConversation(user, (map["title"] as? String)?.ifEmpty { null }, ArrayList(recent))
      } catch (e: InvalidConversationException) {
        Log.w("expo-notifications", "The notification's conversation was ignored because ${e.message}.")
        null
      }
    }

    private fun person(value: Any, path: String): Person {
      val map = value as? Map<*, *> ?: invalid("`$path` is not an object")
      return Person(
        id = (map["id"] as? String)?.ifEmpty { null },
        name = (map["name"] as? String)?.ifEmpty { null } ?: invalid("`$path.name` is missing"),
        image = (map["image"] as? String)?.ifEmpty { null }
      )
    }

    private fun invalid(reason: String): Nothing = throw InvalidConversationException(reason)
  }

  private class InvalidConversationException(reason: String) : Exception(reason)
}

package expo.modules.mediasession

import expo.modules.kotlin.exception.CodedException
import io.github.expo.modules.v2.Event
import io.github.expo.modules.v2.ExpoSharedObject
import io.github.expo.modules.v2.JS
import io.github.expo.modules.v2.SharedObject
import java.util.concurrent.Executor

@ExpoSharedObject(name = "SessionUse")
internal class JSSessionUse(
  private val manager: MediaSessionManaging,
  private val client: String,
  private var requirements: SessionRequirements,
  private val executor: Executor = MainThreadExecutor
) : SharedObject(), SessionUseDelegate {
  private val lock = Any()
  private var use: SessionUse? = null

  @Event(name = "pause")
  private val onPause = event<SessionPauseEvent>()

  @Event(name = "resume")
  private val onResume = event<Unit>()

  @Event(name = "duck")
  private val onDuck = event<SessionDuckEvent>()

  @Event(name = "fail")
  private val onFail = event<SessionFailEvent>()

  @Event(name = "ended")
  private val onEnd = event<Unit>()

  @JS
  fun start() {
    synchronized(lock) {
      if (use == null) {
        use = manager.beginUse(client, requirements, this, executor)
      }
    }
  }

  @JS
  fun update(requirements: SessionRequirementsRecord) {
    val converted = requirements.toRequirements()
    val current = synchronized(lock) {
      this.requirements = converted
      use
    }
    current?.update(converted)
  }

  @JS
  fun end() {
    take()?.end()
  }

  override fun sharedObjectDidRelease() {
    end()
    super.sharedObjectDidRelease()
  }

  private fun isCurrent(use: SessionUse) = synchronized(lock) { this.use === use }

  private fun take(ended: SessionUse? = null): SessionUse? = synchronized(lock) {
    use?.takeIf { ended == null || it === ended }?.also { use = null }
  }

  override fun sessionUsePause(use: SessionUse, reason: SessionPauseReason) {
    if (isCurrent(use)) {
      onPause(SessionPauseEvent(reason.raw))
    }
  }

  override fun sessionUseResume(use: SessionUse) {
    if (isCurrent(use)) {
      onResume(Unit)
    }
  }

  override fun sessionUseDuck(use: SessionUse, isDucked: Boolean) {
    if (isCurrent(use)) {
      onDuck(SessionDuckEvent(isDucked))
    }
  }

  override fun sessionUseDidFail(use: SessionUse, error: CodedException) {
    if (isCurrent(use)) {
      val description = error.message ?: "The session use failed for an unknown reason. Check Logcat for the error"
      val message = error.cause?.message?.let { "$description\n→ Caused by: $it" } ?: description
      onFail(SessionFailEvent(message))
    }
  }

  override fun sessionUseDidEnd(use: SessionUse) {
    if (take(use) != null) {
      onEnd(Unit)
    }
  }
}

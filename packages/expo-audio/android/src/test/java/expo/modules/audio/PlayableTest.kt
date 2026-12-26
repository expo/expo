package expo.modules.audio

import androidx.media3.common.Player
import expo.modules.kotlin.AppContext
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import io.mockk.verifyOrder
import org.junit.Test

class PlayableTest {
  private class TestPlayable(override val player: Player) : Playable {
    override val id = "test"
    override var isPaused = false
    override var isMuted = false
    override var previousVolume = 1f
    override var onPlaybackStateChange: ((Boolean) -> Unit)? = null
    override var onRelease: (() -> Unit)? = null
    override var onPlayRequest: (() -> Unit)? = null
    override val appContext: AppContext? = null

    override fun setPlaybackRate(rate: Float) = Unit

    override fun currentStatus(): Map<String, Any?> = emptyMap()
  }

  private fun makePlayer(playbackState: Int, mediaItemCount: Int): Player {
    val player = mockk<Player>(relaxed = true)
    every { player.playbackState } returns playbackState
    every { player.mediaItemCount } returns mediaItemCount
    return player
  }

  @Test
  fun preparesIdlePlayerWithMediaBeforePlaying() {
    val player = makePlayer(Player.STATE_IDLE, mediaItemCount = 1)

    TestPlayable(player).play()

    verifyOrder {
      player.prepare()
      player.play()
    }
  }

  @Test
  fun doesNotPrepareReadyPlayer() {
    val player = makePlayer(Player.STATE_READY, mediaItemCount = 1)

    TestPlayable(player).play()

    verify(exactly = 0) { player.prepare() }
    verify { player.play() }
  }

  @Test
  fun doesNotPrepareIdlePlayerWithoutMedia() {
    val player = makePlayer(Player.STATE_IDLE, mediaItemCount = 0)

    TestPlayable(player).play()

    verify(exactly = 0) { player.prepare() }
    verify { player.play() }
  }
}

import Foundation

internal protocol Playable: AnyObject {
  var id: String { get }
  var isPlaying: Bool { get }
  func pause()
  func endSessionUse()
}

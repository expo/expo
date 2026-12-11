import Foundation
import SwiftData

@Model
final class Memory {
  @Attribute(.unique) var id: UUID
  var title: String
  var body: String
  var createdAt: Date
  var updatedAt: Date
  var tags: [String]
  /// Private memories stay in the app and are never offered to Siri.
  var isPrivate: Bool = false

  init(
    id: UUID = UUID(),
    title: String,
    body: String,
    createdAt: Date,
    updatedAt: Date,
    tags: [String],
    isPrivate: Bool = false
  ) {
    self.id = id
    self.title = title
    self.body = body
    self.createdAt = createdAt
    self.updatedAt = updatedAt
    self.tags = tags
    self.isPrivate = isPrivate
  }
}

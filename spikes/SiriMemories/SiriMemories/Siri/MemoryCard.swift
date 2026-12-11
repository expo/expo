import AppIntents
import SwiftUI

extension MemoryEntity: SnippetRepresentableEntity {
  static var snippet: some EntitySnippetContent<MemoryEntity> {
    CardSnippet(supportedFamilies: [.standard, .compact]) { memory, context in
      MemoryCard(memory: memory, family: context.family)
    }
  }
}

private struct MemoryCard: View {
  let memory: MemoryEntity
  let family: CardSnippetFamily

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(memory.title)
        .font(.headline)
      if family == .standard, !memory.body.isEmpty {
        Text(memory.body)
          .font(.subheadline)
          .foregroundStyle(.secondary)
          .lineLimit(4)
      }
      Text(memory.createdAt, format: .dateTime.day().month().year())
        .font(.caption)
        .foregroundStyle(.tertiary)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

import OSLog
import SwiftData
import SwiftUI

@main
struct SiriMemoriesApp: App {
  private let container: ModelContainer
  private let store: MemoryStore

  init() {
    do {
      container = try MemoryStore.makeContainer(inMemory: false)
    } catch {
      fatalError("Could not open the memories database: \(error)")
    }
    store = MemoryStore(context: container.mainContext)

    do {
      try store.seedIfNeeded()
    } catch {
      Logger(subsystem: "dev.chrfalch.SiriMemories", category: "seed")
        .error("Could not add the sample memories: \(error)")
    }
  }

  var body: some Scene {
    WindowGroup {
      MemoryListView(store: store)
    }
    .modelContainer(container)
  }
}

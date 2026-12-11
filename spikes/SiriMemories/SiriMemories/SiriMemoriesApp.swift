import AppIntents
import OSLog
import SwiftData
import SwiftUI

@main
struct SiriMemoriesApp: App {
  private let store: MemoryStore
  // Held only to stay alive: it updates Spotlight after every save.
  private let indexer: MemoryIndexer

  init() {
    let store: MemoryStore
    do {
      store = MemoryStore(container: try MemoryStore.makeContainer(inMemory: false))
    } catch {
      fatalError("Could not open the memories database: \(error)")
    }
    // The intents run in this process and get this store through `@Dependency`, so Siri and the
    // app read and write the same container.
    AppDependencyManager.shared.add(dependency: store)

    do {
      try store.seedIfNeeded()
    } catch {
      Logger(subsystem: "dev.chrfalch.SiriMemories", category: "seed")
        .error("Could not add the sample memories: \(error)")
    }

    let indexer = MemoryIndexer(store: store)
    indexer.start()

    self.store = store
    self.indexer = indexer
  }

  var body: some Scene {
    WindowGroup {
      MemoryListView(store: store)
    }
    .modelContainer(store.container)
  }
}

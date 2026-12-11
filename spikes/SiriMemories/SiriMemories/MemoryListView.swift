import Combine
import SwiftData
import SwiftUI

struct MemoryListView: View {
  let store: MemoryStore

  @State private var query = ""
  @State private var memories: [Memory] = []
  @State private var isAddingMemory = false
  @State private var errorMessage: String?

  var body: some View {
    NavigationStack {
      List {
        ForEach(memories) { memory in
          NavigationLink(value: memory) {
            MemoryRow(memory: memory)
          }
        }
        .onDelete(perform: delete)
      }
      .overlay {
        if memories.isEmpty {
          if query.isEmpty {
            ContentUnavailableView(
              "No Memories",
              systemImage: "brain",
              description: Text("Tap + to add something you want to remember.")
            )
          } else {
            ContentUnavailableView.search(text: query)
          }
        }
      }
      .navigationTitle("Memories")
      .navigationDestination(for: Memory.self) { memory in
        MemoryEditorView(store: store, memory: memory)
      }
      .searchable(text: $query, prompt: "Search memories")
      .toolbar {
        Button("Add Memory", systemImage: "plus") {
          isAddingMemory = true
        }
      }
      .sheet(isPresented: $isAddingMemory) {
        NavigationStack {
          MemoryEditorView(store: store, memory: nil)
        }
      }
      .alert(
        "Something Went Wrong",
        isPresented: Binding(get: { errorMessage != nil }, set: { if !$0 { errorMessage = nil } }),
        presenting: errorMessage
      ) { _ in
      } message: { message in
        Text(message)
      }
      .task(id: query) { reload() }
      // Every store change saves, so this also picks up changes made outside this view.
      .onReceive(NotificationCenter.default.publisher(for: ModelContext.didSave).receive(on: DispatchQueue.main)) { _ in
        reload()
      }
    }
  }

  private func reload() {
    do {
      memories = try store.search(query, includePrivate: true)
    } catch {
      errorMessage = "Could not load your memories. \(error.localizedDescription)"
    }
  }

  private func delete(at offsets: IndexSet) {
    do {
      for memory in offsets.map({ memories[$0] }) {
        try store.delete(memory)
      }
    } catch {
      errorMessage = "Could not delete the memory. \(error.localizedDescription)"
    }
  }
}

private struct MemoryRow: View {
  let memory: Memory

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      HStack {
        Text(memory.title)
          .font(.headline)
        if memory.isPrivate {
          Image(systemName: "lock.fill")
            .foregroundStyle(.secondary)
            .accessibilityLabel("Private")
        }
      }
      if !memory.body.isEmpty {
        Text(memory.body)
          .font(.subheadline)
          .foregroundStyle(.secondary)
          .lineLimit(2)
      }
      Text(memory.createdAt, format: .dateTime.day().month().year())
        .font(.caption)
        .foregroundStyle(.tertiary)
    }
  }
}

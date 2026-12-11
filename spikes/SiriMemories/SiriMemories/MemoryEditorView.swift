import SwiftUI

struct MemoryEditorView: View {
  let store: MemoryStore
  let memory: Memory?

  @Environment(\.dismiss) private var dismiss
  @State private var title: String
  @State private var bodyText: String
  @State private var tagsText: String
  @State private var isPrivate: Bool
  @State private var errorMessage: String?

  init(store: MemoryStore, memory: Memory?) {
    self.store = store
    self.memory = memory
    _title = State(initialValue: memory?.title ?? "")
    _bodyText = State(initialValue: memory?.body ?? "")
    _tagsText = State(initialValue: TagList.format(memory?.tags ?? []))
    _isPrivate = State(initialValue: memory?.isPrivate ?? false)
  }

  private var trimmedTitle: String {
    title.trimmingCharacters(in: .whitespacesAndNewlines)
  }

  var body: some View {
    Form {
      Section {
        TextField("Title", text: $title)
        TextField("What do you want to remember?", text: $bodyText, axis: .vertical)
          .lineLimit(4...)
      }
      Section {
        TextField("Tags", text: $tagsText)
          .textInputAutocapitalization(.never)
      } footer: {
        Text("Separate tags with commas.")
      }
      Section {
        Toggle("Private", isOn: $isPrivate)
      } footer: {
        Text("Siri never reads private memories.")
      }
    }
    .navigationTitle(memory == nil ? "New Memory" : "Edit Memory")
    .navigationBarTitleDisplayMode(.inline)
    .toolbar {
      if memory == nil {
        ToolbarItem(placement: .cancellationAction) {
          Button("Cancel") { dismiss() }
        }
      }
      ToolbarItem(placement: .confirmationAction) {
        Button("Save", action: save)
          .disabled(trimmedTitle.isEmpty)
      }
    }
    .alert(
      "Could Not Save",
      isPresented: Binding(get: { errorMessage != nil }, set: { if !$0 { errorMessage = nil } }),
      presenting: errorMessage
    ) { _ in
    } message: { message in
      Text(message)
    }
  }

  private func save() {
    let tags = TagList.parse(tagsText)
    do {
      if let memory {
        try store.update(memory, title: trimmedTitle, body: bodyText, tags: tags, isPrivate: isPrivate)
      } else {
        try store.add(title: trimmedTitle, body: bodyText, tags: tags, isPrivate: isPrivate)
      }
      dismiss()
    } catch {
      errorMessage = error.localizedDescription
    }
  }
}

enum TagList {
  static func parse(_ text: String) -> [String] {
    text.split(separator: ",")
      .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
      .filter { !$0.isEmpty }
  }

  static func format(_ tags: [String]) -> String {
    tags.joined(separator: ", ")
  }
}

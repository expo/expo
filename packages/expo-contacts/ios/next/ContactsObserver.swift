import Contacts

typealias OnContactsChange = ([String: Any?]) -> Void

class ContactsObserver {
  private var contactChangeObserver: NSObjectProtocol?
  // `CNContactStoreDidChange` is posted only while a contact store exists in the process, so the observer holds one.
  private var store: CNContactStore?
  private let makeStore: () -> CNContactStore
  private let onChange: OnContactsChange

  init(makeStore: @escaping () -> CNContactStore, onChange: @escaping OnContactsChange) {
    self.makeStore = makeStore
    self.onChange = onChange
  }

  func startObserving() {
    guard contactChangeObserver == nil else {
      return
    }

    store = makeStore()
    contactChangeObserver = NotificationCenter.default.addObserver(
      forName: .CNContactStoreDidChange,
      object: nil,
      queue: .main
    ) { [weak self] _ in
      self?.onChange([
        "body": nil
      ])
    }
  }

  func stopObserving() {
    if let observer = contactChangeObserver {
      NotificationCenter.default.removeObserver(observer)
      contactChangeObserver = nil
      store = nil
    }
  }
}

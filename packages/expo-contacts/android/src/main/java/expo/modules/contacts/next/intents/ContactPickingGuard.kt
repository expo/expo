package expo.modules.contacts.next.intents

import expo.modules.contacts.ContactPickingInProgressException

class ContactPickingGuard {
  private var isPicking = false

  suspend fun <T> run(pick: suspend () -> T): T {
    if (isPicking) {
      throw ContactPickingInProgressException()
    }
    isPicking = true
    try {
      return pick()
    } finally {
      isPicking = false
    }
  }
}

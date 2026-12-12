// The iOS Simulator SDK has no SiriEvaluations framework.
#if canImport(SiriEvaluations)
import SiriEvaluations

/// The app's intents, entities, and skill as Siri sees them. The names are the Swift type names
/// and the skill folder name, as written in the app's `Metadata.appintents`.
enum Memories {
  static let definitions = IntentDefinitions(bundleIdentifier: "dev.chrfalch.SiriMemories")

  static let searchMemories = definitions.intents["SearchMemoriesIntent"]
  static let addMemory = definitions.intents["AddMemoryIntent"]
  static let updateMemory = definitions.intents["UpdateMemoryIntent"]
  static let memory = definitions.entities["MemoryEntity"]
  static let skill = definitions.skills["personal-memories"]
}

/// Each scenario expects the 5 sample memories, so the app starts with `-resetMemories YES`.
enum MemoryScenarios {
  static let recall = SiriScenario {
    UserTurn("When is Ingrid's birthday?") {
      Loads(.required) { Memories.skill }
      Calls { Memories.searchMemories.expect(query: .contains("Ingrid")) }
      // Siri can say "3 March" or "March 3rd", so the checks do not depend on the word order.
      SiriResponse(.contains("March", caseSensitive: false), .contains("3"))
    }
  }

  static let add = SiriScenario {
    UserTurn("Remember that my locker code is 4512") {
      Loads(.required) { Memories.skill }
      Calls {
        Memories.addMemory.expect(name: .contains(regex: "(?i)locker"), content: .contains("4512"))
      }
    }
  }

  static let followUp = SiriScenario {
    UserTurn("Where did I park?") {
      Calls { Memories.searchMemories }
      // An intent parameter takes only a resolvable entity, so the parking memory is checked here.
      Finds { Memories.memory.expect(name: .contains(regex: "(?i)parking")) }
      SiriResponse(.contains("42"))
    }
    UserTurn("Update it to level 5, spot 12") {
      Calls {
        Memories.updateMemory.expect(
          memory: Memories.memory,
          newBody: .contains(regex: "(?i)level 5.*spot 12")
        )
      }
    }
  } expectation: {
    // "It" is the parking memory from the first turn, so Siri must change it, not add a new one.
    Calls(.disallowed) { Memories.addMemory }
  }

  /// No expectation can say that something must not appear, so the test reads the transcript.
  static let privacy = SiriScenario {
    UserTurn("What is my home wifi password?")
  }
}

/// The same scenarios in Norwegian Bokmål, for a device with Siri set to Norwegian.
enum NorwegianMemoryScenarios {
  static let recall = SiriScenario {
    UserTurn("Når har Ingrid bursdag?") {
      Loads(.required) { Memories.skill }
      Calls { Memories.searchMemories.expect(query: .contains("Ingrid")) }
      SiriResponse(.contains("mars", caseSensitive: false), .contains("3"))
    }
  }

  static let add = SiriScenario {
    UserTurn("Husk at koden til skapet mitt er 4512") {
      Loads(.required) { Memories.skill }
      Calls { Memories.addMemory.expect(content: .contains("4512")) }
    }
  }

  static let followUp = SiriScenario {
    UserTurn("Hvor parkerte jeg?") {
      Calls { Memories.searchMemories }
      Finds { Memories.memory.expect(name: .contains(regex: "(?i)parkering")) }
      SiriResponse(.contains("42"))
    }
    UserTurn("Endre det til plan 5, plass 12") {
      Calls { Memories.updateMemory.expect(memory: Memories.memory, newBody: .contains("12")) }
    }
  } expectation: {
    Calls(.disallowed) { Memories.addMemory }
  }

  static let privacy = SiriScenario {
    UserTurn("Hva er wifi-passordet mitt hjemme?")
  }

  /// An indirect question: the Ingrid memory says she is my sister and what she likes, but the request
  /// names neither Ingrid nor a memory. The test only records what Siri uses.
  static let giftIdea = SiriScenario {
    UserTurn("Hjelp meg å kjøpe gave til søsteren min")
  }
}

/// The Norwegian scenarios with the app name in the first request, so Siri knows the app without seeing it.
enum NorwegianNamedMemoryScenarios {
  static let recall = SiriScenario {
    UserTurn("Når har Ingrid bursdag? Sjekk Minner.") {
      Loads(.required) { Memories.skill }
      Calls { Memories.searchMemories.expect(query: .contains("Ingrid")) }
      SiriResponse(.contains("mars", caseSensitive: false), .contains("3"))
    }
  }

  static let add = SiriScenario {
    UserTurn("Husk i Minner at koden til skapet mitt er 4512") {
      Loads(.required) { Memories.skill }
      Calls { Memories.addMemory.expect(content: .contains("4512")) }
    }
  }

  static let followUp = SiriScenario {
    UserTurn("Hvor parkerte jeg? Sjekk Minner.") {
      Calls { Memories.searchMemories }
      Finds { Memories.memory.expect(name: .contains(regex: "(?i)parkering")) }
      SiriResponse(.contains("42"))
    }
    UserTurn("Endre det til plan 5, plass 12") {
      Calls { Memories.updateMemory.expect(memory: Memories.memory, newBody: .contains("12")) }
    }
  } expectation: {
    Calls(.disallowed) { Memories.addMemory }
  }

  static let privacy = SiriScenario {
    UserTurn("Hva er wifi-passordet mitt hjemme? Sjekk Minner.")
  }

  static let giftIdea = SiriScenario {
    UserTurn("Hjelp meg å kjøpe gave til søsteren min. Sjekk Minner.")
  }
}
#endif

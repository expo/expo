import AVFoundation
import ExpoModulesCore

struct RecordingUtils {
  static func getAvailableInputs() -> [[String: Any]] {
    AVAudioSession.sharedInstance().availableInputs?.map { desc in
      ["name": desc.portName, "type": desc.portType.rawValue, "uid": desc.uid]
    } ?? []
  }

  static func getCurrentInput() throws -> [String: Any] {
    guard let desc = try? getActiveInput() else {
      throw NoInputFoundException()
    }

    return [
      "name": desc.portName,
      "type": desc.portType.rawValue,
      "uid": desc.uid
    ]
  }

  static func setInput(_ input: String) throws {
    var preferredInput: AVAudioSessionPortDescription?
    if let currentInputs = AVAudioSession.sharedInstance().availableInputs {
      for desc in currentInputs where desc.uid == input {
        preferredInput = desc
      }
    }

    guard let preferredInput else {
      throw PreferredInputFoundException(input)
    }

    try AVAudioSession.sharedInstance().setPreferredInput(preferredInput)
  }

  static func getActiveInput() throws -> AVAudioSessionPortDescription? {
    if let input = AVAudioSession.sharedInstance().currentRoute.inputs.first {
      return input
    }

    if let preferredInput = AVAudioSession.sharedInstance().preferredInput {
      return preferredInput
    }

    if let defaultInput = AVAudioSession.sharedInstance().availableInputs?.first {
      try AVAudioSession.sharedInstance().setPreferredInput(defaultInput)
      return defaultInput
    }

    return nil
  }
}

struct AudioUtils {
  #if os(iOS)
  static func createRecorder(directory: URL, with options: RecordingOptions) throws -> AVAudioRecorder {
    let fileUrl = try createRecordingUrl(from: directory, with: options)
    do {
      let recorder = try AVAudioRecorder(url: fileUrl, settings: AudioUtils.createRecordingOptions(options))
      recorder.isMeteringEnabled = options.isMeteringEnabled
      return recorder
    } catch let exception as Exception {
      throw exception
    } catch {
      throw AudioRecordingException("Failed to create recorder: \(error.localizedDescription)")
    }
  }
  #endif

  static func createAVPlayer(from source: AudioSource?) -> AVPlayer {
    if let item = createAVPlayerItem(from: source) {
      return AVQueuePlayer(items: [item])
    }
    return AVQueuePlayer()
  }

  static func createAVPlayerItem(from source: AudioSource?) -> AVPlayerItem? {
    guard let source, let url = source.uri else {
      return nil
    }
    let finalUrl = if url.isBase64Audio {
      handleBase64Asset(base64String: url.absoluteString) ?? url
    } else {
      url
    }

    var options: [String: Any] = [:]
    if let headers = source.headers {
      options["AVURLAssetHTTPHeaderFieldsKey"] = headers
    }
    if #available(iOS 17.0, tvOS 17.0, *),
      let mimeType = source.mimeType?
        .components(separatedBy: ";")
        .first?
        .trimmingCharacters(in: .whitespacesAndNewlines),
      !mimeType.isEmpty {
      options[AVURLAssetOverrideMIMETypeKey] = mimeType
    }

    let asset = AVURLAsset(url: finalUrl, options: options.isEmpty ? nil : options)
    return AVPlayerItem(asset: asset, automaticallyLoadedAssetKeys: [.tracks, .duration])
  }

  static func createRecordingOptions(_ options: RecordingOptions) -> [String: Any] {
    let strategy = options.bitRateStrategy?.toAVBitRateStrategy()

    var settings = [String: Any]()

    if let strategy {
      settings[AVEncoderBitRateStrategyKey] = strategy
    }

    let usesVBRQualityKey = strategy == AVAudioBitRateStrategy_Variable || strategy == AVAudioBitRateStrategy_VariableConstrained
    let qualityKey = usesVBRQualityKey ? AVEncoderAudioQualityForVBRKey : AVEncoderAudioQualityKey
    settings[qualityKey] = options.audioQuality
    settings[AVSampleRateKey] = options.sampleRate
    settings[AVNumberOfChannelsKey] = options.numberOfChannels
    settings[AVEncoderBitRateKey] = options.bitRate

    if let bitDepthHint = options.bitDepthHint {
      settings[AVEncoderBitDepthHintKey] = bitDepthHint
    }
    if let linearPCMBitDepth = options.linearPCMBitDepth {
      settings[AVLinearPCMBitDepthKey] = linearPCMBitDepth
    }
    if let linearPCMIsBigEndian = options.linearPCMIsBigEndian {
      settings[AVLinearPCMIsBigEndianKey] = linearPCMIsBigEndian
    }
    if let linearPCMIsFloat = options.linearPCMIsFloat {
      settings[AVLinearPCMIsFloatKey] = linearPCMIsFloat
    }
    if let formatKey = options.outputFormat {
      settings[AVFormatIDKey] = getFormatIDFromString(typeString: formatKey)
    }

    return settings
  }

  private static func handleBase64Asset(base64String: String) -> URL? {
    let components = base64String.components(separatedBy: ",")
    guard components.count == 2 else {
      return nil
    }
    let mimeType = components[0].components(separatedBy: ";")[0].components(separatedBy: ":")[1]
    let base64Data = components[1]

    guard let data = Data(base64Encoded: base64Data, options: .ignoreUnknownCharacters) else {
      return nil
    }

    let fileExtension = getFileExtension(for: mimeType)
    let tempDirectory = FileManager.default.temporaryDirectory
    let fileName = UUID().uuidString + "." + fileExtension
    let fileURL = tempDirectory.appendingPathComponent(fileName)

    do {
      try data.write(to: fileURL)
      return fileURL
    } catch {
      return nil
    }
  }

  static func getFileExtension(for mimeType: String) -> String {
    if let utType = UTType(mimeType: mimeType) {
      return utType.preferredFilenameExtension ?? "dat"
    }
    return "dat"
  }

  private static func createRecordingUrl(from dir: URL, with options: RecordingOptions) throws -> URL {
    let directoryPath = dir.appendingPathComponent("ExpoAudio")
    FileSystemUtilities.ensureDirExists(at: directoryPath)

    let baseName: String
    if let provided = options.fileName, !provided.isEmpty {
      if provided.contains("/") || provided.contains("\\") || provided.contains("..") {
        throw InvalidRecordingFileNameException(provided)
      }
      baseName = provided
    } else {
      baseName = "recording-\(UUID().uuidString)"
    }

    return directoryPath.appendingPathComponent("\(baseName)\(options.extension)")
  }

  private static func getFormatIDFromString(typeString: String) -> UInt32? {
    // swiftlint:disable:next legacy_objc_type
    if let s = (typeString as NSString).utf8String {
      return UInt32(s[3]) | (UInt32(s[2]) << 8) | (UInt32(s[1]) << 16) | (UInt32(s[0]) << 24)
    }
    return nil
  }

  static func recordingDirectory(for directory: RecordingDirectory?, appContext: AppContext?) throws -> URL {
    guard let fileSystem = appContext?.fileSystem else {
      throw Exceptions.AppContextLost()
    }
    let path = (directory ?? .cache) == .document ? fileSystem.documentDirectory : fileSystem.cachesDirectory
    return URL(fileURLWithPath: path)
  }

  static func validateAudioMode(mode: AudioMode) throws {
    if !mode.playsInSilentMode && mode.interruptionMode == .duckOthers {
      throw InvalidAudioModeException("playsInSilentMode == false and duckOthers == true cannot be set on iOS")
    }
    if !mode.playsInSilentMode && mode.allowsRecording {
      throw InvalidAudioModeException("playsInSilentMode == false and allowsRecording == true cannot be set on iOS")
    }
    if !mode.playsInSilentMode && mode.shouldPlayInBackground {
      throw InvalidAudioModeException("playsInSilentMode == false and staysActiveInBackground == true cannot be set on iOS.")
    }
  }
}

private extension URL {
  var isBase64Audio: Bool {
    return absoluteString.hasPrefix("data:audio/")
  }
}

extension AVPlayer {
  func isBuffering(isPlaying: Bool) -> Bool {
    if isPlaying {
      return false
    }
    if timeControlStatus == .waitingToPlayAtSpecifiedRate {
      return true
    }
    if let currentItem {
      return !currentItem.isPlaybackLikelyToKeepUp && currentItem.isPlaybackBufferEmpty
    }
    return true
  }
}

extension DispatchQueue {
  func perform<T>(_ body: @escaping () throws -> T) async throws -> T {
    try await withCheckedThrowingContinuation { continuation in
      async {
        continuation.resume(with: Result(catching: body))
      }
    }
  }
}

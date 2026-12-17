import Foundation
import Testing

internal import SDWebImage

@testable import ExpoImage

// Three 64x64 frames, 0.25 seconds each.
private let animated = Data(base64Encoded: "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")!

// One 64x64 frame in 10-bit BT.2020 with the PQ transfer function.
private let hdr = Data(base64Encoded: "AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAAD5bWV0YQAAAAAAAAAvaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAFBpY3R1cmVIYW5kbGVyAAAAAA5waXRtAAAAAAABAAAAHmlsb2MAAAAARAAAAQABAAAAAQAAASEAAAAnAAAAKGlpbmYAAAAAAAEAAAAaaW5mZQIAAAAAAQAAYXYwMUNvbG9yAAAAAGppcHJwAAAAS2lwY28AAAAUaXNwZQAAAAAAAABAAAAAQAAAABBwaXhpAAAAAAMKCgoAAAAMYXYxQ4EATAAAAAATY29scm5jbHgAAgACAAkAAAAAF2lwbWEAAAAAAAAAAQABBAECgwQAAAAvbWRhdAoOAgAABVV//Gr50JEAkEAyFRAAxAIQQIICAAAIAYq31WKRD7Lggw==")!

private func isBlack(_ image: CGImage) -> Bool {
  var pixel = [UInt8](repeating: 0, count: 4)
  let context = CGContext(
    data: &pixel,
    width: 1,
    height: 1,
    bitsPerComponent: 8,
    bytesPerRow: 4,
    space: CGColorSpace(name: CGColorSpace.sRGB)!,
    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
  )
  context?.draw(image, in: CGRect(x: 0, y: 0, width: 1, height: 1))
  return pixel[0] == 0 && pixel[1] == 0 && pixel[2] == 0
}

// [WIP] CI hang diagnostic: logs each test and aborts a test process that outlives 3 minutes, so its crash report holds every thread's stack.
private func traceLog(_ message: String) {
  FileHandle.standardError.write(Data("[AVIFCoderTests] \(Date()) \(Thread.isMainThread ? "main" : "bg") \(message)\n".utf8))
}

private let watchdog: Void = {
  Thread.detachNewThread {
    for seconds in [30, 90] {
      Thread.sleep(until: start.addingTimeInterval(TimeInterval(seconds)))
      traceLog("still running after \(seconds)s; probing the main thread")
      DispatchQueue.main.async { traceLog("main thread responded") }
    }
    Thread.sleep(until: start.addingTimeInterval(180))
    traceLog("watchdog: aborting after 180s")
    abort()
  }
}()

private let start = Date()

struct TracedTrait: TestTrait, SuiteTrait, TestScoping {
  var isRecursive: Bool { true }

  func provideScope(for test: Test, testCase: Test.Case?, performing function: @Sendable () async throws -> Void) async throws {
    _ = watchdog
    traceLog("begin \(test.name)")
    defer { traceLog("end \(test.name)") }
    try await function()
  }
}

extension Trait where Self == TracedTrait {
  static var traced: Self { Self() }
}

// Decoding on the main actor keeps parallel AVIF decodes from occupying the background threads that ImageIO and UIKit wait on, which hangs the test process on CI.
@Suite("AVIF coder", .traced)
@MainActor
struct AVIFCoderTests {
  @Test
  func `decodes AVIF data only`() {
    #expect(AVIFCoder.shared.canDecode(from: animated))
    #expect(!AVIFCoder.shared.canDecode(from: Data("GIF89a".utf8)))
    #expect(AVIFCoder.shared.canIncrementalDecode(from: animated))
    #expect(!AVIFCoder.shared.canIncrementalDecode(from: Data("GIF89a".utf8)))
  }

  @Test
  func `decodes the first frame`() {
    let image = AVIFCoder.shared.decodedImage(with: animated, options: [.decodeFirstFrameOnly: true])
    #expect(image?.size == CGSize(width: 64, height: 64))
  }

  @Test
  func `scales the image down to the thumbnail size`() {
    let options: [SDImageCoderOption: Any] = [.decodeFirstFrameOnly: true, .decodeThumbnailPixelSize: CGSize(width: 32, height: 32)]
    let image = AVIFCoder.shared.decodedImage(with: animated, options: options)
    #expect(image?.size == CGSize(width: 32, height: 32))
  }

  @Test
  func `scales a 10-bit image down to the thumbnail size`() throws {
    let options: [SDImageCoderOption: Any] = [.decodeThumbnailPixelSize: CGSize(width: 32, height: 32)]
    let image = try #require(AVIFCoder.shared.decodedImage(with: hdr, options: options)?.cgImage)
    #expect(image.width == 32)
    #expect(!isBlack(image))
  }

  @Test
  func `scales a 10-bit frame down to the thumbnail size`() throws {
    let options: [SDImageCoderOption: Any] = [.decodeThumbnailPixelSize: CGSize(width: 32, height: 32)]
    let frame = try #require(AVIFCoder(animatedImageData: hdr, options: options)?.animatedImageFrame(at: 0)?.cgImage)
    #expect(frame.width == 32)
    #expect(!isBlack(frame))
  }

  @Test
  func `scales the frames of an animated image down to the thumbnail size`() throws {
    let options: [SDImageCoderOption: Any] = [.decodeThumbnailPixelSize: CGSize(width: 32, height: 32)]
    let coder = try #require(AVIFCoder(animatedImageData: animated, options: options))
    #expect(coder.animatedImageFrameCount == 3)
    #expect(coder.animatedImageFrame(at: 2)?.cgImage?.width == 32)
  }

  @Test
  func `reads the frames of an animated image`() {
    let coder = AVIFCoder(animatedImageData: animated)
    #expect(coder?.animatedImageFrameCount == 3)
    #expect(coder?.animatedImageDuration(at: 0) == 0.25)
    #expect(coder?.animatedImageFrame(at: 2) != nil)
    #expect(coder?.animatedImageLoopCount == 0)
  }

  @Test
  func `decodes an HDR image to SDR`() throws {
    let image = try #require(AVIFCoder.shared.decodedImage(with: hdr, options: nil)?.cgImage)
    #expect(!SDImageCoderHelper.cgImageIsHDR(image))
    #expect(!isBlack(image))
  }

  @Test
  func `decodes an HDR image to HDR when asked`() throws {
    let image = try #require(AVIFCoder.shared.decodedImage(with: hdr, options: [.decodeToHDR: true])?.cgImage)
    #expect(SDImageCoderHelper.cgImageIsHDR(image))
    #expect(!isBlack(image))
  }

  @Test
  func `decodes an HDR frame to SDR`() throws {
    let frame = try #require(AVIFCoder(animatedImageData: hdr)?.animatedImageFrame(at: 0)?.cgImage)
    #expect(!SDImageCoderHelper.cgImageIsHDR(frame))
    #expect(!isBlack(frame))
  }

  @Test
  func `decodes an HDR frame to HDR when asked`() throws {
    let frame = try #require(AVIFCoder(animatedImageData: hdr, options: [.decodeToHDR: true])?.animatedImageFrame(at: 0)?.cgImage)
    #expect(SDImageCoderHelper.cgImageIsHDR(frame))
    #expect(!isBlack(frame))
  }
}

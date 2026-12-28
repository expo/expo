import Foundation
import Testing
internal import SDWebImage

@testable import ExpoImage

/// These expectations are shared with `android/.../events/ImageLoadFailureTest.kt`, so a code added here belongs there
/// too.
@Suite("Image load failure")
struct ImageLoadFailureTests {
  private func failure(_ domain: String, _ code: Int, _ userInfo: [String: Any] = [:]) -> ImageLoadFailure? {
    return ImageLoadFailure.from(NSError(domain: domain, code: code, userInfo: userInfo))
  }

  @Test
  func `does not report a cancelled load`() {
    #expect(failure(SDWebImageErrorDomain, SDWebImageError.cancelled.rawValue) == nil)
    #expect(failure(NSURLErrorDomain, NSURLErrorCancelled) == nil)
  }

  @Test
  func `maps an HTTP status to a client or server error`() {
    let statusKey = SDWebImageErrorDownloadStatusCodeKey
    let code = SDWebImageError.invalidDownloadStatusCode.rawValue
    #expect(failure(SDWebImageErrorDomain, code, [statusKey: 404])
      == ImageLoadFailure(code: "HttpClientError", httpStatus: 404))
    #expect(failure(SDWebImageErrorDomain, code, [statusKey: 503])
      == ImageLoadFailure(code: "HttpServerError", httpStatus: 503))
    #expect(failure(SDWebImageErrorDomain, code, [statusKey: 304])?.code == "Unknown")
  }

  @Test
  func `maps network errors`() {
    #expect(failure(NSURLErrorDomain, NSURLErrorNotConnectedToInternet)?.code == "NetworkUnreachable")
    #expect(failure(NSURLErrorDomain, NSURLErrorCannotFindHost)?.code == "NetworkUnreachable")
    #expect(failure(NSURLErrorDomain, NSURLErrorTimedOut)?.code == "NetworkTimeout")
    #expect(failure(NSURLErrorDomain, NSURLErrorServerCertificateUntrusted)?.code == "SecureConnectionFailed")
  }

  @Test
  func `maps a missing file`() {
    #expect(failure(NSURLErrorDomain, NSURLErrorFileDoesNotExist)?.code == "FileNotFound")
    #expect(failure(NSCocoaErrorDomain, NSFileReadNoSuchFileError)?.code == "FileNotFound")
  }

  @Test
  func `maps data that cannot be decoded`() {
    #expect(failure(SDWebImageErrorDomain, SDWebImageError.badImageData.rawValue)?.code == "InvalidImageData")
  }

  @Test
  func `names the native error of an unknown failure`() {
    #expect(failure(NSURLErrorDomain, NSURLErrorBadServerResponse)
      == ImageLoadFailure(code: "Unknown", detail: "NSURLErrorDomain \(NSURLErrorBadServerResponse)"))
  }
}

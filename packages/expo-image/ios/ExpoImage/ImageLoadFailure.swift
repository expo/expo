// Copyright 2026-present 650 Industries. All rights reserved.

import Foundation
internal import SDWebImage

/// Why an image did not load, in the form the Expo Observe integration reports it. Android maps its errors to the
/// same codes in `ImageLoadFailure.kt`, and `ExpoImageLoadErrorCode` in `observe.ts` lists them.
internal struct ImageLoadFailure: Equatable {
  let code: String
  /// The HTTP status of the response, for the `HttpClientError` and `HttpServerError` codes.
  var httpStatus: Int?
  /// The error domain and code, for the `Unknown` code.
  var detail: String?

  /// Returns `nil` for a cancelled load, which is not a failure.
  static func from(_ error: Error) -> ImageLoadFailure? {
    let error = error as NSError
    switch error.domain {
    case SDWebImageErrorDomain:
      return fromSDWebImageError(error)
    case NSURLErrorDomain:
      return fromURLError(error)
    case NSCocoaErrorDomain where error.code == NSFileReadNoSuchFileError || error.code == NSFileNoSuchFileError:
      return ImageLoadFailure(code: "FileNotFound")
    default:
      return unknown(error)
    }
  }

  private static func fromSDWebImageError(_ error: NSError) -> ImageLoadFailure? {
    switch error.code {
    case SDWebImageError.cancelled.rawValue:
      return nil
    case SDWebImageError.invalidDownloadStatusCode.rawValue:
      let status = error.userInfo[SDWebImageErrorDownloadStatusCodeKey] as? Int ?? 0
      switch status {
      case 500...:
        return ImageLoadFailure(code: "HttpServerError", httpStatus: status)
      case 400..<500:
        return ImageLoadFailure(code: "HttpClientError", httpStatus: status)
      default:
        return unknown(error)
      }
    case SDWebImageError.badImageData.rawValue, SDWebImageError.invalidDownloadContentType.rawValue:
      return ImageLoadFailure(code: "InvalidImageData")
    default:
      return unknown(error)
    }
  }

  private static func fromURLError(_ error: NSError) -> ImageLoadFailure? {
    switch error.code {
    case NSURLErrorCancelled:
      return nil
    case NSURLErrorTimedOut:
      return ImageLoadFailure(code: "NetworkTimeout")
    case NSURLErrorNotConnectedToInternet, NSURLErrorInternationalRoamingOff, NSURLErrorCallIsActive,
      NSURLErrorDataNotAllowed, NSURLErrorCannotFindHost, NSURLErrorCannotConnectToHost,
      NSURLErrorNetworkConnectionLost, NSURLErrorDNSLookupFailed:
      return ImageLoadFailure(code: "NetworkUnreachable")
    case NSURLErrorSecureConnectionFailed, NSURLErrorServerCertificateHasBadDate,
      NSURLErrorServerCertificateUntrusted, NSURLErrorServerCertificateHasUnknownRoot,
      NSURLErrorServerCertificateNotYetValid, NSURLErrorClientCertificateRejected,
      NSURLErrorClientCertificateRequired:
      return ImageLoadFailure(code: "SecureConnectionFailed")
    case NSURLErrorFileDoesNotExist:
      return ImageLoadFailure(code: "FileNotFound")
    default:
      return unknown(error)
    }
  }

  private static func unknown(_ error: NSError) -> ImageLoadFailure {
    return ImageLoadFailure(code: "Unknown", detail: "\(error.domain) \(error.code)")
  }
}

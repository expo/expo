// Copyright 2015-present 650 Industries. All rights reserved.

import XCTest

@testable import EXDevLauncher

class MeActorDecodingTests: XCTestCase {
  private func decode(_ json: String) throws -> MeActorResponse {
    try JSONDecoder().decode(MeActorResponse.self, from: Data(json.utf8))
  }

  func testDecodesAPartnerActor() throws {
    // A `PartnerActor` has a username but no `appCount`, and `meUserActor` is null for it.
    let response = try decode("""
    {"data":{"meActor":{
      "id":"partner-1","isExpoAdmin":false,"username":"expo-partner-private-abc",
      "accounts":[{"id":"account-1","name":"expo-partner-private-abc","ownerUserActor":null}]
    }}}
    """)
    let actor = try XCTUnwrap(response.data.meActor)

    XCTAssertEqual(actor.username, "expo-partner-private-abc")
    XCTAssertNil(actor.appCount)
    XCTAssertEqual(actor.accounts.map(\.id), ["account-1"])
    XCTAssertFalse(response.isRevokedSession)
  }

  func testDecodesAUserActor() throws {
    let response = try decode("""
    {"data":{"meActor":{
      "id":"user-1","isExpoAdmin":false,"username":"alan","appCount":3,
      "accounts":[{"id":"account-1","name":"alan","ownerUserActor":{"username":"alan","fullName":"Alan Hughes","primaryAccountProfileImageUrl":null}}]
    }}}
    """)
    let actor = try XCTUnwrap(response.data.meActor)

    XCTAssertEqual(actor.username, "alan")
    XCTAssertEqual(actor.appCount, 3)
  }

  func testANullActorWithoutErrorsIsARevokedSession() throws {
    XCTAssertTrue(try decode(#"{"data":{"meActor":null}}"#).isRevokedSession)
  }

  func testANullActorWithErrorsIsNotARevokedSession() throws {
    let response = try decode(#"{"data":{"meActor":null},"errors":[{"message":"Internal server error"}]}"#)

    XCTAssertFalse(response.isRevokedSession)
  }
}

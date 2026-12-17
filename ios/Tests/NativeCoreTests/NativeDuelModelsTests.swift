import XCTest
@testable import QuizzUpNativeCore

final class NativeDuelModelsTests: XCTestCase {
    func testStoredResultsPreserveServerForfeitAndViewerPerspective() throws {
        let data = Data(#"{"id":"m1","fromId":"alice","toId":"bob","kind":"result","text":"","createdAt":1793920000000,"result":{"gameId":"g1","category":"harry_potter","scores":[{"id":"alice","score":118},{"id":"bob","score":96}],"outcomes":[{"id":"alice","outcome":"loss"},{"id":"bob","outcome":"win"}]}}"#.utf8)
        let message = try JSONDecoder().decode(NativeMessage.self, from: data)
        XCTAssertEqual(message.result?.score(for: "alice"), 118)
        XCTAssertEqual(message.result?.outcome(for: "alice"), "loss")
        XCTAssertEqual(message.result?.outcome(for: "bob"), "win")
        XCTAssertNil(message.result?.outcome(for: "outsider"))
        XCTAssertNil(message.result?.outcome(for: nil))
        let stored = try JSONDecoder().decode(NativeMessage.self, from: JSONEncoder().encode(message))
        XCTAssertEqual(stored.result, message.result)
    }

    func testLegacyTextAndInvitationsRemainReadable() throws {
        let text = Data(#"{"id":"old","fromId":"alice","toId":"bob","kind":"text","text":"Salut","createdAt":1}"#.utf8)
        XCTAssertNil(try JSONDecoder().decode(NativeMessage.self, from: text).result)
        let challenge = Data(#"{"id":"c1","fromId":"alice","toId":"bob","category":"science","status":"pending"}"#.utf8)
        let invitation = try JSONDecoder().decode(NativeChallenge.self, from: challenge)
        XCTAssertNil(invitation.expiresAt)
        XCTAssertNil(invitation.gameId)
    }

    func testLegacyScoresInferOnlyACompleteTwoPlayerResult() {
        let old = NativeDuelResult(gameId: "g", category: "science", scores: [.init(id: "a", score: 12), .init(id: "b", score: 12)])
        XCTAssertEqual(old.outcome(for: "a"), "tie")
        XCTAssertNil(NativeDuelResult(gameId: "g", scores: [.init(id: "a", score: 12)]).outcome(for: "a"))
        XCTAssertNil(NativeDuelResult(gameId: "g", scores: [.init(id: "a", score: 12), .init(id: "a", score: 0)]).outcome(for: "a"))
        var partial = old
        partial.outcomes = [.init(id: "b", outcome: "win")]
        XCTAssertNil(partial.outcome(for: "a"))
    }
}

import XCTest
@testable import QuizzUpNativeCore

final class NativeQuizLanguageTests: XCTestCase {
    func testGameAndSocialRequestsCarryTheSelectedQuestionLanguage() {
        for action in ["identify", "solo", "join", "create_room", "join_room", "start_room", "rematch", "challenge_create", "challenge_respond", "set_language"] {
            let payload = NativeQuizLanguage.payload(["type": action, "category": "science"], language: "en")
            XCTAssertEqual(payload["lang"] as? String, "en", action)
            XCTAssertEqual(payload["category"] as? String, "science", action)
        }
        XCTAssertEqual(NativeQuizLanguage.payload(["type": "solo"], language: "fr")["lang"] as? String, "fr")
    }

    func testQueuedRequestsKeepTheirCapturedLanguageAfterThePreferenceChanges() {
        let captured = NativeQuizLanguage.payload(["type": "join"], language: "fr")
        let replayed = NativeQuizLanguage.payload(captured, language: "en")
        XCTAssertEqual(replayed["lang"] as? String, "fr")
        XCTAssertEqual(NativeQuizLanguage.payload(["type": "solo", "lang": "es"], language: "en")["lang"] as? String, "fr")
        XCTAssertEqual(NativeQuizLanguage.payload(["type": "identify"], language: "unsupported")["lang"] as? String, "fr")
    }

    func testAnswersNeverChangeTheQuestionLanguageOrAnswerIndex() {
        let payload = NativeQuizLanguage.payload(["type": "answer", "answerIndex": 2], language: "en")
        XCTAssertNil(payload["lang"])
        XCTAssertEqual(payload["answerIndex"] as? Int, 2)
    }

    func testCatalogRequestsRejectResponsesFromAnOldLanguageOrEarlierRefresh() throws {
        let french = NativeQuizCatalogRequest(language: "fr")
        let english = NativeQuizCatalogRequest(language: "en")
        XCTAssertFalse(french.isCurrent(english, language: "en"))
        XCTAssertFalse(french.isCurrent(french, language: "en"))
        XCTAssertFalse(french.isCurrent(NativeQuizCatalogRequest(language: "fr"), language: "fr"))
        XCTAssertFalse(french.isCurrent(nil, language: "fr"))
        XCTAssertTrue(english.isCurrent(english, language: "en"))
        let url = try XCTUnwrap(english.url(host: "example.test"))
        XCTAssertEqual(url.absoluteString, "https://example.test/categories?lang=en")
        XCTAssertEqual(NativeQuizCatalogRequest(language: "es").url(host: "example.test")?.query, "lang=fr")
    }

    func testEnglishBackendLabelWinsWhenTheBundledTranslationIsMissing() {
        XCTAssertEqual(NativeQuizLanguage.topicTitle(french: "Les sciences", english: nil, backend: "Science", language: "en"), "Science")
        XCTAssertEqual(NativeQuizLanguage.topicTitle(french: "Les sciences", english: "", backend: "Science", language: "en"), "Science")
        XCTAssertEqual(NativeQuizLanguage.topicTitle(french: "Les sciences", english: "Sciences", backend: "Science", language: "en"), "Sciences")
        XCTAssertEqual(NativeQuizLanguage.topicTitle(french: "Les sciences", english: "Sciences", backend: "Science", language: "fr"), "Les sciences")
    }
}

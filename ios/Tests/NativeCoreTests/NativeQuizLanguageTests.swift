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

    func testEnglishBackendLabelOverridesMissingOrMisleadingBundledTranslations() {
        XCTAssertEqual(NativeQuizLanguage.topicTitle(french: "Les sciences", english: nil, backend: "Science", language: "en"), "Science")
        XCTAssertEqual(NativeQuizLanguage.topicTitle(french: "Les sciences", english: "", backend: "Science", language: "en"), "Science")
        XCTAssertEqual(NativeQuizLanguage.topicTitle(french: "Jeux vidéo", english: "Jeux vidéo", backend: "Video Games", language: "en"), "Video Games")
        XCTAssertEqual(NativeQuizLanguage.topicTitle(french: "Géographie", english: "Géographie", backend: "Geography", language: "en"), "Geography")
        XCTAssertEqual(NativeQuizLanguage.topicTitle(french: "Séries Cultes", english: "Séries Cultes", backend: "Classic TV Series", language: "en"), "Classic TV Series")
        XCTAssertEqual(NativeQuizLanguage.topicTitle(french: "Les sciences", english: "Sciences", backend: "Science", language: "fr"), "Les sciences")
    }

    func testBundledEnglishTitleIsOnlyUsedWhenTheBackendLabelIsBlank() {
        XCTAssertEqual(NativeQuizLanguage.topicTitle(french: "Les sciences", english: "Science", backend: "", language: "en"), "Science")
        XCTAssertEqual(NativeQuizLanguage.topicTitle(french: "Les sciences", english: "Science", backend: " \n", language: "en"), "Science")
        XCTAssertEqual(NativeQuizLanguage.topicTitle(french: "Les sciences", english: "", backend: "", language: "en"), "")
    }

    func testEnglishTopicIntroductionNeverFallsBackToFrenchCopy() {
        XCTAssertEqual(NativeQuizLanguage.topicDescription(french: "Découvre les sciences.", english: nil, title: "Science", language: "en"), "Test your knowledge of Science.")
        XCTAssertEqual(NativeQuizLanguage.topicDescription(french: "Découvre les sciences.", english: "  ", title: "Science", language: "en"), "Test your knowledge of Science.")
        XCTAssertEqual(NativeQuizLanguage.topicDescription(french: "Découvre les sciences.", english: "Explore science.", title: "Science", language: "en"), "Explore science.")
        XCTAssertEqual(NativeQuizLanguage.topicDescription(french: "Découvre les sciences.", english: "Explore science.", title: "Science", language: "fr"), "Découvre les sciences.")
    }

    func testOpenTopicAndChallengeTitlesResolveTheRefreshedCatalogByStableKey() {
        let current = [Category(key: "geography", label: "Geography", icon: "", count: 40)]
        let title = NativeQuizLanguage.catalogTitle(key: "geography", categories: current,
                                                   french: "Géographie", english: "World Geography", language: "en")
        XCTAssertEqual(title, "Geography")
        XCTAssertEqual(NativeQuizLanguage.topicDescription(french: nil, english: nil, title: title, language: "en"),
                       "Test your knowledge of Geography.")
        XCTAssertEqual(NativeQuizLanguage.catalogTitle(key: "geography", categories: current,
                                                      french: "Géographie", english: "World Geography", language: "fr"), "Géographie")
    }

    func testChangingLanguageUsesReviewedEnglishWhileTheNewCatalogIsLoading() {
        XCTAssertEqual(NativeQuizLanguage.catalogTitle(key: "rap_fr", categories: [],
                                                      french: "Rap Français", english: "French Rap", language: "en"), "French Rap")
        let unrelated = [Category(key: "movies", label: "Movies", icon: "", count: 40)]
        XCTAssertEqual(NativeQuizLanguage.catalogTitle(key: "rap_fr", categories: unrelated,
                                                      french: "Rap Français", english: "French Rap", language: "en"), "French Rap")
        XCTAssertEqual(NativeQuizLanguage.catalogTitle(key: "legacy_topic", categories: [],
                                                      french: "Ancien thème", english: nil, language: "en"), "legacy_topic")
    }
}

import Foundation
import XCTest
@testable import QuizzUpNativeCore

final class NativeMasteryModelsTests: XCTestCase {
    private let legacyStats: [String: Any] = [
        "games": 20, "wins": 12, "streak": 2, "xp": 9000,
        "level": 40, "xpIntoLevel": 12, "xpForLevel": 600
    ]
    private let mastery: [String: Any] = [
        "level": 3, "tier": "intermediate", "provisional": false,
        "accuracy": 78.5, "distinctAnswered": 24, "progressToNext": 0.35
    ]
    private func decode<T: Decodable>(_ type: T.Type, _ value: [String: Any]) throws -> T {
        try JSONDecoder().decode(type, from: JSONSerialization.data(withJSONObject: value))
    }

    func testOlderServerPayloadsStayReadableWithoutInventingMastery() throws {
        let stats = try decode(PlayerStats.self, legacyStats)
        XCTAssertEqual(stats.level, 40)
        XCTAssertNil(stats.masterySummary)
        let topic = try decode(NativeTopicProgress.self, ["key": "science", "level": 40])
        XCTAssertNil(topic.mastery, "Legacy accumulated points cannot stand in for demonstrated skill")
        let result = try decode(GameEnd.self, [
            "finalScore": 80, "won": true, "tie": false, "others": [], "leaderboard": [],
            "reason": "complete", "coins": 30, "xp": 120,
            "xpBreakdown": ["matchScore": 80, "finishBonus": 40, "winBonus": 0, "xpTotal": 120],
            "stats": legacyStats
        ])
        XCTAssertNil(result.topicProgression)
        XCTAssertEqual(result.finalScore, 80)
    }

    func testConfirmedThemeSkillIsIndependentOfHistoricalLevelAndKeepsUnits() throws {
        let topic = try decode(NativeTopicProgress.self, [
            "key": "science", "level": 40, "completion": 21, "mastery": mastery
        ])
        let skill = try XCTUnwrap(topic.mastery)
        XCTAssertEqual(skill.level, 3)
        XCTAssertEqual(skill.accuracy, 78.5, accuracy: 0.001)
        XCTAssertEqual(skill.progressToNext, 0.35, accuracy: 0.001)
        XCTAssertFalse(skill.provisional)
        let stats = try decode(PlayerStats.self, legacyStats.merging([
            "masterySummary": ["topicsPlayed": 7, "mastered": 1, "bestTopicLevel": 9]
        ]) { _, new in new })
        XCTAssertEqual(stats.masterySummary?.bestTopicLevel, 9)
    }

    func testMatchCarriesFrozenBeforeAndAfterSkillAlongsideOriginalScore() throws {
        var after = mastery; after["level"] = 4
        let result = try decode(GameEnd.self, [
            "finalScore": 91, "won": false, "tie": false, "others": [], "leaderboard": [],
            "reason": "complete", "coins": 30, "xp": 131,
            "xpBreakdown": ["matchScore": 91, "finishBonus": 40, "winBonus": 0, "xpTotal": 131],
            "stats": legacyStats,
            "topicProgression": ["categoryKey": "science", "before": mastery, "after": after,
                                 "correctAnswers": 5, "totalQuestions": 6]
        ])
        let transition = try XCTUnwrap(result.topicProgression)
        XCTAssertEqual(transition.categoryKey, "science")
        XCTAssertEqual(transition.before.level, 3)
        XCTAssertEqual(transition.after.level, 4)
        XCTAssertEqual(transition.correctAnswers, 5)
        XCTAssertEqual(transition.totalQuestions, 6)
        XCTAssertEqual(result.finalScore, 91)
    }
}

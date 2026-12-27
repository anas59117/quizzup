import XCTest
@testable import QuizzUpNativeCore

final class NativeAppearanceTests: XCTestCase {
    func testSavedChoicesRestoreWithoutChangingAnExistingPreference() {
        XCTAssertEqual(NativeAppearance.stored("light"), .light)
        XCTAssertEqual(NativeAppearance.stored("dark"), .dark)
        XCTAssertEqual(NativeAppearance.stored("system"), .system)
    }

    func testFirstLaunchAndInvalidStorageFollowTheDeviceAppearance() {
        for value in [nil, "broken"] as [String?] {
            let appearance = NativeAppearance.stored(value)
            XCTAssertEqual(appearance, .system)
            XCTAssertNil(appearance.explicitDark)
            XCTAssertFalse(appearance.resolvedDark(systemDark: false))
            XCTAssertTrue(appearance.resolvedDark(systemDark: true))
        }
    }

    func testManualChoicesOverrideOppositeDeviceAppearance() {
        XCTAssertEqual(NativeAppearance.light.explicitDark, false)
        XCTAssertEqual(NativeAppearance.dark.explicitDark, true)
        XCTAssertFalse(NativeAppearance.light.resolvedDark(systemDark: true))
        XCTAssertTrue(NativeAppearance.dark.resolvedDark(systemDark: false))
    }

    func testAutomaticRemainsUnforcedAndFollowsBothSystemStates() {
        XCTAssertNil(NativeAppearance.system.explicitDark)
        XCTAssertFalse(NativeAppearance.system.resolvedDark(systemDark: false))
        XCTAssertTrue(NativeAppearance.system.resolvedDark(systemDark: true))
    }
}

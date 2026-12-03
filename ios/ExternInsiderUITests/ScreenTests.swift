import XCTest

/// Each frame opens by launch argument (see DemoLaunch.swift) and its root carries the identifier "screen-<frame id>".
final class ScreenTests: XCTestCase {
    override func setUp() {
        continueAfterFailure = false
    }

    @MainActor
    private func launch(_ arguments: [String]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = arguments
        app.launch()
        return app
    }

    @MainActor
    private func screen(_ app: XCUIApplication, _ frameID: String) -> XCUIElement {
        app.descendants(matching: .any)["screen-" + frameID]
    }

    /// True when any element's label contains the text. Rows combine their texts into one label.
    @MainActor
    private func shows(_ app: XCUIApplication, _ text: String) -> Bool {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch.exists
    }

    @MainActor
    func testHomeShowsTheSampleFeed() {
        let app = launch(["-EIScreen", "home", "-EIFeed", "v31", "-EINow", "2026-12-02T09:41:00-05:00", "-EIReset"])
        XCTAssertTrue(screen(app, "home").waitForExistence(timeout: 30))

        let expected = [
            "Extern Insider",
            "hospitals checked today, oldest 7:42 a.m.",
            "All 5", "New 2", "Closing 2", "Pools 1",
            "New since Nov 28", "2 postings · 1 talent pool",
            "Clinical Extern, Emergency", "Mackenzie Health", "Closes Dec 19 · 17 days left",
            "Clinical Extern, Medicine", "Sunnybrook Health Sciences Centre", "Closes Dec 12 · 10 days left",
            "Nursing Extern Talent Pool", "no closing date", "TALENT POOL", "ADDED DEC 1",
            "Closing soon", "within 7 days",
            "Clinical Extern, Surgery", "2 DAYS LEFT", "Closes Fri, Dec 4",
            "Nursing Extern, Paediatrics", "7 DAYS LEFT", "Closes Wed, Dec 9",
            "Recently closed (1)",
            "Openings", "Saved", "Alerts", "More",
        ]
        for text in expected {
            XCTAssertTrue(shows(app, text), "The home screen should show \"\(text)\"")
        }
        XCTAssertTrue(shows(app, "Saved. Tap to remove"), "The Sunnybrook posting is saved in this frame")
        XCTAssertFalse(shows(app, "CA$"), "No price outside the pass screen")
    }

    @MainActor
    func testThePassScreenOpensInItsLoadingState() {
        let app = launch(["-EIScreen", "paywall", "-EIStore", "loading", "-EIReset"])
        XCTAssertTrue(screen(app, "paywall-loading").waitForExistence(timeout: 30))
        XCTAssertTrue(shows(app, "screen-paywall-loading"))
        XCTAssertTrue(app.buttons["Back"].exists, "The pass screen is pushed, so it has a back button")
    }
}

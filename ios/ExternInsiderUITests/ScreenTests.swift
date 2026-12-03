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

    /// Opens a frame and checks the strings it must show and the ones it must not.
    @MainActor
    /// `screen` is the screen's own id when it differs from the demo frame's name.
    private func check(_ frame: String, _ extra: [String] = [], screen id: String? = nil, shows texts: [String], hides: [String] = []) {
        let app = launch(["-EIScreen", frame, "-EINow", "2026-12-02T09:41:00-05:00", "-EIReset"] + extra)
        XCTAssertTrue(screen(app, id ?? frame).waitForExistence(timeout: 30), "screen-\(id ?? frame) should open")
        for text in texts { XCTAssertTrue(shows(app, text), "\(frame) should show \"\(text)\"") }
        for text in hides { XCTAssertFalse(shows(app, text), "\(frame) should not show \"\(text)\"") }
        app.terminate()
    }

    private let neverOnPass = ["subscription renews", "per month", "Stripe", "checkout", "testimonial"]
    /// Web accounts are closed (auth.webAccountsOpen is false) and the postal address is pending, so none of these show.
    private let closedForNow = ["Already bought on the web", "Add email", "postal address pending", "8 a.m.", "notes"]

    @MainActor
    func testThePassScreenInEachState() {
        check("paywall", shows: ["The Extern Insider Pass", "$9.99", "Buy the pass", "Restore Purchases", "reportaproblem.apple.com", "Pay once. Yours to keep.",
                                 "All practice question sets, with answer tips", "The full extern interview guide"],
              hides: neverOnPass + closedForNow + ["templates", "cover letter"])
        check("paywall-loading", shows: ["Getting the price from the App Store", "Restore Purchases"], hides: ["Buy the pass", "$9.99"])
        check("paywall-unavailable", shows: ["The App Store is not available right now.", "Try again", "Restore Purchases"], hides: ["Buy the pass", "$9.99"])
        check("paywall-pending", shows: ["waiting for approval", "Restore Purchases"], hides: ["Buy the pass"])
        check("paywall-restore-none", shows: ["We did not find a pass on this Apple account.", "Buy the pass"], hides: ["If you bought on the web"])
        check("paywall-restore-success", shows: ["Your pass is active.", "Restored from your Apple account.", "Open practice questions"], hides: ["Buy the pass"])
        check("purchase-success", shows: ["Your pass is active", "Payment received.", "Open practice questions", "Go to home"], hides: closedForNow)
    }

    @MainActor
    func testTheQuestionsScreens() {
        check("questions-free-sample", shows: ["Practice questions, not the hospital's actual questions.", "SAMPLE", "Sourced from:", "See the pass"])
        check("questions-locked", shows: ["Behavioural (STAR)", "4 more questions", "PASS", "How these were made:"], hides: ["reviewed", "verified", "official"])
        check("questions-not-generated", shows: ["NOT GENERATED YET", "Back to the posting"])
        check("practice-set", shows: ["Practice set", "1 of 12", "Aim for about"])
    }

    /// The real general sets and the guide, bundled in every build.
    @MainActor
    func testThePracticeSetsAndTheGuide() {
        check("practice-sets", shows: ["Practice sets", "FOR EVERY POSTING", "Behavioural questions (STAR)", "10 questions · 4 free", "Extern interview guide"],
              hides: ["SAMPLE", "Dec "])
        check("questions-general", screen: "questions-free-sample", shows: ["Behavioural questions (STAR)", "Practice questions, not the hospital's actual questions.",
                                           "Tell us about a time you worked as part of a team", "See the pass"],
              // "FREE SAMPLE · 4 OF 10" is the free-sample header; the SAMPLE tag would read as its own word in a row
              hides: ["SAMPLE LINKS", ", SAMPLE", "SAMPLE,", "Generated Dec"])
        check("practice-set-general", screen: "practice-set", shows: ["1 of 10", "WHAT A STRONG ANSWER COVERS", "Pick one clear example from a placement",
                                              "10 questions, all open with your pass"], hides: ["SAMPLE"])
        check("guide", shows: ["The extern interview guide", "Before the interview", "The STAR method", "After the interview"], hides: ["SAMPLE"])
    }

    @MainActor
    func testThePostingScreens() {
        check("posting-detail", shows: ["Closing date", "Time not stated.", "Last checked", "Apply on sunnybrook.ca", "Opens the hospital's site."])
        check("posting-detail-talent-pool", shows: ["This is a talent pool, not a posted vacancy.", "None listed", "Last checked"], hides: ["open position", "vacancy opening"])
        check("posting-detail-closed", shows: ["This posting has closed", "No longer accepting applications", "Last checked"])
    }

    @MainActor
    func testTheAccountAndAlertsScreens() {
        check("add-email", shows: ["Send me a code", "Not now", "Also email me the weekly roundup"])
        check("sign-in-code", shows: ["Sign in", "Send a new code"])
        check("settings", shows: ["Restore Purchases", "Practice question sets", "Extern interview guide", "Not affiliated with any hospital"],
              hides: ["Delete my account and data", "Already bought on the web?"])
        check("notification-priming", shows: ["Want a reminder before a saved posting closes?", "closes tomorrow", "Turn on notifications", "Not now"],
              hides: closedForNow + ["Or get it by email"])
        check("email-confirm", shows: ["Check your inbox to confirm.", "Open Mail"])
        check("alerts-settings", shows: ["Push notifications", "Closing reminders"], hides: closedForNow + ["PUSH TIMING", "roundup"])
        check("alerts-settings-off", shows: ["Push is off"], hides: ["Sign me up", "postal address pending"])
        check("alerts-settings-denied", shows: ["Off in iOS Settings", "Open Settings"])
        check("saved-tracker", shows: ["Saving and marking Applied are free and stay free.", "Applied", "Interview and offer stages"], hides: ["notes"])
        check("onboarding", shows: ["See what's open", "Free. No account needed."])
    }
}

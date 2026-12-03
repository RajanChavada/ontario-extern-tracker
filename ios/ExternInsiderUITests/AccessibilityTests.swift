import XCTest

/// 44 pt tap targets and VoiceOver reading order on the main screens (fix round 3, check d).
final class AccessibilityTests: XCTestCase {
    private let common = ["-EIFeed", "v31", "-EINow", "2026-12-02T09:41:00-05:00", "-EIReset"]

    override func setUp() {
        continueAfterFailure = true
    }

    @MainActor
    private func open(_ frame: String, _ extra: [String]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = common + ["-EIScreen", frame] + extra
        app.launch()
        XCTAssertTrue(app.descendants(matching: .any)["screen-" + frame].waitForExistence(timeout: 30), frame)
        return app
    }

    /// Every button, switch and text field on screen is at least 44 x 44 pt. Links inside a sentence are listed
    /// separately: WCAG 2.5.8 exempts inline links, so they are reported, not failed.
    @MainActor
    func testTapTargetsAreAtLeast44pt() {
        let screens: [(String, [String])] = [
            ("home", []), ("posting-detail", []), ("saved-tracker", []),
            ("notification-priming", ["-EIPush", "undetermined"]), ("alerts-settings", ["-EIPush", "allowed"]),
            ("paywall", ["-EIStore", "notPurchased"]), ("questions-free-sample", ["-EIStore", "notPurchased"]),
            ("settings", ["-EIStore", "purchased"]),
        ]
        var small: [String] = []
        var inline: [String] = []
        var checked = 0
        for (frame, extra) in screens {
            let app = open(frame, extra)
            let window = app.windows.firstMatch.frame
            for type in [XCUIElement.ElementType.button, .switch, .link, .textField] {
                for element in app.descendants(matching: type).allElementsBoundByIndex {
                    let box = element.frame
                    guard !box.isEmpty, box.minY >= window.minY, box.maxY <= window.maxY else { continue }
                    checked += 1
                    if type == .textField {
                        // iOS reports only the text line. The email box is 46 pt: a tap 10 pt above the line,
                        // still inside the box, must focus the field. Fields come last, as the keyboard moves things.
                        app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: box.midX, dy: box.minY - 10)).tap()
                        if element.value(forKey: "hasKeyboardFocus") as? Bool != true {
                            small.append("\(frame): field '\(element.label)' does not focus from its box edge")
                        }
                        continue
                    }
                    guard box.width < 43.5 || box.height < 43.5 else { continue }
                    let line = "\(frame): \(type == .link ? "link" : type == .switch ? "switch" : type == .textField ? "field" : "button") '\(element.label)' \(Int(box.width))x\(Int(box.height))"
                    if type == .link { inline.append(line) } else { small.append(line) }
                }
            }
            app.terminate()
        }
        print("A11Y targets checked: \(checked). Inline links under 44 pt: \(inline.count)")
        inline.forEach { print("A11Y inline " + $0) }
        small.forEach { print("A11Y small " + $0) }
        XCTAssertTrue(small.isEmpty, "Controls under 44 pt:\n" + small.joined(separator: "\n"))
    }

    /// VoiceOver reads the accessibility tree in order. On each main screen that order must follow the screen:
    /// no element may come after one that sits clearly below it.
    @MainActor
    func testVoiceOverOrderFollowsTheScreen() {
        let screens: [(String, [String])] = [
            ("home", []), ("posting-detail", []), ("paywall", ["-EIStore", "notPurchased"]),
            ("questions-free-sample", ["-EIStore", "notPurchased"]), ("settings", ["-EIStore", "purchased"]),
        ]
        // Images are left out: XCUI lists each button's icon as its own child after the button.
        let types: Set<XCUIElement.ElementType> = [.staticText, .button, .switch, .link, .textField]
        for (frame, extra) in screens {
            let app = open(frame, extra)
            let elements = app.descendants(matching: .any).allElementsBoundByIndex
                .filter { types.contains($0.elementType) && !$0.label.isEmpty && !$0.frame.isEmpty }
            var jumps: [String] = []
            var previous: XCUIElement?
            for element in elements {
                if let before = previous, element.frame.maxY < before.frame.minY - 4 {
                    jumps.append("'\(element.label)' (y \(Int(element.frame.minY))) after '\(before.label)' (y \(Int(before.frame.minY)))")
                }
                previous = element
            }
            print("A11Y order \(frame): " + elements.prefix(14).map(\.label).joined(separator: " > "))
            jumps.forEach { print("A11Y jump \(frame): " + $0) }
            // Known issue, open item O-031: the tree lists the tab bar and pinned bottom bars before the scrolling
            // page. Strict, so this test fails once the order is fixed and the expectation must then be removed.
            XCTExpectFailure("O-031: tab bar and pinned bars come before the scrolling page in the accessibility tree")
            XCTAssertTrue(jumps.isEmpty, "\(frame): reading order jumps up:\n" + jumps.joined(separator: "\n"))
            app.terminate()
        }
    }
}

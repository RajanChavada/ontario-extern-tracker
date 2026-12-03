import Foundation

/// How many questions of a set are free: fewer than half, at most `freeMax`, none below `minSetSize`.
/// Mirrors freeCount and isShowable in assets/rules.js. shared/fixtures/free-sample.json pins both.
nonisolated enum FreeSample {
    static func count(_ n: Int) -> Int {
        let limits = Contract.shared.questions
        return n >= limits.minSetSize ? min(limits.freeMax, (n - 1) / 2) : 0
    }

    /// A set with fewer than `minSetSize` questions is not shown anywhere.
    static func isShowable(_ n: Int) -> Bool {
        n >= Contract.shared.questions.minSetSize
    }
}

import Foundation
import Testing
@testable import ExternInsider

/// The pass content bundled in the app (shared/generated/pass-content.json) and the App Store purchase that opens it.

@Test func theBundledPassContentIsTheRealSetsAndTheGuide() throws {
    let content = try #require(QuestionsClient.bundledContent, "pass-content.json is in the app and decodes")
    #expect(content.sets.count >= 6)
    for set in content.sets {
        #expect(set.info.scope == .general, "\(set.id)")
        #expect(!set.info.isSample, "\(set.id): a real set is never a sample")
        #expect((8...12).contains(set.questions.count), "\(set.id)")
        #expect(set.publicView() != nil, "\(set.id) keeps the free-sample rule")
        for question in set.questions {
            #expect((3...5).contains(question.tips?.count ?? 0), "\(set.id) \(question.id) has tips")
        }
    }
    let index = Set(QuestionsClient.bundledIndex().map(\.id))
    #expect(Set(content.sets.map(\.id)).isSubset(of: index), "every bundled set has its public view in the index")
    #expect(content.guide.sections.count >= 9)
    #expect(content.guide.sections.allSatisfy { !$0.blocks.isEmpty })
}

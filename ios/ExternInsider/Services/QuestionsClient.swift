import Foundation

@MainActor protocol QuestionsServing: AnyObject {
    /// The public view of every set the app can show without asking the server: free questions and locked counts.
    func publicSets() -> [PublicSet]
    /// The full sets, for a pass holder: the server's when it answers with them, else the ones bundled in the app.
    func fullSets(appleTransaction: String?) async -> [QuestionSet]?
    /// The sets and the guide bundled in the app. The caller opens them only with an active pass.
    func bundled() -> PassContent?
}

/// The real questions service. Public views come from the bundled index. Full sets come from the API when it
/// answers with them, and otherwise from pass-content.json in the app, so a purchase works with no server.
/// A Debug build also carries the sample sets, so the demo screens can be seen without a server.
final class QuestionsClient: QuestionsServing {
    private let base: URL?
    private let session: URLSession

    init(base: URL? = AppConfig.current.apiBaseURL, session: URLSession = .shared) {
        self.base = base
        self.session = session
    }

    func publicSets() -> [PublicSet] {
        var sets = QuestionsClient.bundledIndex()
        #if DEBUG
        let known = Set(sets.map(\.id))
        sets += QuestionsClient.bundledSamples().compactMap { $0.publicView() }.filter { !known.contains($0.id) }
        #endif
        return sets.filter(\.isShowable)
    }

    func fullSets(appleTransaction: String?) async -> [QuestionSet]? {
        if let base, let sets = await serverSets(base, appleTransaction: appleTransaction) { return sets }
        var sets = QuestionsClient.bundledContent?.sets ?? []
        #if DEBUG
        sets += QuestionsClient.bundledSamples()
        #endif
        return sets
    }

    func bundled() -> PassContent? { QuestionsClient.bundledContent }

    /// nil when the server cannot be reached or does not answer with the full sets.
    private func serverSets(_ base: URL, appleTransaction: String?) async -> [QuestionSet]? {
        var request = URLRequest(url: base.appendingPathComponent("api/questions"))
        request.cachePolicy = .reloadIgnoringLocalCacheData
        if let token = Keychain.load() { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let appleTransaction { request.setValue(appleTransaction, forHTTPHeaderField: AccountClient.appleHeader) }
        guard let (data, response) = try? await session.data(for: request),
              (response as? HTTPURLResponse)?.statusCode == 200,
              case .full(let sets)? = try? JSONDecoder().decode(QuestionsReply.self, from: data) else { return nil }
        return sets
    }

    /// pass-content.json, read once. nil only if the file is missing or broken, which the tests catch.
    nonisolated static let bundledContent: PassContent? = {
        guard let url = Bundle.main.url(forResource: "pass-content", withExtension: "json"),
              let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(PassContent.self, from: data)
    }()

    /// questions-index.json is optional: without it every hospital shows "not generated yet".
    nonisolated static func bundledIndex() -> [PublicSet] {
        guard let url = Bundle.main.url(forResource: "questions-index", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let index = try? JSONDecoder().decode(QuestionsIndex.self, from: data) else { return [] }
        return index.sets
    }

    #if DEBUG
    /// The sample sets from content/questions/sample, copied into Debug builds only.
    nonisolated static func bundledSamples() -> [QuestionSet] {
        let urls = Bundle.main.urls(forResourcesWithExtension: "json", subdirectory: "samples") ?? []
        return urls.sorted { $0.lastPathComponent < $1.lastPathComponent }.compactMap { url in
            (try? Data(contentsOf: url)).flatMap { try? JSONDecoder().decode(QuestionSet.self, from: $0) }
        }
    }
    #endif
}

#if DEBUG
/// Serves fixed sets with no network, for tests and demo launches. Debug builds only.
final class FakeQuestionsClient: QuestionsServing {
    private let sets: [QuestionSet]

    init(sets: [QuestionSet] = (QuestionsClient.bundledContent?.sets ?? []) + QuestionsClient.bundledSamples()) {
        self.sets = sets
    }

    func publicSets() -> [PublicSet] {
        sets.compactMap { $0.publicView() }
    }

    func fullSets(appleTransaction: String?) async -> [QuestionSet]? {
        sets
    }

    func bundled() -> PassContent? { QuestionsClient.bundledContent }
}
#endif

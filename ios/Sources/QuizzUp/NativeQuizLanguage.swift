import Foundation

enum NativeQuizLanguage {
    static func normalized(_ language: String?) -> String { language == "en" ? "en" : "fr" }

    private static let localizedActions: Set<String> = [
        "identify", "solo", "join", "create_room", "join_room", "accept_room_invite", "start_room", "rematch",
        "challenge_create", "challenge_respond", "set_language"
    ]

    /// Capture the preference before queuing an action, then keep it on replay.
    static func payload(_ payload: [String: Any], language: String) -> [String: Any] {
        guard let action = payload["type"] as? String, localizedActions.contains(action) else { return payload }
        var result = payload
        result["lang"] = normalized(payload["lang"] as? String ?? language)
        return result
    }

    static func topicTitle(french: String, english: String?, backend: String, language: String) -> String {
        guard normalized(language) == "en" else { return french }
        // A nonempty bundled englishLabel may still be French. Successful EN
        // catalog responses are authoritative about the available quiz's title.
        if !backend.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return backend }
        if let english, !english.isEmpty { return english }
        return backend
    }

    /// Navigation routes and messages retain keys across a language change;
    /// their old Category value is not a label from the newly loaded catalog.
    static func catalogTitle(key: String, categories: [Category], french: String, english: String?, language: String) -> String {
        topicTitle(french: french, english: english ?? key,
                   backend: categories.first { $0.key == key }?.label ?? "", language: language)
    }

    static func topicDescription(french: String?, english: String?, title: String, language: String) -> String? {
        guard normalized(language) == "en" else { return french }
        if let english, !english.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return english }
        return "Test your knowledge of \(title)."
    }
}

/// A same-language refresh can also arrive out of order, so compare request IDs.
struct NativeQuizCatalogRequest: Equatable {
    private let id = UUID()
    let language: String

    init(language: String) { self.language = NativeQuizLanguage.normalized(language) }

    func url(host: String) -> URL? {
        var components = URLComponents()
        components.scheme = "https"
        components.host = host
        components.path = "/categories"
        components.queryItems = [URLQueryItem(name: "lang", value: language)]
        return components.url
    }

    func isCurrent(_ request: Self?, language: String) -> Bool {
        self == request && self.language == NativeQuizLanguage.normalized(language)
    }
}

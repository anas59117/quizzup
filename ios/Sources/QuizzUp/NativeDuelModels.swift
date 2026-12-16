import Foundation

struct NativeDuelScore: Codable, Equatable {
    let id: String
    let score: Int
}

struct NativeDuelOutcome: Codable, Equatable {
    let id: String
    let outcome: String
}

struct NativeDuelResult: Codable, Equatable {
    let gameId: String
    var category: String?
    let scores: [NativeDuelScore]
    var outcomes: [NativeDuelOutcome]? = nil
    var reason: String? = nil

    func score(for id: String?) -> Int? {
        guard let id else { return nil }
        return scores.first { $0.id == id }?.score
    }

    func outcome(for id: String?) -> String? {
        guard let id, let mine = score(for: id) else { return nil }
        if let outcome = outcomes?.first(where: { $0.id == id })?.outcome,
           ["win", "loss", "tie"].contains(outcome) { return outcome }
        // Old two-player receipts lack outcomes. Never infer a winner from a
        // partial receipt or override a server-adjudicated forfeit.
        guard outcomes?.isEmpty != false, scores.count == 2, Set(scores.map(\.id)).count == 2,
              let other = scores.first(where: { $0.id != id }) else { return nil }
        return mine == other.score ? "tie" : mine > other.score ? "win" : "loss"
    }
}

struct NativeDuelAction: Equatable {
    let id: String
    let peerID: String
    var category: String?
    var challengeID: String?
    var accept: Bool?
}

import SwiftUI

// Editorial gaming: quiet adaptive surfaces, rose actions, and a decisive score.
// Keep the event in the conversation; server state always determines its actions.
struct NativeDuelPrimaryButtonStyle: ButtonStyle {
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.isEnabled) private var enabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body.weight(.semibold)).multilineTextAlignment(.center)
            .padding(.horizontal, 14).padding(.vertical, 12)
            .frame(maxWidth: .infinity, minHeight: 48)
            .foregroundColor(colorScheme == .dark ? Theme.onGold : .white)
            .tint(colorScheme == .dark ? Theme.onGold : .white)
            .background(Theme.accent, in: RoundedRectangle(cornerRadius: 12))
            .opacity(enabled ? (configuration.isPressed ? 0.8 : 1) : 0.45)
    }
}

struct NativeDuelTopicHeading: View {
    @EnvironmentObject private var game: GameSocket
    let categoryKey: String?
    private var category: Category? {
        guard let key = categoryKey else { return nil }
        if let current = game.categories.first(where: { $0.key == key }) { return current }
        guard let entry = NativeCatalog.entry(for: key) else { return nil }
        return Category(key: key, label: entry.label, icon: entry.icon ?? "", count: 0)
    }

    var body: some View {
        HStack(spacing: 12) {
            Group {
                if let category { NativeTopicArt(category: category) }
                else {
                    RoundedRectangle(cornerRadius: 12).fill(Theme.field)
                        .overlay(Image(systemName: "gamecontroller").foregroundColor(Theme.accent))
                }
            }
            .frame(width: 64, height: 64).clipShape(RoundedRectangle(cornerRadius: 12))
            .accessibilityHidden(true)
            Text(category.map { NativeCatalog.title(for: $0, lang: game.lang) } ?? (game.lang == "fr" ? "Quiz" : "Quiz"))
                .font(.system(.title2, design: .serif).weight(.bold))
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

struct NativeDuelActionFailure: View {
    @EnvironmentObject private var game: GameSocket
    let visible: Bool

    var body: some View {
        if visible, let error = game.duelActionError {
            VStack(alignment: .leading, spacing: 4) {
                Text(error).font(.subheadline).foregroundColor(Theme.ink)
                    .accessibilityAddTraits(.updatesFrequently)
                Button(game.lang == "fr" ? "Réessayer" : "Try again") { game.retryDuelAction() }
                    .font(.subheadline.weight(.semibold)).foregroundColor(Theme.accent)
                    .frame(minHeight: 44).disabled(!game.connected)
            }
        }
    }
}

struct NativeDuelInvitationCard: View {
    @EnvironmentObject private var game: GameSocket
    let challenge: NativeChallenge
    let friend: NativeFriend
    private var fr: Bool { game.lang == "fr" }
    private var own: Bool { challenge.fromId == game.clientId }
    private var actionMatches: Bool { game.duelAction?.challengeID == challenge.id }
    private var pending: Bool { game.duelAction != nil && game.duelActionError == nil }

    var body: some View {
        TimelineView(.periodic(from: .now, by: 30)) { context in
            let expired = challenge.status == "pending" && challenge.expiresAt.map { $0 <= context.date.timeIntervalSince1970 * 1000 } == true
            VStack(alignment: .leading, spacing: 14) {
                Text(own ? (fr ? "TON INVITATION" : "YOUR INVITATION") : (fr ? "INVITATION DE \(friend.name)" : "INVITATION FROM \(friend.name)"))
                    .font(.caption.weight(.semibold)).tracking(1).textCase(.uppercase).foregroundColor(Theme.muted)
                    .fixedSize(horizontal: false, vertical: true)
                NativeDuelTopicHeading(categoryKey: challenge.category)
                Text(challenge.mode == "async" ? (fr ? "Duel à ton rythme · 6 questions" : "Play at your pace · 6 questions") : (fr ? "Duel en direct · 6 questions" : "Live duel · 6 questions"))
                    .font(.subheadline).foregroundColor(Theme.muted)
                if challenge.status == "pending" && !expired {
                    if own {
                        Label(fr ? "En attente de \(friend.name)" : "Waiting for \(friend.name)", systemImage: "clock")
                            .font(.subheadline).foregroundColor(Theme.muted)
                    } else if challenge.toId == game.clientId {
                        if challenge.mode == "async" {
                            Link(fr ? "Ouvrir ce défi sur le site" : "Open this challenge on the website", destination: URL(string: "https://\(GameSocket.frontendHost)/")!)
                                .buttonStyle(NativeDuelPrimaryButtonStyle())
                        } else {
                            Button { game.respondToChallenge(challenge.id, accept: true) } label: {
                                HStack(spacing: 8) {
                                    if actionMatches && pending { ProgressView() }
                                    Text(actionMatches && pending ? (fr ? "Ouverture…" : "Opening…") : (fr ? "Accepter et jouer" : "Accept and play"))
                                }
                            }
                            .buttonStyle(NativeDuelPrimaryButtonStyle())
                            .disabled(!game.connected || pending)
                            Button(fr ? "Pas maintenant" : "Not now") { game.respondToChallenge(challenge.id, accept: false) }
                                .font(.subheadline).foregroundColor(Theme.muted)
                                .frame(maxWidth: .infinity, minHeight: 44)
                                .buttonStyle(.plain).disabled(!game.connected || pending)
                        }
                    }
                } else {
                    Label(status(expired: expired), systemImage: expired || challenge.status == "expired" ? "clock.badge.xmark" : "checkmark.circle")
                        .font(.subheadline).foregroundColor(Theme.muted)
                }
                NativeDuelActionFailure(visible: actionMatches && !expired && challenge.status == "pending")
            }
            .padding(16).frame(maxWidth: .infinity, alignment: .leading)
            .background(Theme.card, in: RoundedRectangle(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Theme.separator))
        }
    }

    private func status(expired: Bool) -> String {
        if expired || challenge.status == "expired" { return fr ? "Invitation expirée" : "Invitation expired" }
        switch challenge.status {
        case "accepted": return fr ? "Invitation acceptée" : "Invitation accepted"
        case "completed": return fr ? "Duel terminé" : "Duel finished"
        case "declined": return fr ? "Invitation déclinée" : "Invitation declined"
        default: return fr ? "Invitation indisponible" : "Invitation unavailable"
        }
    }
}

struct NativeDuelResultCard: View {
    @EnvironmentObject private var game: GameSocket
    @Environment(\.dynamicTypeSize) private var dynamicType
    let result: NativeDuelResult
    let friend: NativeFriend
    @State private var submittedRequestID: String?
    @ScaledMetric(relativeTo: .largeTitle) private var scoreSize = 36.0
    private var fr: Bool { game.lang == "fr" }
    private var mine: Int? { result.score(for: game.clientId) }
    private var theirs: Int? { result.score(for: friend.id) }
    private var outcome: String? { result.outcome(for: game.clientId) }
    private var title: String {
        switch outcome {
        case "win": return fr ? "Victoire !" : "Victory!"
        case "loss": return fr ? "Défaite" : "Defeat"
        case "tie": return fr ? "Égalité" : "Draw"
        default: return fr ? "Duel terminé" : "Duel finished"
        }
    }
    private var available: Bool { result.category.map { key in game.categories.contains { $0.key == key } } == true }
    private var actionMatches: Bool { submittedRequestID != nil && game.duelAction?.id == submittedRequestID }
    private var pending: Bool { game.duelAction != nil && game.duelActionError == nil }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(fr ? "DUEL TERMINÉ" : "DUEL FINISHED")
                .font(.caption.weight(.semibold)).tracking(1).foregroundColor(Theme.muted)
            NativeDuelTopicHeading(categoryKey: result.category)
            Text(title).font(.system(.largeTitle, design: .serif).weight(.bold))
                .fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
            if dynamicType.isAccessibilitySize {
                VStack(spacing: 18) {
                    player(name: fr ? "Toi" : "You", avatar: game.avatar, score: mine)
                    player(name: friend.name, avatar: friend.avatar, score: theirs)
                }
            } else {
                HStack(alignment: .top, spacing: 12) {
                    player(name: fr ? "Toi" : "You", avatar: game.avatar, score: mine)
                    Text("–").font(.title2).foregroundColor(Theme.muted).padding(.top, 44)
                    player(name: friend.name, avatar: friend.avatar, score: theirs)
                }
            }
            if ["opponent_disconnected", "opponent_left", "forfeit"].contains(result.reason ?? "") {
                Text(fr ? "Duel terminé par forfait." : "Duel ended by forfeit.")
                    .font(.caption).foregroundColor(Theme.muted)
            }
            if game.categories.isEmpty {
                Text(fr ? "Chargement des quiz…" : "Loading quizzes…")
                    .font(.caption).foregroundColor(Theme.muted)
            } else if available {
                Button {
                    if let category = result.category {
                        game.challengeFriend(friend.id, category: category)
                        submittedRequestID = game.duelAction?.id
                    }
                } label: {
                    HStack(spacing: 8) {
                        if actionMatches && pending { ProgressView() }
                        Text(actionMatches && pending ? (fr ? "Envoi…" : "Sending…") : (fr ? "Rejouer" : "Play again"))
                    }
                }
                .buttonStyle(NativeDuelPrimaryButtonStyle()).disabled(!game.connected || pending)
                .accessibilityHint(fr ? "Proposer une nouvelle partie à \(friend.name)" : "Invite \(friend.name) to a new game")
            } else {
                Text(fr ? "Ce quiz n’est plus disponible." : "This quiz is no longer available.")
                    .font(.caption).foregroundColor(Theme.muted)
            }
            NativeDuelActionFailure(visible: actionMatches)
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading)
        .foregroundColor(Theme.ink)
        .background(Theme.card, in: RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Theme.separator))
    }

    private func player(name: String, avatar: String, score: Int?) -> some View {
        VStack(spacing: 6) {
            NativePlayerPortrait(avatar: avatar, size: 38)
            Text(score.map(String.init) ?? "—")
                .font(.system(size: scoreSize, weight: .bold, design: .serif)).monospacedDigit()
                .minimumScaleFactor(0.7).lineLimit(1)
            Text(name).font(.subheadline).multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .combine)
    }
}

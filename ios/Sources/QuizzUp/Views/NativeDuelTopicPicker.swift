import SwiftUI

struct NativeDuelTopicPicker: View {
    @EnvironmentObject private var game: GameSocket
    @Environment(\.dismiss) private var dismiss
    let friend: NativeFriend
    var preferredCategory: Category?
    @State private var query = ""
    @State private var selectedKey: String?
    @State private var submittedKey: String?
    @State private var submittedRequestID: String?
    private var fr: Bool { game.lang == "fr" }
    private var pending: Bool { game.duelAction != nil && game.duelActionError == nil }
    private var matchingAction: Bool {
        game.duelAction?.peerID == friend.id && game.duelAction?.challengeID == nil
            && game.duelAction?.category == submittedKey && submittedKey != nil
    }
    private var categories: [Category] {
        let popular = [preferredCategory?.key, "harry_potter", "drapeaux", "spider_man", "minecraft"].compactMap { $0 }
        let needle = query.trimmingCharacters(in: .whitespacesAndNewlines)
        return game.categories.filter { category in
            needle.isEmpty || NativeCatalog.title(for: category, lang: game.lang).localizedStandardContains(needle)
        }.sorted { first, second in
            if needle.isEmpty {
                let a = popular.firstIndex(of: first.key) ?? Int.max
                let b = popular.firstIndex(of: second.key) ?? Int.max
                if a != b { return a < b }
            }
            return NativeCatalog.title(for: first, lang: game.lang).localizedStandardCompare(NativeCatalog.title(for: second, lang: game.lang)) == .orderedAscending
        }
    }
    private var selectedAvailable: Bool { selectedKey.map { key in game.categories.contains { $0.key == key } } == true }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                VStack(alignment: .leading, spacing: 12) {
                    Text(fr ? "Pour jouer avec \(friend.name)" : "Play with \(friend.name)")
                        .font(.subheadline).foregroundColor(Theme.muted)
                        .fixedSize(horizontal: false, vertical: true)
                    HStack(spacing: 10) {
                        Image(systemName: "magnifyingglass").foregroundColor(Theme.muted).accessibilityHidden(true)
                        TextField(fr ? "Rechercher un quiz" : "Search quizzes", text: $query)
                            .textInputAutocapitalization(.never).autocorrectionDisabled()
                            .accessibilityLabel(fr ? "Rechercher un quiz" : "Search quizzes")
                        if !query.isEmpty {
                            Button { query = "" } label: {
                                Image(systemName: "xmark.circle.fill").frame(width: 44, height: 44)
                            }.buttonStyle(.plain).foregroundColor(Theme.muted)
                                .accessibilityLabel(fr ? "Effacer la recherche" : "Clear search")
                        }
                    }
                    .padding(.leading, 14).padding(.trailing, 4).frame(minHeight: 48)
                    .background(Theme.field, in: RoundedRectangle(cornerRadius: 12))
                }
                .padding(.horizontal, 16).padding(.bottom, 12)
                List {
                    if categories.isEmpty {
                        Text(game.categories.isEmpty ? (fr ? "Les quiz sont indisponibles pour le moment." : "Quizzes are unavailable right now.") : (fr ? "Aucun quiz ne correspond à ta recherche." : "No quiz matches your search."))
                            .font(.body).foregroundColor(Theme.muted).padding(.vertical, 16)
                            .listRowBackground(Color.clear).listRowSeparator(.hidden)
                    }
                    ForEach(categories) { category in topicRow(category) }
                }
                .listStyle(.plain).scrollContentBackground(.hidden)
                .scrollDismissesKeyboard(.interactively)
            }
            .background(Theme.paper).foregroundColor(Theme.ink)
            .navigationTitle(fr ? "Choisir un quiz" : "Choose a quiz")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(fr ? "Fermer" : "Close") { dismiss() }.frame(minHeight: 44).disabled(pending)
                }
            }
            .safeAreaInset(edge: .bottom, spacing: 0) { invitationFooter }
        }
        .presentationDetents([.large]).presentationDragIndicator(.visible)
        .interactiveDismissDisabled(pending)
        .onAppear {
            if selectedKey == nil { selectedKey = preferredCategory?.key ?? categories.first?.key }
        }
        .onChange(of: game.duelAction?.id) { _ in trackRequest() }
        .onChange(of: game.lastConfirmedDuelRequestID) { confirmed in
            if let submittedRequestID, confirmed == submittedRequestID { dismiss() }
        }
    }

    private func topicRow(_ category: Category) -> some View {
        let selected = selectedKey == category.key
        return Button {
            selectedKey = category.key
        } label: {
            HStack(spacing: 12) {
                NativeTopicArt(category: category).frame(width: 64, height: 64)
                    .clipShape(RoundedRectangle(cornerRadius: 10)).accessibilityHidden(true)
                Text(NativeCatalog.title(for: category, lang: game.lang))
                    .font(.system(.headline, design: .serif))
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: selected ? "checkmark.circle.fill" : "circle")
                    .font(.title3).foregroundColor(selected ? Theme.accent : Theme.controlBorder)
                    .accessibilityHidden(true)
            }
            .padding(10).frame(maxWidth: .infinity, minHeight: 84)
            .background(Theme.card, in: RoundedRectangle(cornerRadius: 14))
            .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(selected ? Theme.accent : Theme.separator, lineWidth: selected ? 2 : 1))
            .contentShape(RoundedRectangle(cornerRadius: 14))
        }
        .buttonStyle(.plain).foregroundColor(Theme.ink).disabled(pending)
        .accessibilityLabel(NativeCatalog.title(for: category, lang: game.lang))
        .accessibilityAddTraits(selected ? .isSelected : [])
        .listRowBackground(Color.clear).listRowSeparator(.hidden)
        .listRowInsets(EdgeInsets(top: 4, leading: 16, bottom: 4, trailing: 16))
    }

    private var invitationFooter: some View {
        VStack(alignment: .leading, spacing: 10) {
            NativeDuelActionFailure(visible: matchingAction)
            Button {
                guard let selectedKey else { return }
                submittedKey = selectedKey
                submittedRequestID = nil
                game.challengeFriend(friend.id, category: selectedKey)
                trackRequest()
            } label: {
                HStack(spacing: 8) {
                    if matchingAction && pending { ProgressView() }
                    Text(matchingAction && pending ? (fr ? "Envoi de l’invitation…" : "Sending invitation…") : (fr ? "Inviter \(friend.name)" : "Invite \(friend.name)"))
                }
            }
            .buttonStyle(NativeDuelPrimaryButtonStyle())
            .disabled(!game.connected || !selectedAvailable || pending)
            if !game.connected {
                Text(fr ? "Reconnecte-toi pour envoyer une invitation." : "Reconnect to send an invitation.")
                    .font(.caption).foregroundColor(Theme.muted)
            }
        }
        .padding(16).background(Theme.paper)
        .overlay(alignment: .top) { Theme.separator.frame(height: 1) }
    }

    private func trackRequest() {
        if matchingAction { submittedRequestID = game.duelAction?.id }
    }
}

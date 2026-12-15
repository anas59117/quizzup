import SwiftUI

struct NativeAddFriendSheet: View {
    @EnvironmentObject var game: GameSocket
    @Environment(\.dismiss) private var dismiss
    @State private var query = ""
    @FocusState private var focused: Bool
    private var fr: Bool { game.lang == "fr" }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    HStack {
                        TextField(fr ? "Ex. Alex" : "e.g. Alex", text: $query)
                            .textContentType(.nickname).textInputAutocapitalization(.never)
                            .autocorrectionDisabled().focused($focused)
                            .accessibilityLabel(fr ? "Pseudo de ton ami" : "Your friend's player name")
                            .submitLabel(.search).onSubmit { game.searchFriends(query) }
                        if !query.isEmpty {
                            Button { query = ""; focused = true } label: {
                                Image(systemName: "xmark.circle.fill").frame(width: 44, height: 44)
                            }.buttonStyle(.plain).foregroundColor(Theme.muted)
                                .accessibilityLabel(fr ? "Effacer la recherche" : "Clear search")
                        }
                    }.frame(minHeight: 44)
                } header: {
                    Text(fr ? "Pseudo de ton ami" : "Your friend's player name")
                } footer: {
                    Text(fr ? "Saisis son pseudo, puis touche Ajouter à côté de son profil." : "Enter their player name, then tap Add next to their profile.")
                }
                if !game.friendSearch.query.isEmpty {
                    Section(fr ? "Joueurs" : "Players") {
                        if game.friendSearch.loading {
                            HStack(spacing: 10) {
                                ProgressView()
                                Text(fr ? "Recherche…" : "Searching…")
                            }.frame(minHeight: 44).accessibilityElement(children: .combine)
                        } else if let error = game.friendSearch.error {
                            Text(error).font(.subheadline).foregroundColor(Theme.accent)
                            Button(fr ? "Réessayer" : "Try again") { game.searchFriends(query) }
                                .frame(minHeight: 44)
                        } else if game.friendSearch.players.isEmpty {
                            Text(fr ? "Aucun joueur trouvé. Vérifie le pseudo de ton ami." : "No players found. Check your friend's player name.")
                                .font(.subheadline).foregroundColor(Theme.muted)
                        } else {
                            ForEach(game.friendSearch.players) { player in
                                ViewThatFits(in: .horizontal) {
                                    HStack(spacing: 12) {
                                        identity(player).fixedSize(horizontal: true, vertical: false)
                                        Spacer(minLength: 8)
                                        action(player)
                                    }
                                    VStack(alignment: .leading, spacing: 8) {
                                        identity(player)
                                        action(player)
                                    }
                                }.padding(.vertical, 4)
                            }
                        }
                    }
                }
                if let error = game.friendSearch.actionError {
                    Text(error).font(.subheadline).foregroundColor(Theme.accent)
                        .accessibilityAddTraits(.updatesFrequently)
                }
            }
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle(fr ? "Ajouter un ami" : "Add a friend")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button(fr ? "Fermer" : "Done") { dismiss() }.frame(minHeight: 44)
                }
            }
            .onAppear {
                game.friendSearch = NativeFriendSearchState()
                focused = true
                if !game.connected { game.requestProfile() }
                #if DEBUG && STORE_CAPTURE
                applyCapture()
                #endif
            }
            .onChange(of: query) { value in
                if value.count > 20 { query = String(value.prefix(20)) }
                game.prepareFriendSearch(query)
            }
            .task(id: query) {
                #if DEBUG && STORE_CAPTURE
                if StoreCaptureConfiguration.enabled { return }
                #endif
                guard !query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
                do { try await Task.sleep(nanoseconds: 300_000_000) } catch { return }
                guard !Task.isCancelled else { return }
                game.searchFriends(query)
            }
            .onChange(of: game.connected) { connected in
                #if DEBUG && STORE_CAPTURE
                if StoreCaptureConfiguration.enabled { return }
                #endif
                if connected { game.searchFriends(query) }
            }
            .onDisappear { game.friendSearch = NativeFriendSearchState() }
        }.tint(Theme.accent).foregroundColor(Theme.ink)
        #if DEBUG && STORE_CAPTURE
        .dynamicTypeSize(StoreCaptureConfiguration.options?.screen == "friend-search-large" ? .accessibility3 : .large)
        #endif
    }

    #if DEBUG && STORE_CAPTURE
    private func applyCapture() {
        guard let screen = StoreCaptureConfiguration.options?.screen, screen.hasPrefix("friend-search") else { return }
        query = screen == "friend-search-empty" ? "Nobody" : "Sam"
        focused = false; game.connected = true
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: 100_000_000)
            game.friendSearch = NativeFriendSearchState(query: query, players: screen == "friend-search-empty" ? [] : [
                .init(id: "demo-owl", name: "Sam", avatar: "owl", relationship: .none),
                .init(id: "demo-fox", name: "Sam", avatar: "fox", relationship: .incoming),
                .init(id: "demo-cat", name: "Samira", avatar: "cat", relationship: .outgoing),
                .init(id: "demo-robot", name: "Samantha", avatar: "robot", relationship: .friends),
            ])
        }
    }
    #endif

    private func identity(_ player: NativeFriendSearchResult) -> some View {
        HStack(spacing: 12) {
            NativePlayerPortrait(avatar: player.avatar, size: 44).accessibilityHidden(true)
            Text(player.name).font(.headline).lineLimit(2)
                .fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(accessibleName(player))
    }

    private func accessibleName(_ player: NativeFriendSearchResult) -> String {
        let names = ["robot": fr ? "robot" : "robot", "fox": fr ? "renard" : "fox",
                     "cat": fr ? "chat" : "cat", "brain": fr ? "cerveau" : "brain",
                     "astronaut": fr ? "astronaute" : "astronaut", "ninja": "ninja",
                     "dragon": "dragon", "owl": fr ? "hibou" : "owl",
                     "ghost": fr ? "fantôme" : "ghost", "lion": "lion"]
        let avatar = player.avatar.hasPrefix("/profile-photos/") ? (fr ? "photo de profil" : "profile photo")
            : names[NativeAvatarCatalogue.portraitID(for: player.avatar)] ?? (fr ? "personnalisé" : "custom")
        return fr ? "\(player.name), avatar \(avatar)" : "\(player.name), \(avatar) avatar"
    }

    @ViewBuilder private func action(_ player: NativeFriendSearchResult) -> some View {
        if game.friendSearch.sending[player.id] != nil {
            HStack(spacing: 8) {
                ProgressView()
                Text(fr ? "Envoi…" : "Sending…")
            }.font(.subheadline).frame(minHeight: 44)
        } else if player.relationship == .friends || player.relationship == .outgoing {
            Label(player.relationship == .friends ? (fr ? "Amis" : "Friends") : (fr ? "Demande envoyée" : "Request sent"), systemImage: "checkmark")
                .font(.subheadline).foregroundColor(Theme.muted).frame(minHeight: 44)
                .accessibilityAddTraits(.updatesFrequently)
        } else {
            Button {
                focused = false
                game.sendFriendSearchRequest(player.id)
            } label: {
                Text(player.relationship == .incoming ? (fr ? "Accepter" : "Accept") : (fr ? "Ajouter" : "Add"))
                    .font(.subheadline.weight(.semibold)).padding(.horizontal, 12).frame(minHeight: 44)
            }
            .buttonStyle(.bordered).disabled(!game.connected)
            .accessibilityLabel(player.relationship == .incoming ? (fr ? "Accepter la demande de \(accessibleName(player))" : "Accept request from \(accessibleName(player))") : (fr ? "Ajouter \(accessibleName(player))" : "Add \(accessibleName(player))"))
        }
    }
}

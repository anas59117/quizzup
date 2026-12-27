import SwiftUI

struct NativeMessagesView: View {
    @EnvironmentObject var game: GameSocket
    @FocusState private var searchFocused: Bool
    @State private var search = ""
    @State private var roomSheet: NativeRoomSheet.Mode?
    @State private var showAddFriend = false
    var onInvite: (() -> Void)?
    var onJoin: (() -> Void)?
    var preferredCategory: Category?
    private let accent = Theme.accent
    private let line = Theme.separator
    private var fr: Bool { game.lang == "fr" }
    private var peers: [NativeFriend] {
        let query = search.trimmingCharacters(in: .whitespacesAndNewlines)
        var ordered = game.conversations.map { conversation in
            game.friends.first(where: { $0.id == conversation.id }) ?? conversation.peer
        }
        let existing = Set(ordered.map(\.id))
        ordered.append(contentsOf: game.friends.filter { !existing.contains($0.id) })
        return ordered.filter { query.isEmpty || $0.name.localizedCaseInsensitiveContains(query) }
    }

    var body: some View {
        VStack(spacing: 0) {
            header
            searchField
                .padding(.horizontal, 20).padding(.bottom, 16)
            Rectangle().fill(line).frame(height: 1)
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    if let error = game.socialError {
                        Text(error).font(.subheadline).foregroundColor(accent).padding(.top, 12)
                            .accessibilityAddTraits(.updatesFrequently)
                    }
                    NativeRoomInvitationsView(onAccept: { roomSheet = .join })
                    if !game.friendRequests.isEmpty { requests.padding(.top, 14) }
                    if game.inboxLoading {
                        Text(fr ? "Chargement des échanges…" : "Loading conversations…")
                            .font(.system(size: 13)).foregroundColor(Theme.muted)
                            .frame(maxWidth: .infinity).padding(.vertical, 24)
                    } else if peers.isEmpty {
                        if search.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                            emptyState
                        } else {
                            Text(fr ? "Aucune conversation ne correspond à votre recherche." : "No conversations match your search.")
                                .font(.system(size: 14)).foregroundColor(Theme.muted)
                                .frame(maxWidth: .infinity).padding(.vertical, 24)
                        }
                    }
                    ForEach(peers) { friend in conversationRow(friend) }
                    NativeFriendInviteButtons(
                        accent: accent, fill: Theme.brand, line: accent, filledInk: .white,
                        onInvite: { if let onInvite { onInvite() } else { roomSheet = .create } },
                        onJoin: { if let onJoin { onJoin() } else { roomSheet = .join } }
                    ).padding(.top, 16)
                }
                .padding(.horizontal, 20).padding(.top, 20).padding(.bottom, 24)
                .frame(maxWidth: 600).frame(maxWidth: .infinity)
            }
            .scrollDismissesKeyboard(.interactively)
            .clipped()
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Theme.contentBackground.ignoresSafeArea())
        .foregroundColor(Theme.ink)

        .onAppear {
            game.requestInbox()
            #if DEBUG && STORE_CAPTURE
            if StoreCaptureConfiguration.options?.screen.hasPrefix("friend-search") == true { showAddFriend = true }
            #endif
        }
        .onChange(of: game.connected) { if $0 { game.requestInbox() } }
        .sheet(isPresented: $showAddFriend) { NativeAddFriendSheet() }
        .sheet(isPresented: Binding(get: { roomSheet != nil }, set: { if !$0 { roomSheet = nil } })) {
            if let roomSheet { NativeRoomSheet(category: nil, mode: roomSheet) }
        }
    }

    private var header: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 12) {
                heading
                Spacer(minLength: 0)
                addFriendButton.fixedSize(horizontal: true, vertical: false)
            }
            VStack(alignment: .leading, spacing: 8) {
                heading
                addFriendButton
            }.frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.horizontal, 16).padding(.vertical, 18)
        .frame(maxWidth: 600).frame(maxWidth: .infinity)
    }

    private var heading: some View {
        Text("Messages").font(.system(size: 28, weight: .bold)).tracking(-0.8)
            .fixedSize(horizontal: true, vertical: false)
            .accessibilityAddTraits(.isHeader)
    }

    private var addFriendButton: some View {
        Button {
            searchFocused = false
            showAddFriend = true
        } label: {
            Label(fr ? "Ajouter un ami" : "Add a friend", systemImage: "person.badge.plus")
                .font(.subheadline.weight(.semibold))
                .padding(.horizontal, 12).frame(minHeight: 44)
                .foregroundColor(accent)
                .background(accent.opacity(0.10), in: RoundedRectangle(cornerRadius: 12))
        }
        .buttonStyle(.plain)
        .accessibilityHint(fr ? "Rechercher un ami par son pseudo" : "Find a friend by player name")
    }

    private var searchField: some View {
        HStack(spacing: 10) {
            Image(systemName: "magnifyingglass").font(.system(size: 16, weight: .medium))
                .foregroundColor(Theme.muted).accessibilityHidden(true)
            TextField("", text: $search, prompt: Text(fr ? "Rechercher une conversation" : "Search conversations").foregroundColor(Theme.muted))
                .font(.system(size: 16)).textInputAutocapitalization(.never)
                .autocorrectionDisabled().focused($searchFocused)
                .accessibilityLabel(fr ? "Rechercher une conversation" : "Search conversations")
            if !search.isEmpty {
                Button { search = "" } label: {
                    Image(systemName: "xmark.circle.fill").foregroundColor(Theme.muted)
                        .frame(width: 36, height: 44)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(fr ? "Effacer la recherche" : "Clear search")
            }
        }
        .padding(.horizontal, 14).frame(minHeight: 50)
        .background(Theme.field, in: RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(searchFocused ? accent : line))
    }

    private var emptyState: some View {
        VStack(spacing: 0) {
            RoundedRectangle(cornerRadius: 26).fill(Theme.accent.opacity(0.12))
                .frame(width: 76, height: 76).rotationEffect(.degrees(-5))
                .overlay {
                    Image(systemName: "bubble.left").font(.system(size: 32, weight: .medium))
                        .foregroundColor(accent)
                }
                .accessibilityHidden(true)
                .padding(.bottom, 22)
            Text(fr ? "Les belles rivalités commencent ici." : "Great rivalries start here.")
                .font(.system(size: 23, weight: .bold)).tracking(-0.6)
                .accessibilityAddTraits(.isHeader).padding(.bottom, 12)
            Text(fr ? "Retrouve tes amis par leur pseudo pour échanger et vous défier." : "Find friends by player name to chat and challenge each other.")
                .font(.system(size: 14)).foregroundColor(Theme.muted).lineSpacing(4)
        }
        .multilineTextAlignment(.center)
        .padding(.horizontal, 12).padding(.top, 50).padding(.bottom, 28)
        .frame(maxWidth: 330).frame(maxWidth: .infinity)
    }

    private var requests: some View {
        DisclosureGroup(fr ? "Demandes d’amis (\(game.friendRequests.count))" : "Friend requests (\(game.friendRequests.count))") {
            ForEach(game.friendRequests) { friend in
                HStack(spacing: 8) {
                    NativePlayerPortrait(avatar: friend.avatar, size: 38)
                    Text(friend.name).font(.headline)
                    Spacer()
                    Button { game.respondToFriend(friend.id, accept: true) } label: {
                        Image(systemName: "checkmark").frame(width: 44, height: 44)
                    }.accessibilityLabel(fr ? "Accepter \(friend.name)" : "Accept \(friend.name)")
                    Button { game.respondToFriend(friend.id, accept: false) } label: {
                        Image(systemName: "xmark").frame(width: 44, height: 44)
                    }.accessibilityLabel(fr ? "Refuser \(friend.name)" : "Decline \(friend.name)")
                }
            }
        }.font(.subheadline.weight(.semibold)).tint(accent)
    }

    private func conversationRow(_ friend: NativeFriend) -> some View {
        let conversation = game.conversations.first(where: { $0.id == friend.id })
        let online = friend.online == true
        return VStack(spacing: 0) {
            NavigationLink(value: NativeBrowseRoute.message(friend, preferredCategory: preferredCategory)) {
                HStack(spacing: 12) {
                    NativePlayerPortrait(avatar: friend.avatar, size: 52)
                        .overlay(alignment: .bottomTrailing) {
                            if online { Circle().fill(Theme.green).frame(width: 10, height: 10).overlay(Circle().strokeBorder(Theme.paper, lineWidth: 2)) }
                        }
                    VStack(alignment: .leading, spacing: 4) {
                        Text(friend.name).font(.system(size: 16, weight: .bold)).tracking(-0.2)
                        Text(preview(for: conversation)).font(.system(size: 14)).foregroundColor(Theme.muted).lineLimit(1)
                        Text(online ? (fr ? "En ligne" : "Online") : (fr ? "Hors ligne" : "Offline"))
                            .font(.system(size: 11)).foregroundColor(Theme.muted)
                    }
                    Spacer(minLength: 0)
                    if let conversation {
                        VStack(alignment: .trailing, spacing: 6) {
                            Text(conversation.lastMessage.date.formatted(date: .omitted, time: .shortened))
                                .font(.system(size: 11)).foregroundColor(Theme.muted)
                            if conversation.unread > 0 {
                                Text("\(min(99, conversation.unread))").font(.caption.bold())
                                    .padding(.horizontal, 7).padding(.vertical, 4)
                                    .foregroundColor(.white).background(Theme.brand, in: Capsule())
                            }
                        }
                    }
                }.padding(.vertical, 18).contentShape(Rectangle())
            }.buttonStyle(.plain)
            Rectangle().fill(line).frame(height: 1)
        }
    }

    private func preview(for conversation: NativeConversation?) -> String {
        guard let last = conversation?.lastMessage else { return fr ? "Commencer un échange" : "Start a conversation" }
        if last.kind == "text" { return last.text }
        if let result = last.result {
            switch result.outcomes?.first(where: { $0.id == game.clientId })?.outcome {
            case "win": return fr ? "Victoire ! Voir le résultat du duel" : "Victory! View the duel result"
            case "loss": return fr ? "Défaite · Voir le résultat du duel" : "Defeat · View the duel result"
            case "tie": return fr ? "Égalité · Voir le résultat du duel" : "Draw · View the duel result"
            default: return fr ? "Résultat du duel" : "Duel result"
            }
        }
        if let challenge = last.challenge {
            switch challenge.status {
            case "completed": return fr ? "Duel terminé" : "Duel finished"
            case "expired": return fr ? "Invitation expirée" : "Invitation expired"
            case "declined": return fr ? "Invitation déclinée" : "Invitation declined"
            case "accepted": return fr ? "Invitation acceptée" : "Invitation accepted"
            default: return fr ? "Invitation à jouer" : "Invitation to play"
            }
        }
        return fr ? "Résultat du duel" : "Duel result"
    }
}

struct NativeFriendInviteButtons: View {
    @EnvironmentObject var game: GameSocket
    var accent: Color = Theme.ink
    var fill: Color = Theme.field
    var line: Color = Theme.separator
    var filledInk: Color = Theme.ink
    let onInvite: () -> Void
    let onJoin: () -> Void
    private var fr: Bool { game.lang == "fr" }

    var body: some View {
        HStack(spacing: 10) {
            action(fr ? "Inviter des amis" : "Invite friends", filled: true, handler: onInvite)
            action(fr ? "J’ai un code" : "I have a code", filled: false, handler: onJoin)
        }
    }

    private func action(_ title: String, filled: Bool, handler: @escaping () -> Void) -> some View {
        Button(action: handler) {
            Text(title).font(.system(size: 14, weight: .semibold)).multilineTextAlignment(.center)
                .padding(.horizontal, 6).frame(maxWidth: .infinity, minHeight: 50)
                .foregroundColor(filled ? filledInk : accent)
                .background(filled ? fill : Color.clear, in: RoundedRectangle(cornerRadius: 15))
                .overlay(RoundedRectangle(cornerRadius: 15).strokeBorder(line))
        }.buttonStyle(.plain)
    }
}

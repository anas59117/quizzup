import SwiftUI

struct NativeRoomSheet: View {
    enum Mode: Equatable { case create, join }
    @EnvironmentObject private var game: GameSocket
    @Environment(\.dismiss) private var dismiss
    @State private var selected: Set<String> = []
    @State private var search = ""
    @State private var chosenCategory: Category?
    @State private var choosingTheme = false
    @State private var addingFriends = false
    @State private var confirmingLeave = false
    let category: Category?
    let mode: Mode
    private var fr: Bool { game.lang == "fr" }
    private var room: NativePrivateRoom? { game.privateRoom }
    private var connectedCount: Int { room?.players.filter(\.connected).count ?? 0 }
    private var pending: [NativeRoomInvitation] { room?.invitations?.filter { $0.status == .pending } ?? [] }
    private var capacity: Int { room.map { max(0, 4 - $0.players.count - pending.count) } ?? 3 }
    private var availableFriends: [NativeFriend] {
        let occupied = Set((room?.players.compactMap(\.clientId) ?? []) + pending.map { $0.target.id })
        return game.friends.filter { !occupied.contains($0.id) && (search.isEmpty || $0.name.localizedCaseInsensitiveContains(search)) }
    }
    private func copy(_ french: String, _ english: String) -> String { fr ? french : english }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                HStack {
                    Text(room == nil ? (mode == .create ? copy("Jouer avec des amis", "Play with friends") : copy("Invitations", "Invitations")) : copy("Partie entre amis", "Friend party"))
                        .font(.title2.bold()).accessibilityAddTraits(.isHeader)
                    Spacer(minLength: 4)
                    Button { if room != nil { confirmingLeave = true } else { game.leavePrivateRoom(); dismiss() } } label: {
                        Image(systemName: "xmark").frame(width: 44, height: 44)
                    }.accessibilityLabel(copy("Fermer", "Close"))
                }
                if let room {
                    lobby(room)
                    if addingFriends { friendPicker }
                } else if mode == .join {
                    NativeRoomInvitationsView()
                    if game.incomingRoomInvitations.isEmpty {
                        Label(copy("Tes invitations apparaîtront ici.", "Your invitations will appear here."), systemImage: "envelope")
                            .foregroundColor(Theme.muted).padding(.vertical, 24)
                        Button(copy("Actualiser", "Refresh")) { game.requestRoomInvitations() }.frame(minHeight: 44)
                    }
                } else {
                    Text(copy("Choisis jusqu’à 3 amis.", "Choose up to 3 friends.")).foregroundColor(Theme.muted)
                    themeRow
                    friendPicker
                }
                if game.roomPending || game.roomInvitationAction != nil { ProgressView().frame(maxWidth: .infinity) }
                if let error = game.roomError {
                    Text(error).font(.subheadline).foregroundColor(Theme.accent).accessibilityAddTraits(.updatesFrequently)
                }
            }.padding(20).frame(maxWidth: 560).frame(maxWidth: .infinity)
        }
        .foregroundColor(Theme.ink).tint(Theme.accent)
        .background(Theme.contentBackground.ignoresSafeArea())
        .presentationDetents([.large])
        .interactiveDismissDisabled(room != nil)
        .onAppear {
            chosenCategory = category; game.roomScreenOpen = true
            game.requestRoomInvitations(); game.requestProfile()
        }
        .onDisappear { game.dismissPrivateRoomScreen() }
        .onChange(of: game.stage) { stage in if stage == .roundIntro || stage == .question { dismiss() } }
        .onChange(of: game.privateRoom?.code) { _ in selected = []; addingFriends = false }
        .onChange(of: game.roomPending) { pending in
            if !pending, game.roomError == nil { selected = [] }
        }
        .confirmationDialog(copy("Quitter la partie entre amis ?", "Leave this friend party?"), isPresented: $confirmingLeave, titleVisibility: .visible) {
            Button(copy("Quitter", "Leave"), role: .destructive) { game.leavePrivateRoom(); dismiss() }
            Button(copy("Annuler", "Cancel"), role: .cancel) {}
        } message: { Text(copy("Si tu es l’hôte, la partie sera fermée.", "If you are the host, the party will close.")) }
        .sheet(isPresented: $choosingTheme) {
            NavigationStack {
                List {
                    Button(copy("Tous les thèmes", "All themes")) { choose(nil) }.frame(minHeight: 44)
                    ForEach(game.categories) { category in
                        Button(NativeCatalog.title(for: category, lang: game.lang)) { choose(category) }.frame(minHeight: 44)
                    }
                }.navigationTitle(copy("Choisir un thème", "Choose a theme"))
                    .toolbar { ToolbarItem(placement: .cancellationAction) { Button(copy("Fermer", "Close")) { choosingTheme = false } } }
            }
        }
    }

    private func choose(_ category: Category?) {
        chosenCategory = category; choosingTheme = false
        if room != nil { game.updateRoomCategory(category?.key) }
    }
    private var displayedCategory: Category? {
        if let room { return game.categories.first { $0.key == room.categoryKey } }
        return chosenCategory
    }
    private var themeRow: some View {
        HStack(spacing: 12) {
            if let key = displayedCategory?.key, let asset = NativeCatalog.entry(for: key)?.assetName {
                Image(asset).resizable().scaledToFill().frame(width: 54, height: 54).clipShape(RoundedRectangle(cornerRadius: 12)).accessibilityHidden(true)
            } else { Image(systemName: "square.grid.2x2.fill").frame(width: 54, height: 54).foregroundColor(Theme.accent) }
            Text(displayedCategory.map { NativeCatalog.title(for: $0, lang: game.lang) } ?? copy("Tous les thèmes", "All themes")).font(.headline).frame(maxWidth: .infinity, alignment: .leading)
            if room == nil || room?.isHost == true {
                Button(copy("Modifier", "Change")) { choosingTheme = true }.font(.subheadline.bold()).frame(minHeight: 44).disabled(game.roomPending)
            }
        }.padding(12).background(Theme.card, in: RoundedRectangle(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.separator))
    }

    private var friendPicker: some View {
        VStack(alignment: .leading, spacing: 12) {
            TextField(copy("Rechercher un ami", "Search friends"), text: $search)
                .textInputAutocapitalization(.never).autocorrectionDisabled().padding(12)
                .background(Theme.card, in: RoundedRectangle(cornerRadius: 12))
                .accessibilityLabel(copy("Rechercher un ami", "Search friends"))
            HStack {
                Text(copy("Mes amis", "My friends")).font(.headline)
                Spacer()
                Text(copy("\(selected.count) sélectionné(s)", "\(selected.count) selected")).font(.subheadline).foregroundColor(Theme.muted)
            }
            if availableFriends.isEmpty {
                Text(game.friends.isEmpty ? copy("Ajoute des amis depuis Messages pour les inviter.", "Add friends from Messages to invite them.") : copy("Aucun ami disponible pour cette recherche.", "No available friends match your search.")).foregroundColor(Theme.muted).padding(.vertical, 12)
            }
            ForEach(availableFriends) { friend in
                Button {
                    if selected.contains(friend.id) { selected.remove(friend.id) }
                    else if selected.count < capacity { selected.insert(friend.id) }
                } label: {
                    HStack(spacing: 12) {
                        NativePlayerPortrait(avatar: friend.avatar, size: 48)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(friend.name).font(.headline).lineLimit(1)
                            Text(friend.online == true ? copy("En ligne", "Online") : copy("Hors ligne", "Offline")).font(.subheadline).foregroundColor(Theme.muted)
                        }
                        Spacer(minLength: 4)
                        Image(systemName: selected.contains(friend.id) ? "checkmark.circle.fill" : "circle").font(.title2).foregroundColor(Theme.accent)
                    }.padding(12).frame(maxWidth: .infinity, minHeight: 72)
                        .background(selected.contains(friend.id) ? Theme.accent.opacity(0.10) : Theme.card, in: RoundedRectangle(cornerRadius: 16))
                        .overlay(RoundedRectangle(cornerRadius: 16).stroke(selected.contains(friend.id) ? Theme.accent : Theme.separator))
                }.buttonStyle(.plain).disabled(game.roomPending || (!selected.contains(friend.id) && selected.count >= capacity))
                    .accessibilityLabel(friend.name + ", " + (friend.online == true ? copy("En ligne", "Online") : copy("Hors ligne", "Offline")))
                    .accessibilityAddTraits(selected.contains(friend.id) ? .isSelected : [])
            }
            Button(copy("Inviter \(selected.count) ami(s)", "Invite \(selected.count) friend(s)")) {
                let ids = selected.sorted()
                if room != nil { game.inviteFriendsToRoom(ids) }
                else { game.createFriendParty(category: chosenCategory?.key, friendIDs: ids) }
            }.buttonStyle(PrimaryButtonStyle()).disabled(selected.isEmpty || game.roomPending)
            if room == nil { Text(copy("Vous serez \(selected.count + 1) au total.", "\(selected.count + 1) players in total.")).font(.subheadline).foregroundColor(Theme.muted).frame(maxWidth: .infinity) }
        }
    }

    private func lobby(_ room: NativePrivateRoom) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(copy("\(connectedCount)/4 présents", "\(connectedCount)/4 present")).font(.headline).foregroundColor(Theme.accent)
            Text(pending.isEmpty ? copy("Prêts à jouer ensemble", "Ready to play together") : copy("Encore \(pending.count) ami(s) attendu(s)", "Waiting for \(pending.count) friend(s)"))
                .font(.title2.bold())
            if connectedCount >= 2 { Text(copy("Tu peux déjà commencer à \(connectedCount).", "You can start with \(connectedCount) players.")).foregroundColor(Theme.muted) }
            themeRow
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
                ForEach(room.players) { player in
                    seat(name: player.name, avatar: player.avatar,
                         status: player.connected ? copy("Présent", "Joined") : copy("Reconnexion…", "Reconnecting…"), present: player.connected)
                }
                ForEach(lobbyInvitations(room)) { invitation in
                    VStack(spacing: 4) {
                        seat(name: invitation.target.name, avatar: invitation.target.avatar, status: invitationLabel(invitation.status), present: false)
                        if room.isHost {
                            Button(copy("Remplacer", "Replace")) {
                                if invitation.status == .pending { game.cancelRoomInvitation(invitation) }
                                addingFriends = true; selected = []
                            }.font(.subheadline.bold()).frame(minHeight: 44).disabled(game.roomPending)
                        }
                    }
                }
            }
            if room.isHost, capacity > 0 {
                Button(copy("Inviter d’autres amis", "Invite more friends")) { addingFriends.toggle(); selected = [] }.frame(minHeight: 44).disabled(game.roomPending)
            }
            Text(copy("6 questions · Chacun pour soi", "6 questions · Every player for themselves")).font(.subheadline).foregroundColor(Theme.muted).frame(maxWidth: .infinity)
            if room.isHost {
                Button(copy("Lancer à \(connectedCount)", "Start with \(connectedCount)")) { game.startPrivateRoom(room) }
                    .buttonStyle(PrimaryButtonStyle()).disabled(!room.canStart || connectedCount < 2 || game.roomPending || game.isStarting)
                if !pending.isEmpty {
                    Text(copy("Si tu lances, les invitations en attente seront annulées.", "Starting cancels pending invitations.")).font(.footnote).foregroundColor(Theme.muted)
                }
            } else { Text(copy("En attente de l’hôte…", "Waiting for the host…")).foregroundColor(Theme.muted) }
        }
    }
    private func invitationLabel(_ status: NativeRoomInvitation.Status) -> String {
        switch status {
        case .pending: return copy("Invitation envoyée", "Invitation sent")
        case .declined: return copy("Invitation refusée", "Invitation declined")
        case .expired: return copy("Invitation expirée", "Invitation expired")
        default: return copy("Indisponible", "Unavailable")
        }
    }
    private func lobbyInvitations(_ room: NativePrivateRoom) -> [NativeRoomInvitation] {
        let joined = Set(room.players.compactMap(\.clientId))
        let candidates = (room.invitations ?? []).filter {
            !joined.contains($0.target.id) && $0.status != .accepted && $0.status != .cancelled
        }.sorted {
            if ($0.status == .pending) != ($1.status == .pending) { return $0.status == .pending }
            return $0.createdAt > $1.createdAt
        }
        var seen = Set<String>()
        return Array(candidates.filter { seen.insert($0.target.id).inserted }.prefix(max(0, 4 - room.players.count)))
    }
    private func seat(name: String, avatar: String, status: String, present: Bool) -> some View {
        VStack(spacing: 6) {
            NativePlayerPortrait(avatar: avatar, size: 64)
            Text(name).font(.headline).lineLimit(2).multilineTextAlignment(.center)
            Label(status, systemImage: present ? "checkmark.circle.fill" : "clock").font(.caption).multilineTextAlignment(.center).foregroundColor(present ? Theme.accent : Theme.muted)
        }.frame(maxWidth: .infinity, minHeight: 144).padding(10)
            .background(Theme.card, in: RoundedRectangle(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.separator))
            .accessibilityElement(children: .ignore).accessibilityLabel(name + ", " + status)
    }
}

// Shared explicit invitation surface. Receiving an event never changes navigation.
struct NativeRoomInvitationsView: View {
    @EnvironmentObject private var game: GameSocket
    var onAccept: (() -> Void)?
    private var fr: Bool { game.lang == "fr" }
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            ForEach(game.incomingRoomInvitations) { invitation in
                VStack(alignment: .leading, spacing: 10) {
                    HStack(spacing: 10) {
                        NativePlayerPortrait(avatar: invitation.host.avatar, size: 44)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(invitation.host.name).font(.headline).lineLimit(1)
                            Text(fr ? "T’invite à une partie entre amis" : "Invites you to a friend party").font(.subheadline)
                            if let category = game.categories.first(where: { $0.key == invitation.categoryKey }) {
                                Text(NativeCatalog.title(for: category, lang: game.lang)).font(.caption).foregroundColor(Theme.muted)
                            }
                        }
                    }
                    HStack(spacing: 16) {
                        Button(fr ? "Rejoindre" : "Join") { game.respondToRoomInvitation(invitation, accept: true); onAccept?() }
                            .font(.headline).frame(minHeight: 44).disabled(!game.canAcceptRoomInvitation)
                        Button(fr ? "Refuser" : "Decline") { game.respondToRoomInvitation(invitation, accept: false) }
                            .frame(minHeight: 44).disabled(game.roomInvitationAction != nil)
                    }
                    if !game.canAcceptRoomInvitation, game.roomInvitationAction == nil {
                        Text(fr ? "Termine ta partie avant de rejoindre." : "Finish your current game before joining.").font(.footnote).foregroundColor(Theme.muted)
                    }
                }.padding(14).frame(maxWidth: .infinity, alignment: .leading)
                    .background(Theme.card, in: RoundedRectangle(cornerRadius: 16))
                    .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.accent.opacity(0.4)))
            }
        }
    }
}

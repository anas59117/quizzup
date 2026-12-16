import SwiftUI

struct NativeMessageThread: View {
    @EnvironmentObject var game: GameSocket
    @Environment(\.dynamicTypeSize) private var dynamicType
    let friend: NativeFriend
    var preferredCategory: Category?
    @State private var draft = ""
    @State private var pendingDraftID: String?
    @State private var submittedDraft = ""
    @State private var showQuizPicker = false
    private var fr: Bool { game.lang == "fr" }
    private var peer: NativeFriend { game.friends.first { $0.id == friend.id } ?? friend }
    private var messages: [NativeMessage] { game.messages[friend.id] ?? [] }

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(spacing: 16) {
                    if game.historyHasMore[friend.id] == true {
                        Button(fr ? "Messages précédents" : "Earlier messages") { game.loadEarlierMessages(friend.id) }
                            .frame(minHeight: 44).disabled(game.historyLoading)
                    }
                    if game.historyLoading { ProgressView() }
                    if let error = game.socialError {
                        Text(error).font(.subheadline).foregroundColor(Theme.muted)
                            .accessibilityAddTraits(.updatesFrequently)
                    }
                    if messages.isEmpty && !game.historyLoading {
                        VStack(spacing: 10) {
                            Text(fr ? "La prochaine rivalité commence ici." : "Your next rivalry starts here.")
                                .font(.system(.title2, design: .serif).weight(.bold))
                            Text(fr ? "Envoie un message ou choisis un quiz avec Jouer." : "Send a message or choose a quiz with Play.")
                                .font(.body).foregroundColor(Theme.muted)
                        }
                        .multilineTextAlignment(.center).padding(.vertical, 40)
                    }
                    ForEach(messages) { message in messageRow(message).id(message.id) }
                }
                .padding(16).frame(maxWidth: 560).frame(maxWidth: .infinity)
            }
            .scrollDismissesKeyboard(.interactively)
            .onChange(of: messages.last?.id) { id in
                if let id { proxy.scrollTo(id, anchor: .bottom) }
            }
            .onChange(of: game.lastSentMessageID) { id in
                if id == pendingDraftID {
                    if draft == submittedDraft { draft = "" }
                    pendingDraftID = nil
                }
            }
        }
        .background(Theme.paper).foregroundColor(Theme.ink)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .toolbarBackground(Theme.paper, for: .navigationBar).toolbarBackground(.visible, for: .navigationBar)
        .toolbar {
            ToolbarItem(placement: .principal) { peerHeading }
            ToolbarItem(placement: .navigationBarTrailing) {
                ReportBlockButton(targetId: friend.id, targetName: friend.name, foreground: Theme.muted)
            }
        }
        .safeAreaInset(edge: .bottom, spacing: 0) { composer }
        .sheet(isPresented: $showQuizPicker) {
            NativeDuelTopicPicker(friend: peer, preferredCategory: preferredCategory)
        }
        .onAppear { game.conversationOpen = true; game.openConversation(friend.id) }
        .onDisappear { game.conversationOpen = false; game.activeConversation = nil }
        #if DEBUG && STORE_CAPTURE
        .onAppear {
            if StoreCaptureConfiguration.options?.screen == "thread-picker" { showQuizPicker = true }
        }
        .dynamicTypeSize(StoreCaptureConfiguration.options?.screen == "thread-large" ? .accessibility3 : .large)
        #endif
    }

    private var peerHeading: some View {
        HStack(spacing: 8) {
            NativePlayerPortrait(avatar: peer.avatar, size: 32).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 1) {
                Text(peer.name).font(.headline).lineLimit(1)
                Text(peer.online == true ? (fr ? "En ligne" : "Online") : (fr ? "Hors ligne" : "Offline"))
                    .font(.caption2).foregroundColor(Theme.muted)
            }
        }.accessibilityElement(children: .combine)
    }

    private func messageRow(_ message: NativeMessage) -> some View {
        let own = message.fromId == game.clientId
        return VStack(alignment: own ? .trailing : .leading, spacing: 6) {
            if let challenge = message.challenge {
                NativeDuelInvitationCard(challenge: challenge, friend: peer)
            } else if let result = message.result, message.kind == "result" {
                NativeDuelResultCard(result: result, friend: peer)
            } else {
                Text(message.text.isEmpty ? (fr ? "Résultat du duel" : "Duel result") : message.text)
                    .font(.body).textSelection(.enabled)
                    .padding(.horizontal, 14).padding(.vertical, 11)
                    .background(own ? Theme.brand : Theme.field, in: RoundedRectangle(cornerRadius: 16))
                    .foregroundColor(own ? .white : Theme.ink)
                    .frame(maxWidth: 440, alignment: own ? .trailing : .leading)
            }
            Text(message.date.formatted(date: .omitted, time: .shortened))
                .font(.caption).foregroundColor(Theme.muted)
        }
        .frame(maxWidth: .infinity, alignment: own ? .trailing : .leading)
    }

    private var composer: some View {
        Group {
            if dynamicType.isAccessibilitySize {
                VStack(spacing: 10) {
                    messageField
                    HStack { playButton; Spacer(minLength: 8); sendButton }
                }
            } else {
                HStack(alignment: .bottom, spacing: 8) { playButton; messageField; sendButton }
            }
        }
        .padding(12).background(Theme.paper)
        .overlay(alignment: .top) { Theme.separator.frame(height: 1) }
    }

    private var playButton: some View {
        Button { showQuizPicker = true } label: {
            Label(fr ? "Jouer" : "Play", systemImage: "gamecontroller")
                .font(.subheadline.weight(.semibold)).padding(.horizontal, 10)
                .frame(minHeight: 46)
                .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Theme.accent))
        }
        .buttonStyle(.plain).foregroundColor(Theme.accent)
        .accessibilityHint(fr ? "Choisir un quiz pour jouer avec \(friend.name)" : "Choose a quiz to play with \(friend.name)")
    }

    private var messageField: some View {
        TextField(fr ? "Ton message…" : "Your message…", text: $draft, axis: .vertical)
            .font(.body).lineLimit(1...4).padding(12)
            .background(Theme.field, in: RoundedRectangle(cornerRadius: 14))
            .accessibilityLabel(fr ? "Ton message" : "Your message")
            .onChange(of: draft) { value in if value.count > 300 { draft = String(value.prefix(300)) } }
    }

    private var sendButton: some View {
        Button {
            let retryID = draft == submittedDraft ? pendingDraftID : nil
            submittedDraft = draft
            pendingDraftID = game.sendMessage(to: friend.id, text: draft, clientMessageID: retryID)
        } label: {
            Group {
                if game.pendingMessageID != nil { ProgressView().tint(.white) }
                else { Image(systemName: "paperplane.fill") }
            }.frame(width: 46, height: 46)
        }
        .buttonStyle(.plain)
        .background(Theme.brand, in: RoundedRectangle(cornerRadius: 14)).foregroundColor(.white)
        .disabled(!game.connected || game.pendingMessageID != nil || draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        .accessibilityLabel(fr ? "Envoyer le message" : "Send message")
    }
}

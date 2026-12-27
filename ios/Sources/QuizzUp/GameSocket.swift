import Foundation
import Combine

enum Stage: Equatable {
    case authGate, join, home, waiting, roundIntro, question, finished, error
}

/// Talks to the same Node.js/WebSocket backend as the web app (backend/server.js).
/// Unlike the web app (which allows anonymous play), this app requires a
/// real Firebase-backed account (Sign in with Apple/Google, see
/// AuthManager) before .join — a deliberate product decision for the iOS
/// version. Once signed in, `identify` is sent with a real ID token, so
/// friends/stats/feed all work identically to a Google-linked web player.
@MainActor
final class GameSocket: ObservableObject {
    // Configure this to your deployed backend. The web app reads the same
    // value from REACT_APP_WS_URL at build time; there's no such thing here,
    // so it's a plain constant — update it if the backend host changes.
    static let backendHost = "quizzup-production.up.railway.app"
    // Player photos (backend/data/*.json's `image` field) are relative paths
    // served as static assets by the web app's own deployment (they live
    // under frontend/public/images/), not by the backend — so they need to
    // be resolved against the frontend's host, not backendHost.
    static let frontendHost = "quizzup.io"

    static func absoluteImageURL(_ path: String) -> URL? {
        if path.hasPrefix("https://") { return URL(string: path) }
        guard path.hasPrefix("/") && !path.hasPrefix("//") else { return nil }
        let host = path.hasPrefix("/profile-photos/") ? backendHost : frontendHost
        return URL(string: "https://\(host)\(path)")
    }

    @Published var stage: Stage = .authGate
    @Published var name: String = UserDefaults.standard.string(forKey: "quizzup.name") ?? ""
    @Published var avatar: String = UserDefaults.standard.string(forKey: "quizzup.avatar") ?? "robot"
    @Published var soloMode = false
    // True from the moment a join/solo/quick-match request is sent until
    // the server actually answers (waiting, round_intro, or error) — guards
    // against a double-tap firing two start requests before the server's
    // own re-entrancy check (isInActiveGame in server.js) can see the first.
    @Published var isStarting = false
    @Published var leavingGame = false
    @Published var returnToThemes = false
    private(set) var activeGameID: String?
    private(set) var leaveRequestID: String?
    private var leaveGameID: String?
    private(set) var leaveAttempt = UUID()
    // Injected by the app. Portable receiver tests run without the ads SDK.
    var beforeStartingMatch: (@escaping () -> Void) -> Void = { $0() }
    var onCompletedMatch: (String) -> Void = { _ in }
    private var adsMatchID = UUID().uuidString
    @Published var categories: [Category] = []
    @Published var lang: String = L10n.detectDefaultLang()

    func t(_ key: String, _ vars: [String: String] = [:]) -> String { L10n.t(key, lang: lang, vars) }
    func toggleLang() {
        lang = lang == "fr" ? "en" : "fr"
        UserDefaults.standard.set(lang, forKey: "quizzup.lang")
        // The server freezes an active match's questions. Only future choices
        // and the catalog follow this preference; a queued action keeps its lang.
        _ = send(["type": "set_language"])
        categories = []
        loadCategories()
    }

    @Published var myId: String?
    @Published var opponents: [Opponent] = []
    @Published var score = 0
    @Published var totalRounds = 6

    @Published var roundIntro: RoundIntro?
    @Published var question: Question?
    @Published var selectedAnswer: Int?
    @Published var reveal: RoundResult?
    @Published var timeLeft = 10

    @Published var result: GameEnd?
    @Published var connected = false
    @Published var restoringSession = false
    @Published var clientId: String?
    @Published var stats: PlayerStats?
    @Published var topicProgress: [NativeTopicProgress] = []
    @Published var followedThemes: [String] = []
    @Published var topicLeaderboards: [String: [NativeTopicRankingEntry]] = [:]
    @Published var community = NativeCommunityState()
    @Published var privateRoom: NativePrivateRoom?
    @Published var incomingRoomInvitations: [NativeRoomInvitation] = []
    @Published var roomInvitationAction: String?
    var roomActionAttempt = UUID()
    @Published var roomPending = false
    @Published var roomError: String?
    var roomScreenOpen = false
    @Published var recoveringPrivateRoom = false
    @Published var friends: [NativeFriend] = []
    @Published var friendRequests: [NativeFriend] = []
    @Published var friendSearch = NativeFriendSearchState()
    @Published var conversations: [NativeConversation] = []
    @Published var messages: [String: [NativeMessage]] = [:]
    @Published var socialError: String?
    @Published var socialNotice: String?
    @Published var conversationOpen = false
    @Published var activeConversation: String?
    @Published var pendingMessageID: String?
    @Published var lastSentMessageID: String?
    @Published var duelAction: NativeDuelAction?
    @Published var duelActionError: String?
    @Published var lastConfirmedDuelRequestID: String?
    var duelAttempt = UUID()
    var duelOwnsLaunchGate = false
    @Published var inboxLoading = false
    @Published var historyLoading = false
    @Published var historyHasMore: [String: Bool] = [:]
    @Published var answersVisible = false
    @Published var answerInputOpen = false
    @Published var answerAccepted = false
    @Published var answerPoints = 0
    @Published var answerCorrect: Bool?
    @Published var answerFeedback: NativeAnswerFeedback?
    @Published var cancelPending = false
    @Published var rematchWaiting = false
    @Published var profileSaving = false {
        didSet { if !profileSaving { profileSaveAttempt = UUID() } }
    }
    private(set) var profileSaveAttempt = UUID()
    @Published var onboarding = NativeOnboardingSession()
    @Published var onboardingLaunch: NativeOnboardingLaunch?
    @Published var onboardingProgressionVisible = false
    @Published var onboardingSyncError: String?
    var pendingPlaySheetLaunch: NativePlaySheetIntent?
    var recoverGameOnIdentify = true

    private var task: URLSessionWebSocketTask?
    private var timer: Timer?
    private var roundTimeline: NativeRoundTimeline?
    private var timelineGeneration = UUID()
    private var awaitingInitialProfile = false
    private var profileDraft: (clientId: String, name: String, avatar: String)?
    var messageAttempt = UUID()
    private var generation = UUID()
    private var pendingAction: [String: Any]?
    private var catalogRequest: NativeQuizCatalogRequest?
    // Set once by identify(idToken:authManager:) after sign-in. Kept only as
    // a fallback for the immediate identify — every reconnect asks
    // `authManager` for a fresh token instead, since Firebase ID tokens
    // expire after ~1 hour and a long-idle socket can easily outlive that.
    private var idToken: String?
    private weak var authManager: AuthManager?

    // MARK: - Connection

    private func ensureConnected() {
        guard !StoreCaptureConfiguration.enabled else { return }
        guard task == nil else { return }
        var comps = URLComponents()
        comps.scheme = "wss"
        comps.host = Self.backendHost
        comps.path = "/ws"
        guard let url = comps.url else { return }
        let t = URLSession.shared.webSocketTask(with: url)
        generation = UUID()
        connected = false
        task = t
        t.resume()
        listen()
        if let idToken {
            send(["type": "identify", "idToken": idToken, "name": name, "avatar": avatar,
                  "presentationVersion": 1, "recoverRoom": roomScreenOpen,
                  "recoverGame": recoverGameOnIdentify])
        }
    }

    /// Opens a socket (if needed) with an up-to-date ID token, then sends
    /// `payload` — used for join/solo requests so identify always rides on
    /// a fresh token instead of one that may have expired since sign-in.
    private func connect(_ payload: [String: Any]) {
        guard !StoreCaptureConfiguration.enabled else { return }
        let payload = NativeQuizLanguage.payload(payload, language: lang)
        if connected { send(payload); return }
        // Background refreshes must not replace an explicit join/invitation
        // while authentication is still opening the transport.
        let passive = ["room_invites_list", "leaderboard_list"].contains(payload["type"] as? String ?? "")
        if !passive || pendingAction == nil { pendingAction = payload }
        guard task == nil, let authManager else { ensureConnected(); return }
        let key = generation
        Task {
            let fresh = await authManager.getIdToken()
            guard generation == key, self.authManager === authManager else { return }
            guard let fresh else {
                isStarting = false; profileSaving = false
                if roomPending { roomPending = false; roomError = t("serverUnreachable") }
                socialError = t("serverUnreachable"); return
            }
            self.idToken = fresh
            self.ensureConnected()
        }
    }

    /// Called once after AuthManager completes sign-in. Establishes the
    /// socket and sends `identify` with a real Firebase ID token — the same
    /// handshake the web app does for a Google-linked player, so friends/
    /// stats/feed all resolve to the same clientId server-side.
    func identify(idToken: String, authManager: AuthManager) {
        self.idToken = idToken
        self.authManager = authManager
        restoringSession = stage == .authGate
        awaitingInitialProfile = restoringSession
        ensureConnected()
        let key = generation
        Task {
            try? await Task.sleep(nanoseconds: 12_000_000_000)
            guard generation == key, restoringSession else { return }
            restoringSession = false
            socialError = t("serverUnreachable")
            stage = .error
        }
    }

    func restoreSessionAfterStats() {
        guard restoringSession, let clientId, let stats else { return }
        restoringSession = false
        guard stage == .authGate else { awaitingInitialProfile = false; return }
        let completed = UserDefaults.standard.bool(forKey: "quizzup.profileComplete.\(clientId)")
        if onboarding.server?.profileComplete ?? (completed || stats.games > 0) {
            markProfileComplete()
            stage = .home
        } else {
            // A new account must deliberately choose its own identity, even
            // when this installation previously belonged to another player.
            if let draft = profileDraft, draft.clientId == clientId {
                name = draft.name; avatar = draft.avatar
            } else {
                name = ""; avatar = "robot"
            }
            stage = .join
        }
    }

    func markProfileComplete() {
        guard let clientId else { return }
        UserDefaults.standard.set(true, forKey: "quizzup.profileComplete.\(clientId)")
        awaitingInitialProfile = false
    }

    @discardableResult
    func send(_ payload: [String: Any]) -> Bool {
        let payload = NativeQuizLanguage.payload(payload, language: lang)
        let profileAttempt = payload["type"] as? String == "profile_update" ? profileSaveAttempt : nil
        let leavingAttempt = payload["type"] as? String == "leave" ? leaveAttempt : nil
        let pendingDuelAttempt = ["challenge_create", "challenge_respond"].contains(payload["type"] as? String ?? "") ? duelAttempt : nil
        guard !StoreCaptureConfiguration.enabled, let task,
              connected || payload["type"] as? String == "identify",
              let data = try? JSONSerialization.data(withJSONObject: payload) else {
            if let profileAttempt { failProfileSave(attempt: profileAttempt) }
            if let leavingAttempt { failLeaveRequest(attempt: leavingAttempt) }
            return false
        }
        let key = generation
        task.send(.data(data)) { [weak self] error in
            if error != nil { Task { @MainActor in
                guard let self, self.generation == key else { return }
                if let profileAttempt { self.failProfileSave(attempt: profileAttempt); return }
                if let leavingAttempt { self.failLeaveRequest(attempt: leavingAttempt); return }
                if let pendingDuelAttempt {
                    if self.duelAttempt == pendingDuelAttempt { self.failDuelAction() }
                    return
                }
                self.socialError = self.t("serverUnreachable")
            } }
        }
        return true
    }

    private func listen() {
        let key = generation
        task?.receive { [weak self] result in
            Task { @MainActor in
                guard let self, self.generation == key else { return }
                switch result {
                case .failure: self.disconnect(preservingRoom: self.roomScreenOpen); self.stage = .error
                case .success(let message):
                    if case .data(let data) = message { self.handle(data) }
                    if case .string(let str) = message, let data = str.data(using: .utf8) { self.handle(data) }
                    if self.generation == key { self.listen() }
                }
            }
        }
    }

    func handle(_ data: Data) {
        guard let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let type = obj["type"] as? String else { return }
        let decoder = JSONDecoder()
        if leaveRequestID != nil,
           ["game_start", "game_reconnected", "round_intro", "question", "answer_ack", "round_result", "game_end", "match_aborted", "queue_cancelled"].contains(type) {
            return
        }
        if type == "rate_limited", obj["code"] as? String == "ROOM_JOIN_RATE_LIMITED" {
            roomPending = false
            roomError = lang == "fr" ? "Réessaie dans un instant." : "Try again in a moment."
            return
        }
        if handleSocial(type, object: obj) { return }

        switch type {
        case "left_game":
            guard let requestID = obj["requestId"] as? String, requestID == leaveRequestID,
                  obj["gameId"] as? String == leaveGameID else { return }
            if let raw = obj["stats"] as? [String: Any] { updateStats(raw) }
            leaveRequestID = nil; leaveGameID = nil; leavingGame = false
            leaveAttempt = UUID(); pendingAction = nil; socialError = nil
            stopTimer(); opponents = []; score = 0
            answerAccepted = false; answerFeedback = nil; answerInputOpen = false
            roomScreenOpen = false; privateRoom = nil; roomPending = false
            playAgain()
            returnToThemes = true
        case "leave_failed":
            guard obj["requestId"] as? String == leaveRequestID,
                  obj["gameId"] as? String == leaveGameID else { return }
            failLeaveRequest(attempt: leaveAttempt)
        case "room_invite":
            if let invitation = decode(obj["invitation"], as: NativeRoomInvitation.self) {
                incomingRoomInvitations.removeAll { $0.id == invitation.id }
                if invitation.status == .pending { incomingRoomInvitations.append(invitation) }
                if roomInvitationAction == invitation.id { roomInvitationAction = nil }
            }
        case "room_invites":
            incomingRoomInvitations = (decode(obj["invitations"], as: [NativeRoomInvitation].self) ?? []).filter { $0.status == .pending }
        case "room_invite_error":
            roomPending = false; roomInvitationAction = nil
            roomError = NativeRoomInvitation.errorMessage(obj["code"] as? String, french: lang == "fr")
        case "room_created", "room_update":
            guard roomScreenOpen else { _ = send(["type": "leave_room"]); return }
            privateRoom = try? decoder.decode(NativePrivateRoom.self, from: data)
            recoveringPrivateRoom = false
            roomPending = false; roomInvitationAction = nil; roomError = nil
        case "room_left", "room_closed", "room_not_found", "room_unavailable", "room_full":
            recoveringPrivateRoom = false
            privateRoom = nil; roomPending = false; roomInvitationAction = nil
            if type != "room_left" {
                roomError = lang == "fr" ? "Ce salon n’est plus disponible." : "This room is unavailable."
            }
        case "leaderboard_list":
            if let category = obj["category"] as? String,
               let entries = decode(obj["entries"], as: [NativeTopicRankingEntry].self) {
                topicLeaderboards[category] = entries
            }
        case "session":
            myId = obj["playerId"] as? String
        case "identified":
            connected = true; socialError = nil
            if recoveringPrivateRoom, obj["roomReconnected"] as? Bool == false {
                recoveringPrivateRoom = false; privateRoom = nil; roomPending = false
                roomError = lang == "fr" ? "Cette partie entre amis n’est plus disponible." : "This friend party is no longer available."
            }
            if let profile = obj["profile"] as? [String: Any] {
                clientId = profile["id"] as? String
                if let value = profile["name"] as? String { name = value }
                if let value = profile["avatar"] as? String { avatar = value }
                persistIdentity()
            }
            identifyOnboarding(obj)
            if obj["reconnected"] as? Bool == true {
                isStarting = false
                if ["join", "solo"].contains(pendingAction?["type"] as? String ?? "") { pendingAction = nil }
            }
            _ = send(["type": "room_invites_list"])
            if let action = pendingAction { pendingAction = nil; send(action) }
            if let peer = activeConversation { openConversation(peer) }
            if conversationOpen { requestInbox() }
        case "queue_cancelled": cancelPending = false; isStarting = false; stage = .home
        case "queue_cancel_failed": cancelPending = false
        case "match_aborted":
            // This event concerns the match, not this player's account.
            stopTimer()
            if ["join", "solo", "start_room", "rematch"].contains(pendingAction?["type"] as? String ?? "") { pendingAction = nil }
            cancelPending = false; rematchWaiting = false
            restoringSession = false; awaitingInitialProfile = false
            opponents = []; score = 0; timeLeft = 10
            answersVisible = false; answerInputOpen = false
            answerAccepted = false; answerPoints = 0; answerCorrect = nil; answerFeedback = nil
            playAgain()
        case "rematch_waiting", "rematch_starting": rematchWaiting = true
        case "rematch_cancelled", "rematch_unavailable":
            rematchWaiting = false
            if type == "rematch_unavailable" { socialError = lang == "fr" ? "Cet adversaire n’est plus disponible." : "This opponent is no longer available." }
        case "waiting":
            stage = .waiting
            isStarting = false
        case "game_start":
            if duelOwnsLaunchGate { failDuelAction() }
            activeGameID = obj["gameId"] as? String
            adsMatchID = obj["gameId"] as? String ?? UUID().uuidString
            completeWelcomeAfterRealGame()
            recoverGameOnIdentify = true
            privateRoom = nil; roomPending = false; roomInvitationAction = nil; roomError = nil
            if let arr = obj["opponents"], let d = try? JSONSerialization.data(withJSONObject: arr) {
                opponents = (try? decoder.decode([Opponent].self, from: d)) ?? []
            }
            totalRounds = obj["totalRounds"] as? Int ?? 6
            score = 0
            isStarting = false
            cancelPending = false; rematchWaiting = false
            // No stage change here — the server always sends round_intro
            // immediately after game_start, which drives the transition.
        case "game_reconnected":
            activeGameID = obj["gameId"] as? String
            adsMatchID = obj["gameId"] as? String ?? adsMatchID
            recoverGameOnIdentify = true
            isStarting = false
            if let restored = decode(obj["opponents"], as: [Opponent].self) { opponents = restored }
            score = obj["score"] as? Int ?? score
            totalRounds = obj["totalRounds"] as? Int ?? totalRounds
            if let me = obj["you"] as? [String: Any] {
                name = me["name"] as? String ?? name; avatar = me["avatar"] as? String ?? avatar
            }
        case "player_reconnected":
            if let id = obj["playerId"] as? String {
                if opponents.count == 1 { opponents[0].id = id }
                else if let name = obj["name"] as? String {
                    let matches = opponents.indices.filter { opponents[$0].name == name }
                    if matches.count == 1 { opponents[matches[0]].id = id }
                }
            }
        case "round_intro":
            if let intro = try? decoder.decode(RoundIntro.self, from: data) {
                stopTimer()
                #if canImport(UIKit)
                let images = obj["preloadImages"] as? [String] ?? []
                NativeImageCache.shared.prefetch(images.compactMap(Self.absoluteImageURL))
                #endif
                roundIntro = intro
                question = nil
                reveal = nil
                selectedAnswer = nil
                answerAccepted = false; answerCorrect = nil; answerPoints = 0
                stage = .roundIntro
            }
        case "question":
            if let q = try? decoder.decode(Question.self, from: data) {
                answerFeedback = nil
                question = q
                selectedAnswer = obj["yourAnswer"] as? Int
                reveal = nil
                answerAccepted = (obj["answered"] as? Bool) == true
                answerCorrect = opponents.count > 1 ? nil : obj["yourCorrect"] as? Bool
                answerPoints = opponents.count > 1 ? 0 : (obj["pointsEarned"] as? Int ?? 0)
                if obj["reconnect"] as? Bool != true {
                    for index in opponents.indices { opponents[index].answered = false; opponents[index].correct = false }
                }
                stage = .question
                startTimer(question: q)
            }
        case "answer_ack":
            guard obj["round"] as? Int == question?.round else { return }
            let firstAcknowledgement = !answerAccepted && reveal == nil
            selectedAnswer = obj["yourAnswer"] as? Int
            answerAccepted = true; answerInputOpen = false
            answerCorrect = opponents.count > 1 ? nil : obj["yourCorrect"] as? Bool
            answerPoints = opponents.count > 1 ? 0 : (obj["pointsEarned"] as? Int ?? 0)
            if opponents.count < 2 { score = obj["yourScore"] as? Int ?? score }
            if firstAcknowledgement, let correct = answerCorrect {
                answerFeedback = NativeAnswerFeedback(correct: correct)
            }
        case "opponent_answered":
            if let id = obj["id"] as? String, let index = opponents.firstIndex(where: { $0.id == id }) { opponents[index].answered = true }
        case "round_result":
            if let r = try? decoder.decode(RoundResult.self, from: data) {
                reveal = r
                selectedAnswer = r.yourAnswer
                score = r.yourScore
                answersVisible = true; answerInputOpen = false
                for other in r.others {
                    if let index = opponents.firstIndex(where: { $0.id == other.id }) {
                        opponents[index].answered = other.answered; opponents[index].correct = other.correct
                        if let points = other.score { opponents[index].score = points }
                    }
                }
                stopTimer()
            }
        case "game_end":
            if let end = try? decoder.decode(GameEnd.self, from: data) {
                if end.reason == "complete" {
                    onCompletedMatch(obj["gameId"] as? String ?? adsMatchID)
                }
                if end.reason == "complete" { completeWelcomeAfterRealGame() }
                result = end
                score = end.finalScore
                stats = end.stats ?? stats
                if let raw = obj["stats"] as? [String: Any] { updateStats(raw) }
                onboardingProgressionVisible = end.reason == "complete" && onboarding.needsProgression
                stage = .finished
                isStarting = false
                stopTimer()
            }
        case "already_playing":
            isStarting = false
            if roomPending {
                roomPending = false
                roomError = lang == "fr" ? "Tu es déjà dans une partie ou un salon." : "You’re already in a game or room."
            }
        case "auth_required", "already_connected":
            disconnect()
            if obj["code"] as? String == "ACCOUNT_DELETED" {
                authManager?.resumeAccountDeletion()
                stage = .authGate
                return
            }
            socialError = t("serverUnreachable")
            stage = .error
        case "error":
            isStarting = false
            stage = .error
        default:
            break
        }
    }

    func refreshRoundClock(at date: Date = Date()) {
        guard stage == .question, reveal == nil, let roundTimeline else { return }
        let phase = roundTimeline.state(at: date)
        answersVisible = phase.visible
        answerInputOpen = phase.open && selectedAnswer == nil && !answerAccepted
        timeLeft = phase.seconds
    }

    private func startTimer(question: Question) {
        stopTimer()
        let key = timelineGeneration
        roundTimeline = NativeRoundTimeline(question: question)
        let update = { [weak self] in
            guard let self, self.timelineGeneration == key else { return }
            self.refreshRoundClock()
        }
        update()
        timer = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { _ in Task { @MainActor in update() } }
    }

    private func stopTimer() {
        timelineGeneration = UUID()
        timer?.invalidate()
        timer = nil
        roundTimeline = nil
    }

    // MARK: - Categories (REST, same data the web app's /categories exposes)

    func loadCategories() {
        guard !StoreCaptureConfiguration.enabled else { return }
        let request = NativeQuizCatalogRequest(language: lang)
        catalogRequest = request
        guard let url = request.url(host: Self.backendHost) else { return }
        URLSession.shared.dataTask(with: url) { [weak self] data, _, _ in
            guard let data, let list = try? JSONDecoder().decode([Category].self, from: data) else { return }
            Task { @MainActor in
                guard let self, request.isCurrent(self.catalogRequest, language: self.lang) else { return }
                self.categories = list
            }
        }.resume()
    }

    // MARK: - Actions (mirror App.js's startWithCategory/quickMatch/answer)

    func persistIdentity() {
        UserDefaults.standard.set(name, forKey: "quizzup.name")
        UserDefaults.standard.set(avatar, forKey: "quizzup.avatar")
    }

    func startWithCategory(_ key: String) {
        guard !isStarting, !offerOnboardingRules(category: key, solo: soloMode) else { return }
        let solo = soloMode
        beginMatch { [self] in
            recoverGameOnIdentify = false
            persistIdentity()
            connect(["type": solo ? "solo" : "join", "name": name, "avatar": avatar, "category": key, "presentationVersion": 1])
        }
    }

    func quickMatch() {
        guard !isStarting, !offerOnboardingRules(category: nil, solo: soloMode) else { return }
        let solo = soloMode
        beginMatch { [self] in
            recoverGameOnIdentify = false
            persistIdentity()
            connect(["type": solo ? "solo" : "join", "name": name, "avatar": avatar, "category": NSNull(), "presentationVersion": 1])
        }
    }

    func beginMatch(_ action: @escaping () -> Void) {
        guard !isStarting else { return }
        isStarting = true
        let accountGeneration = generation
        var resumed = false
        beforeStartingMatch { [weak self] in
            guard !resumed, let self, self.generation == accountGeneration, self.isStarting else { return }
            resumed = true
            action()
        }
    }

    func answer(_ index: Int) {
        guard leaveRequestID == nil, answerInputOpen, selectedAnswer == nil, reveal == nil,
              let question, question.answers.indices.contains(index) else { return }
        if send(["type": "answer", "answerIndex": index]) { selectedAnswer = index; answerInputOpen = false }
    }

    func playAgain() {
        if duelOwnsLaunchGate { failDuelAction() }
        activeGameID = nil
        recoverGameOnIdentify = false
        isStarting = false
        result = nil
        question = nil
        roundIntro = nil
        reveal = nil
        selectedAnswer = nil
        stage = .home
    }

    func leaveCurrentGame() {
        guard !leavingGame, let gameID = leaveGameID ?? activeGameID else { return }
        if leaveRequestID == nil { leaveRequestID = UUID().uuidString; leaveGameID = gameID }
        guard let requestID = leaveRequestID else { return }
        leavingGame = true; leaveAttempt = UUID(); socialError = nil
        let attempt = leaveAttempt
        recoverGameOnIdentify = false; answerInputOpen = false; stopTimer()
        connect(["type": "leave", "gameId": gameID, "requestId": requestID])
        Task { [weak self] in
            try? await Task.sleep(nanoseconds: 12_000_000_000)
            self?.failLeaveRequest(attempt: attempt)
        }
    }

    func failLeaveRequest(attempt: UUID) {
        guard leavingGame, leaveAttempt == attempt else { return }
        disconnect()
        if pendingAction?["type"] as? String == "leave" { pendingAction = nil }
        socialError = t("serverUnreachable"); stage = .error
    }

    func completeProfile(avatar: String) {
        guard !profileSaving else { return }
        let nickname = String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(20))
        guard !nickname.isEmpty else {
            socialError = lang == "fr" ? "Choisis un pseudo pour continuer." : "Choose a player name to continue."
            return
        }
        socialError = nil
        profileSaveAttempt = UUID()
        let attempt = profileSaveAttempt
        profileSaving = true
        connect(["type": "profile_update", "name": nickname, "avatar": avatar])
        Task { [weak self] in
            try? await Task.sleep(nanoseconds: 12_000_000_000)
            self?.failProfileSave(attempt: attempt)
        }
    }
    /// A transport failure or missing acknowledgement permits a retry without
    /// opening Home. Only the server's profile_updated event completes setup.
    func failProfileSave(attempt: UUID) {
        guard profileSaving, profileSaveAttempt == attempt else { return }
        if pendingAction?["type"] as? String == "profile_update" { pendingAction = nil }
        // Retire this transport so a late success/error from the expired save
        // cannot overwrite a subsequent attempt. The next tap reconnects.
        disconnect()
        socialError = t("serverUnreachable")
    }
    func requestProfile() {
        guard !StoreCaptureConfiguration.enabled, task == nil, let authManager else { return }
        let key = generation
        Task {
            let fresh = await authManager.getIdToken()
            guard generation == key, self.authManager === authManager, let fresh else { return }
            idToken = fresh; ensureConnected()
        }
    }
    func setThemeFollowing(_ category: String, following: Bool) {
        connect(["type": "theme_follow", "category": category, "following": following])
    }
    func requestTopicLeaderboard(_ category: String) {
        connect(["type": "leaderboard_list", "category": category, "ranking": "mastery"])
    }
    func openPrivateRoom(category: String?, code: String? = nil) {
        if code != nil {
            beginMatch { [self] in
                openPrivateRoomAfterAd(category: category, code: code)
                isStarting = false
            }
        } else {
            openPrivateRoomAfterAd(category: category, code: code)
        }
    }
    private func openPrivateRoomAfterAd(category: String?, code: String?) {
        guard !roomPending, privateRoom == nil else { return }
        roomPending = true; roomError = nil
        var action: [String: Any] = ["name": name, "avatar": avatar, "presentationVersion": 1]
        if let code {
            action["type"] = "join_room"; action["code"] = code
        } else {
            action["type"] = "create_room"; action["category"] = category.map { $0 as Any } ?? NSNull()
        }
        connect(action)
    }
    func leavePrivateRoom() {
        roomScreenOpen = false; recoveringPrivateRoom = false
        if ["create_room", "join_room", "accept_room_invite"].contains(pendingAction?["type"] as? String ?? "") {
            pendingAction = nil
        }
        if privateRoom != nil || roomPending { _ = send(["type": "leave_room"]) }
        privateRoom = nil; roomPending = false; roomError = nil
    }
    func dismissPrivateRoomScreen() {
        // An error screen temporarily removes the sheet; that is not consent
        // to abandon the server's reconnect grace period.
        guard !recoveringPrivateRoom else { return }
        leavePrivateRoom()
    }
    func startPrivateRoom(_ room: NativePrivateRoom) {
        guard room.isHost, room.canStart, !roomPending else { return }
        beginMatch { [self] in
            defer { isStarting = false }
            guard roomScreenOpen, let current = privateRoom, current.code == room.code,
                  current.isHost, current.canStart, !roomPending else {
                if roomError == nil {
                    roomError = lang == "fr" ? "Le salon a changé. Vérifie les joueurs puis réessaie."
                        : "The room has changed. Check the players and try again."
                }
                return
            }
            if send(["type": "start_room", "code": current.code]) { roomPending = true; trackRoomAction() }
        }
    }
    var canAcceptRoomInvitation: Bool {
        !isStarting && !leavingGame && privateRoom == nil && !roomPending && roomInvitationAction == nil
            && [.home, .finished].contains(stage)
    }
    func requestRoomInvitations() { connect(["type": "room_invites_list"]) }
    func createFriendParty(category: String?, friendIDs: [String]) {
        guard !roomPending, privateRoom == nil, !friendIDs.isEmpty, friendIDs.count <= 3,
              Set(friendIDs).count == friendIDs.count else { return }
        roomPending = true; roomError = nil
        connect(["type": "create_room", "name": name, "avatar": avatar, "presentationVersion": 1,
                 "category": category.map { $0 as Any } ?? NSNull(), "friendIds": friendIDs])
        trackRoomAction()
    }
    func respondToRoomInvitation(_ invitation: NativeRoomInvitation, accept: Bool) {
        guard roomInvitationAction == nil, invitation.status == .pending else { return }
        if accept {
            guard canAcceptRoomInvitation else { return }
            roomScreenOpen = true; roomPending = true
        }
        roomError = nil; roomInvitationAction = invitation.id
        var payload: [String: Any] = ["type": accept ? "accept_room_invite" : "decline_room_invite", "invitationId": invitation.id]
        if accept { payload["name"] = name; payload["avatar"] = avatar; payload["presentationVersion"] = 1 }
        connect(payload); trackRoomAction()
    }
    func inviteFriendsToRoom(_ ids: [String]) {
        guard let room = privateRoom, room.isHost, !roomPending, !ids.isEmpty else { return }
        roomPending = true; roomError = nil
        connect(["type": "invite_room", "code": room.code, "friendIds": ids]); trackRoomAction()
    }
    func cancelRoomInvitation(_ invitation: NativeRoomInvitation) {
        guard let room = privateRoom, room.isHost, !roomPending else { return }
        roomPending = true; roomError = nil
        connect(["type": "cancel_room_invite", "code": room.code, "invitationId": invitation.id]); trackRoomAction()
    }
    func updateRoomCategory(_ key: String?) {
        guard let room = privateRoom, room.isHost, !roomPending else { return }
        roomPending = true; roomError = nil
        connect(["type": "update_room", "code": room.code, "category": key.map { $0 as Any } ?? NSNull()]); trackRoomAction()
    }
    private func trackRoomAction() {
        let attempt = UUID(); roomActionAttempt = attempt
        Task { [weak self] in
            try? await Task.sleep(nanoseconds: 12_000_000_000)
            guard let self, self.roomActionAttempt == attempt, self.roomPending || self.roomInvitationAction != nil else { return }
            self.roomPending = false; self.roomInvitationAction = nil
            self.roomError = self.t("serverUnreachable")
            self.requestRoomInvitations()
        }
    }
    func cancelQueue() { if !cancelPending, send(["type": "cancel_queue"]) { cancelPending = true } }
    func requestRematch() {
        guard !rematchWaiting else { return }
        beginMatch { [self] in
            if send(["type": "rematch"]) { rematchWaiting = true }
            isStarting = false
        }
    }
    func retryConnection() {
        if leaveRequestID != nil {
            stage = question == nil ? .roundIntro : .question
            leaveCurrentGame()
            return
        }
        if awaitingInitialProfile {
            disconnect()
            stage = .authGate
        } else {
            stage = .home
            requestProfile()
        }
    }

    func decode<T: Decodable>(_ value: Any?, as type: T.Type) -> T? {
        guard let value, JSONSerialization.isValidJSONObject(value), let data = try? JSONSerialization.data(withJSONObject: value) else { return nil }
        return try? JSONDecoder().decode(type, from: data)
    }

    // MARK: - Report / Block (Guideline 1.2)

    func reportUser(targetId: String, targetName: String, reason: String = "offensive") async throws {
        try await moderate(path: "/users/report", payload: ["targetId": targetId, "targetName": targetName, "reason": reason])
    }

    func blockUser(targetId: String) async throws {
        try await moderate(path: "/users/block", payload: ["targetId": targetId])
        friends.removeAll { $0.id == targetId }; conversations.removeAll { $0.id == targetId }
        messages.removeValue(forKey: targetId)
    }

    private func moderate(path: String, payload: [String: String]) async throws {
        let key = generation
        guard !StoreCaptureConfiguration.enabled, let token = await authManager?.getIdToken(),
              generation == key,
              let url = URL(string: "https://\(Self.backendHost)\(path)") else { throw URLError(.userAuthenticationRequired) }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try JSONSerialization.data(withJSONObject: payload)
        let (data, response) = try await URLSession.shared.data(for: req)
        guard generation == key else { throw URLError(.cancelled) }
        guard let response = response as? HTTPURLResponse, (200..<300).contains(response.statusCode),
              let body = try JSONSerialization.jsonObject(with: data) as? [String: Any], body["ok"] as? Bool == true else { throw URLError(.badServerResponse) }
    }

    func disconnect(preservingRoom: Bool = false) {
        let keepRoom = preservingRoom && roomScreenOpen
        recoveringPrivateRoom = keepRoom
        if duelAction != nil { failDuelAction() }
        if stage == .join, let clientId {
            profileDraft = (clientId, name, avatar)
        }
        generation = UUID()
        messageAttempt = UUID()
        stopTimer()
        task?.cancel(with: .goingAway, reason: nil)
        task = nil
        isStarting = false
        connected = false; cancelPending = false; profileSaving = false
        leavingGame = false
        onboardingLaunch = nil; onboardingProgressionVisible = false
        pendingPlaySheetLaunch = nil
        restoringSession = false
        roomPending = false; roomInvitationAction = nil; roomError = nil
        if !keepRoom { privateRoom = nil; roomScreenOpen = false }
        inboxLoading = false; historyLoading = false; pendingMessageID = nil
        if friendSearch.loading || !friendSearch.sending.isEmpty {
            friendSearch.requestID = nil; friendSearch.loading = false
            friendSearch.sending = [:]
            friendSearch.error = t("serverUnreachable")
        }
    }

    /// Called after AuthManager.signOut() so a signed-out user can't keep
    /// using the socket identity from the previous account, and lands back
    /// on the mandatory auth gate instead of wherever they were in the app.
    func resetForSignOut() {
        disconnect()
        name = ""; avatar = "robot"
        activeGameID = nil; leaveRequestID = nil; leaveGameID = nil; leaveAttempt = UUID()
        returnToThemes = false
        profileDraft = nil
        UserDefaults.standard.removeObject(forKey: "quizzup.name")
        UserDefaults.standard.removeObject(forKey: "quizzup.avatar")
        socialError = nil; socialNotice = nil
        duelAction = nil; duelActionError = nil; lastConfirmedDuelRequestID = nil
        idToken = nil
        authManager = nil
        awaitingInitialProfile = false
        pendingAction = nil; clientId = nil; stats = nil
        onboarding = NativeOnboardingSession(); onboardingLaunch = nil
        onboardingProgressionVisible = false; onboardingSyncError = nil
        activeConversation = nil; conversationOpen = false; lastSentMessageID = nil
        incomingRoomInvitations = []; roomInvitationAction = nil
        friends = []; friendRequests = []; conversations = []; messages = [:]
        friendSearch = NativeFriendSearchState()
        historyHasMore = [:]
        topicProgress = []; followedThemes = []
        topicLeaderboards = [:]
        community = NativeCommunityState()
        recoverGameOnIdentify = true
        roomScreenOpen = false
        stage = .authGate
    }
}

struct NativeTopicRankingEntry: Decodable, Identifiable {
    let id: String
    let rank: Int
    let name: String
    let avatar: String
    let xp: Int
    var mastery: NativeTopicMastery? = nil
    var score: Int { xp }
}

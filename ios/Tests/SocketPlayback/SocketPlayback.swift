// Runs the actual native receiver without Firebase/UI or a network transport.
import Foundation

@MainActor final class AuthManager {
    var deletionResumed = false
    func getIdToken() async -> String? { nil }
    func resumeAccountDeletion() { deletionResumed = true }
}
enum StoreCaptureConfiguration { static let enabled = true }

@main struct SocketPlayback {
    @MainActor static func main() throws {
        let game = GameSocket()
        let party = GameSocket()
        party.stage = .question
        let incoming: [String: Any] = ["id":"invite-1", "code":"ABCDE", "host":["id":"stable-host", "name":"Host", "avatar":"robot"],
            "target":["id":"stable-target", "name":"Guest", "avatar":"owl"], "categoryKey":"science", "status":"pending", "createdAt":1000, "expiresAt":2000]
        func partyReceive(_ object: [String: Any]) throws { party.handle(try JSONSerialization.data(withJSONObject: object)) }
        try partyReceive(["type":"room_invite", "invitation":incoming])
        try partyReceive(["type":"room_invite", "invitation":incoming])
        check(party.incomingRoomInvitations.count == 1 && party.stage == .question && party.privateRoom == nil,
              "Incoming party invites deduplicate without hijacking an active match")
        party.respondToRoomInvitation(party.incomingRoomInvitations[0], accept: true)
        check(!party.roomPending && party.stage == .question, "An active game cannot accept a party invite")
        var declined = incoming; declined["status"] = "declined"
        try partyReceive(["type":"room_invite", "invitation":declined])
        check(party.incomingRoomInvitations.isEmpty, "Terminal invitation updates remove incoming actions")
        party.roomPending = true; party.roomInvitationAction = "invite-1"
        try partyReceive(["type":"room_invite_error", "code":"ROOM_FULL"])
        check(!party.roomPending && party.roomInvitationAction == nil && party.roomError != nil,
              "Invitation failures release loading without navigating away")
        party.roomScreenOpen = true
        try partyReceive(["type":"room_update", "code":"ABCDE", "categoryKey":"science", "maxPlayers":4,
            "players":[["id":"socket-1", "clientId":"stable-host", "name":"Host", "avatar":"robot", "connected":true]],
            "isHost":true, "canStart":false, "invitations":[incoming]])
        check(party.privateRoom?.players[0].clientId == "stable-host" && party.privateRoom?.invitations?.count == 1,
              "Room snapshots retain stable membership and pending reservations")
        party.disconnect(preservingRoom: true)
        party.stage = .error
        party.dismissPrivateRoomScreen()
        check(party.recoveringPrivateRoom && party.roomScreenOpen && party.privateRoom?.code == "ABCDE",
              "A transport failure and disappearing sheet preserve room recovery intent")
        party.retryConnection()
        check(party.stage == .home && party.recoveringPrivateRoom && party.roomScreenOpen,
              "Retry returns home with the lobby restoration intent intact")
        try partyReceive(["type":"identified", "roomReconnected":false])
        check(!party.recoveringPrivateRoom && party.privateRoom == nil && party.roomError != nil,
              "Expired room recovery releases stale membership and shows an actionable error")
        party.roomScreenOpen = true
        try partyReceive(["type":"room_update", "code":"ABCDE", "players":[], "isHost":true, "canStart":false])
        party.disconnect(preservingRoom: true)
        party.leavePrivateRoom()
        check(!party.recoveringPrivateRoom && !party.roomScreenOpen && party.privateRoom == nil,
              "Explicitly leaving still cancels recovery after a network interruption")
        party.opponents = [.init(id: "one", name: "One", avatar: "owl"), .init(id: "two", name: "Two", avatar: "fox")]
        party.question = Question(round: 1, totalRounds: 6, question: "Question", category: "Science", icon: "", answers: ["A", "B"], timeLimit: 10, isBonus: false, image: nil, credit: nil)
        party.score = 12
        try partyReceive(["type":"answer_ack", "round":1, "yourAnswer":0, "yourCorrect":true, "yourScore":30, "pointsEarned":18])
        check(party.answerAccepted && party.answerCorrect == nil && party.answerPoints == 0 && party.answerFeedback == nil && party.score == 12,
              "Group acknowledgement remains neutral and keeps scores private until common reveal")
        try partyReceive(["type":"round_result", "round":1, "correctIndex":0, "yourAnswer":0, "yourCorrect":true, "yourScore":30, "pointsEarned":18, "others":[]])
        check(party.reveal?.yourCorrect == true && party.score == 30, "Common reveal publishes group correctness and score")
        party.resetForSignOut()
        check(party.incomingRoomInvitations.isEmpty && party.privateRoom == nil, "Account switches clear party state")
        let friendLookup = GameSocket()
        func lookupReceive(_ object: [String: Any]) throws {
            friendLookup.handle(try JSONSerialization.data(withJSONObject: object))
        }
        friendLookup.prepareFriendSearch("  Alex  ")
        friendLookup.friendSearch.requestID = "old-query"
        friendLookup.prepareFriendSearch("Sam")
        friendLookup.friendSearch.requestID = "current-query"
        let twins: [[String: Any]] = [
            ["id":"sam-one", "name":"Sam", "avatar":"owl", "relationship":"none"],
            ["id":"sam-two", "name":"Sam", "avatar":"fox", "relationship":"incoming"]
        ]
        try lookupReceive(["type":"friend_search_results", "requestId":"old-query", "players":twins])
        check(friendLookup.friendSearch.players.isEmpty && friendLookup.friendSearch.loading,
              "A late response cannot replace the current nickname search")
        try lookupReceive(["type":"friend_search_results", "requestId":"current-query", "players":twins])
        check(friendLookup.friendSearch.players.count == 2 && !friendLookup.friendSearch.loading,
              "Players with the same nickname remain separate selectable profiles")
        friendLookup.sendFriendSearchRequest("sam-one")
        check(friendLookup.friendSearch.players[0].relationship == .none
              && friendLookup.friendSearch.sending.isEmpty && friendLookup.friendSearch.actionError != nil,
              "Failed transport cannot falsely confirm a friend request")
        friendLookup.friendSearch.sending["sam-one"] = UUID()
        try lookupReceive(["type":"friend_request_sent", "targetId":"sam-one"])
        check(friendLookup.friendSearch.players[0].relationship == .outgoing && friendLookup.friendSearch.sending.isEmpty,
              "Only the server acknowledgement marks a friend request sent")
        try lookupReceive(["type":"friend_added", "friend":["id":"sam-two", "name":"Sam", "avatar":"fox"]])
        check(friendLookup.friendSearch.players[1].relationship == .friends && friendLookup.friends.count == 1,
              "Accepting a received request becomes Friends after server confirmation")
        try lookupReceive(["type":"friend_removed", "id":"sam-two"])
        check(friendLookup.friendSearch.players[1].relationship == .none,
              "A removed friend can be added again without stale relationship state")
        try lookupReceive(["type":"friend_request_rejected", "targetId":"sam-two", "reason":"already_sent"])
        check(friendLookup.friendSearch.players[1].relationship == .outgoing,
              "A confirmed existing request is displayed instead of offering a duplicate")
        friendLookup.prepareFriendSearch("Sam")
        friendLookup.friendSearch.requestID = "latest"
        try lookupReceive(["type":"friend_search_failed", "requestId":"old-query"])
        check(friendLookup.friendSearch.loading, "A stale search error cannot interrupt a newer search")
        try lookupReceive(["type":"friend_search_failed", "requestId":"latest"])
        check(!friendLookup.friendSearch.loading && friendLookup.friendSearch.error != nil,
              "Current search failure offers a recoverable error")
        friendLookup.friendSearch.loading = true
        friendLookup.friendSearch.sending["sam-one"] = UUID()
        friendLookup.disconnect()
        check(!friendLookup.friendSearch.loading && friendLookup.friendSearch.sending.isEmpty,
              "Connection loss releases search and add progress indicators")
        friendLookup.resetForSignOut()
        check(friendLookup.friendSearch.query.isEmpty && friendLookup.friendSearch.players.isEmpty,
              "Switching account clears the previous player's search results")
        func receive(_ object: [String: Any]) throws {
            game.handle(try JSONSerialization.data(withJSONObject: object))
        }
        func check(_ condition: Bool, _ message: String) {
            precondition(condition, message)
            print("PASS " + message)
        }
        let quitter = GameSocket()
        func quitReceive(_ object: [String: Any]) throws {
            quitter.handle(try JSONSerialization.data(withJSONObject: object))
        }
        try quitReceive(["type":"game_start", "gameId":"owned-match", "opponents":[], "totalRounds":6])
        quitter.stage = .roundIntro
        var quitAdCompletions = 0
        quitter.onCompletedMatch = { _ in quitAdCompletions += 1 }
        quitter.leaveCurrentGame()
        let quitRequest = quitter.leaveRequestID!
        let expiredQuitAttempt = quitter.leaveAttempt
        check(quitter.leavingGame && quitter.stage == .roundIntro && !quitter.recoverGameOnIdentify,
              "Leaving waits for server acknowledgement instead of pretending the game ended")
        try quitReceive(["type":"left_game", "requestId":quitRequest, "gameId":"someone-else"])
        check(quitter.leavingGame && quitter.stage == .roundIntro,
              "An acknowledgement for another game cannot close this match")
        try quitReceive(["type":"game_reconnected", "gameId":"owned-match", "score":999])
        check(quitter.score == 0 && !quitter.recoverGameOnIdentify,
              "Delayed recovery cannot undo an explicit pending leave")
        quitter.failLeaveRequest(attempt: expiredQuitAttempt)
        check(quitter.stage == .error && !quitter.leavingGame && quitter.leaveRequestID == quitRequest,
              "A missing leave acknowledgement offers retry and preserves the exact intended game")
        quitter.retryConnection()
        check(quitter.leavingGame && quitter.leaveRequestID == quitRequest,
              "Retry resends the same idempotent leave instead of resuming the abandoned match")
        quitter.failLeaveRequest(attempt: expiredQuitAttempt)
        check(quitter.leavingGame, "An old leave timeout cannot cancel a newer attempt")
        try quitReceive(["type":"left_game", "requestId":quitRequest, "gameId":"owned-match"])
        check(quitter.stage == .home && !quitter.leavingGame && quitter.activeGameID == nil
              && quitter.leaveRequestID == nil && quitter.returnToThemes && quitAdCompletions == 0,
              "A confirmed leave returns to topic selection without counting a completed game for ads")
        try quitReceive(["type":"game_start", "gameId":"next-match", "opponents":[], "totalRounds":6])
        quitter.stage = .roundIntro
        try quitReceive(["type":"left_game", "requestId":quitRequest, "gameId":"owned-match"])
        check(quitter.activeGameID == "next-match" && quitter.stage == .roundIntro,
              "A late duplicate leave acknowledgement cannot interrupt a new match")
        quitter.leaveCurrentGame(); quitter.resetForSignOut()
        check(quitter.stage == .authGate && quitter.leaveRequestID == nil && quitter.activeGameID == nil,
              "Signing out clears another account's pending leave intent")
        let mastered = GameSocket()
        mastered.followedThemes = ["science"]
        let masteredTopic: [String: Any] = ["key":"science", "level":40, "mastery":[
            "level":3, "tier":"intermediate", "provisional":false,
            "accuracy":78, "distinctAnswered":24, "progressToNext":0.4]]
        let masteredStats: [String: Any] = ["games":20, "wins":12, "streak":2, "xp":9000,
            "level":40, "xpIntoLevel":12, "xpForLevel":600,
            "topics":[["key":"football", "level":40]], "masteryTopics":[masteredTopic],
            "masterySummary":["topicsPlayed":1, "mastered":0, "bestTopicLevel":3]]
        mastered.handle(try JSONSerialization.data(withJSONObject: ["type":"stats", "stats":masteredStats]))
        check(mastered.topicProgress.count == 1 && mastered.topicProgress[0].key == "science"
              && mastered.topicProgress[0].mastery?.level == 3 && mastered.stats?.masterySummary?.bestTopicLevel == 3,
              "Current mastery summaries take precedence over the historical XP topic list")
        check(mastered.followedThemes == ["science"],
              "A result statistics snapshot cannot erase followed themes when the field is omitted")
        mastered.handle(try JSONSerialization.data(withJSONObject: ["type":"stats", "stats":[
            "games":20, "wins":12, "streak":2, "xp":9000, "level":40, "xpIntoLevel":12, "xpForLevel":600,
            "topics":[["key":"football", "level":40]]]]))
        check(mastered.topicProgress[0].key == "football" && mastered.topicProgress[0].mastery == nil,
              "An older server remains readable without inventing skill from historical XP")
        let savedLanguage = UserDefaults.standard.string(forKey: "quizzup.lang")
        let duel = GameSocket()
        let unrelatedLaunch = GameSocket()
        unrelatedLaunch.isStarting = true
        unrelatedLaunch.challengeFriend("bob", category: "science")
        check(unrelatedLaunch.isStarting,
              "A failed chat invitation cannot release an unrelated quick-play launch gate")
        duel.clientId = "alice"
        duel.challengeFriend("bob", category: "science")
        let invitationRequest = duel.duelAction!.id
        check(duel.duelActionError != nil && !duel.isStarting,
              "Unavailable transport preserves an invitation for retry without showing sent success")
        duel.retryDuelAction()
        check(duel.duelAction?.id == invitationRequest,
              "Retry reuses the same idempotent invitation request")
        var invitation: [String: Any] = ["id":"duel-c1", "fromId":"alice", "toId":"bob", "category":"science", "status":"pending", "mode":"live"]
        let invitationMessage: [String: Any] = ["id":"duel-m1", "fromId":"alice", "toId":"bob", "kind":"challenge", "text":"", "createdAt":1, "challenge":invitation]
        duel.handle(try JSONSerialization.data(withJSONObject: ["type":"dm_sent", "requestId":"old-request", "message":invitationMessage]))
        check(duel.duelAction?.id == invitationRequest,
              "A stale creation acknowledgement cannot close the current picker")
        duel.handle(try JSONSerialization.data(withJSONObject: ["type":"dm_sent", "requestId":invitationRequest, "message":invitationMessage]))
        check(duel.duelAction == nil && duel.lastConfirmedDuelRequestID == invitationRequest && duel.messages["bob"]?.count == 1,
              "Server confirmation resolves the matching picker and repeated receipts keep one message")
        duel.duelAction = NativeDuelAction(id: "decline-current", peerID: "bob", category: "science", challengeID: "duel-c2", accept: false)
        invitation["id"] = "duel-c2"; invitation["fromId"] = "bob"; invitation["toId"] = "alice"; invitation["status"] = "declined"
        duel.handle(try JSONSerialization.data(withJSONObject: ["type":"social_error", "action":"challenge_create", "requestId":"old-request", "code":"PLAYERS_UNAVAILABLE"]))
        check(duel.duelActionError == nil && duel.socialError == nil,
              "An old action failure cannot fail a current duel request or show a false chat error")
        duel.handle(try JSONSerialization.data(withJSONObject: ["type":"challenge_action_confirmed", "requestId":"decline-current", "challenge":invitation]))
        check(duel.duelAction == nil && duel.lastConfirmedDuelRequestID == "decline-current",
              "A refusal is shown only after the matching response receipt")
        duel.duelAction = NativeDuelAction(id: "accept-retry", peerID: "bob", category: "science", challengeID: "duel-c2", accept: true)
        duel.isStarting = true; duel.duelOwnsLaunchGate = true
        invitation["status"] = "accepted"
        duel.handle(try JSONSerialization.data(withJSONObject: ["type":"challenge_action_confirmed", "requestId":"accept-retry", "challenge":invitation]))
        check(duel.duelAction == nil && !duel.isStarting && !duel.duelOwnsLaunchGate,
              "A delayed confirmed acceptance releases its own retry gate before an ad callback resumes")
        duel.duelAction = NativeDuelAction(id: "cancelled-gate", peerID: "bob", category: "science", challengeID: "duel-c2", accept: true)
        duel.isStarting = true; duel.duelOwnsLaunchGate = true
        duel.playAgain()
        duel.isStarting = true
        duel.handle(try JSONSerialization.data(withJSONObject: ["type":"challenge_action_confirmed", "requestId":"cancelled-gate", "challenge":invitation]))
        check(duel.isStarting && !duel.duelOwnsLaunchGate,
              "A result dismissal invalidates duel gate ownership before a later launch or receipt")
        duel.isStarting = false
        duel.challengeFriend("bob", category: "science")
        duel.resetForSignOut()
        check(duel.duelAction == nil && duel.duelActionError == nil && duel.lastConfirmedDuelRequestID == nil,
              "Signing out clears another account's duel action and confirmation")
        defer {
            if let savedLanguage { UserDefaults.standard.set(savedLanguage, forKey: "quizzup.lang") }
            else { UserDefaults.standard.removeObject(forKey: "quizzup.lang") }
        }
        let localized = GameSocket()
        localized.lang = "fr"
        localized.question = Question(round: 1, totalRounds: 6, question: "Quelle planète est rouge ?",
                                      category: "Science", icon: "", answers: ["Mars", "Vénus", "Saturne", "Jupiter"],
                                      timeLimit: 10, isBonus: false, image: nil, credit: nil)
        localized.roundIntro = RoundIntro(round: 1, totalRounds: 6, category: "Science", icon: "", isBonus: false)
        localized.stage = .question
        localized.selectedAnswer = 0
        localized.timeLeft = 6
        localized.toggleLang()
        check(localized.lang == "en" && UserDefaults.standard.string(forKey: "quizzup.lang") == "en",
              "Language changes update and persist the preference immediately")
        check(localized.stage == .question && localized.question?.question == "Quelle planète est rouge ?"
              && localized.question?.answers == ["Mars", "Vénus", "Saturne", "Jupiter"]
              && localized.roundIntro?.round == 1 && localized.selectedAnswer == 0 && localized.timeLeft == 6,
              "Changing the UI language never changes an active question, answer order, selection or clock")
        localized.stage = .waiting
        localized.cancelPending = true
        localized.toggleLang()
        check(localized.stage == .waiting && localized.cancelPending && !localized.isStarting,
              "Changing language does not bypass a pending queue cancellation or start another match")
        let returningID = "restore-test-\(UUID().uuidString)"
        let newID = "setup-test-\(UUID().uuidString)"
        defer {
            UserDefaults.standard.removeObject(forKey: "quizzup.profileComplete.\(returningID)")
            UserDefaults.standard.removeObject(forKey: "quizzup.profileComplete.\(newID)")
        }
        let restore = GameSocket()
        restore.identify(idToken: "capture-fixture", authManager: AuthManager())
        restore.handle(try JSONSerialization.data(withJSONObject: ["type":"identified", "profile":["id":returningID, "name":"Alice", "avatar":"fox"]]))
        check(restore.stage == .authGate, "Restore waits for authoritative account statistics")
        let playedStats: [String: Any] = ["games":2, "wins":1, "streak":0, "xp":357, "level":2, "xpIntoLevel":157, "xpForLevel":200]
        restore.handle(try JSONSerialization.data(withJSONObject: ["type":"stats", "stats":playedStats]))
        check(restore.stage == .home && !restore.restoringSession, "Existing player resumes directly at home")
        let fresh = GameSocket()
        fresh.identify(idToken: "capture-fixture", authManager: AuthManager())
        fresh.handle(try JSONSerialization.data(withJSONObject: ["type":"identified", "profile":["id":newID, "name":"Player123", "avatar":"robot"]]))
        var emptyStats = playedStats
        emptyStats["games"] = 0
        fresh.handle(try JSONSerialization.data(withJSONObject: ["type":"stats", "stats":emptyStats]))
        check(fresh.stage == .join, "A different new account still gets its own profile setup")
        check(fresh.name.isEmpty && fresh.avatar == "robot", "A new account starts with a deliberate empty nickname and neutral avatar")
        fresh.name = "   "
        fresh.completeProfile(avatar: "owl")
        check(!fresh.profileSaving && fresh.stage == .join && fresh.socialError != nil,
              "A blank nickname cannot submit or bypass required profile setup")
        fresh.name = "Nova"
        fresh.profileSaving = true
        let failedAttempt = fresh.profileSaveAttempt
        fresh.failProfileSave(attempt: failedAttempt)
        check(!fresh.profileSaving && fresh.stage == .join && fresh.name == "Nova" && fresh.socialError != nil,
              "A failed or timed-out profile save unlocks the preserved draft without opening Home")
        fresh.profileSaving = true
        fresh.failProfileSave(attempt: failedAttempt)
        check(fresh.profileSaving, "A late failure from a previous save cannot cancel a retry")
        check(!fresh.send(["type":"profile_update", "name":"Nova", "avatar":"owl"]) && !fresh.profileSaving,
              "An unavailable transport releases profile saving immediately")
        fresh.avatar = "owl"
        fresh.disconnect()
        fresh.stage = .authGate; fresh.restoringSession = true
        fresh.handle(try JSONSerialization.data(withJSONObject: ["type":"identified", "profile":["id":newID, "name":"Player123", "avatar":"robot"]]))
        fresh.handle(try JSONSerialization.data(withJSONObject: ["type":"stats", "stats":emptyStats]))
        check(fresh.stage == .join && fresh.name == "Nova" && fresh.avatar == "owl",
              "Reconnecting the same incomplete account restores its nickname draft instead of a generated name")
        fresh.restoringSession = false
        fresh.stage = .error
        fresh.retryConnection()
        check(fresh.stage == .authGate, "Retry after an incomplete setup returns to account restoration")
        fresh.identify(idToken: "capture-fixture", authManager: AuthManager())
        fresh.handle(try JSONSerialization.data(withJSONObject: ["type":"stats", "stats":emptyStats]))
        check(fresh.stage == .join, "Retried new account still requires confirmed profile setup")
        fresh.profileSaving = true
        let acknowledgedAttempt = fresh.profileSaveAttempt
        fresh.handle(try JSONSerialization.data(withJSONObject: ["type":"profile_updated", "profile":["id":newID, "name":"Sam", "avatar":"owl"]]))
        fresh.socialError = nil
        fresh.failProfileSave(attempt: acknowledgedAttempt)
        check(!fresh.profileSaving && fresh.socialError == nil && fresh.name == "Sam",
              "A late timeout cannot overwrite acknowledged profile success")
        check(fresh.stage == .home, "Only acknowledged profile completion opens home")
        fresh.stage = .authGate
        fresh.restoringSession = true
        fresh.handle(try JSONSerialization.data(withJSONObject: ["type":"stats", "stats":emptyStats]))
        check(fresh.stage == .home, "An account with a completed profile resumes even before its first game")
        fresh.stage = .question
        fresh.restoringSession = true
        fresh.handle(try JSONSerialization.data(withJSONObject: ["type":"stats", "stats":playedStats]))
        check(fresh.stage == .question && !fresh.restoringSession, "Restored account statistics cannot replace a recovered active duel")
        let tutor = GameSocket()
        let tutorID = "tutorial-\(UUID().uuidString)"
        let otherID = "tutorial-other-\(UUID().uuidString)"
        let recoveredID = "tutorial-recovered-\(UUID().uuidString)"
        let bypassID = "tutorial-bypass-\(UUID().uuidString)"
        defer {
            for id in [tutorID, otherID, recoveredID, bypassID] {
                UserDefaults.standard.removeObject(forKey: "quizzup.onboardingPending.\(id)")
                UserDefaults.standard.removeObject(forKey: "quizzup.profileComplete.\(id)")
            }
        }
        func tutorReceive(_ object: [String: Any]) throws {
            tutor.handle(try JSONSerialization.data(withJSONObject: object))
        }
        var onboardingWire: [String: Any] = ["version":1, "status":"pending", "rulesSeen":false,
            "communitySeen":false, "progressionSeen":false, "profileComplete":true]
        tutor.identify(idToken: "capture-fixture", authManager: AuthManager())
        try tutorReceive(["type":"identified", "profile":["id":tutorID, "name":"Sam", "avatar":"robot"], "onboarding":onboardingWire])
        try tutorReceive(["type":"stats", "stats":emptyStats])
        check(tutor.stage == .home && tutor.onboarding.showsWelcome,
              "Server-confirmed profile survives reinstall before the first game and invites the new player")
        tutor.queuePlaySheetLaunch(category: "science", solo: true)
        check(tutor.onboardingLaunch == nil && !tutor.isStarting,
              "Selecting a mode only queues intent while the play sheet is dismissing")
        tutor.completePlaySheetDismissal()
        check(tutor.onboardingLaunch?.category == "science" && tutor.onboardingLaunch?.solo == true && !tutor.isStarting,
              "The dismissal callback preserves the chosen solo mode and topic without starting before rules")
        tutor.onboardingLaunch = nil
        tutor.completePlaySheetDismissal()
        check(tutor.onboardingLaunch == nil && !tutor.isStarting,
              "A cancelled or already drained play sheet cannot start a match")
        tutor.startWithCategory("science")
        check(tutor.onboardingLaunch?.category == "science" && !tutor.isStarting && tutor.stage == .home,
              "First chosen duel waits at real mode rules before any matchmaking request")
        tutor.updateOnboarding(.skip)
        check(tutor.onboardingLaunch == nil && !tutor.onboarding.offersContext && tutor.onboarding.server?.status == .pending,
              "Skip immediately exits help while the saved account status still awaits acknowledgement")
        try tutorReceive(["type":"onboarding_update_failed", "clientId":tutorID, "code":"STORAGE_UNAVAILABLE"])
        check(tutor.onboarding.pending.contains(.skip) && tutor.onboardingSyncError != nil,
              "A failed skip remains an unsaved retry intent with an honest error")
        try tutorReceive(["type":"identified", "profile":["id":tutorID, "name":"Sam", "avatar":"robot"], "onboarding":onboardingWire])
        check(tutor.onboarding.pending.contains(.skip) && !tutor.onboarding.showsWelcome,
              "Reconnect retains the same account's unacknowledged skip")
        onboardingWire["profileComplete"] = false
        onboardingWire["status"] = "skipped"
        try tutorReceive(["type":"identified", "profile":["id":otherID, "name":"Player", "avatar":"robot"], "onboarding":onboardingWire])
        tutor.stage = .authGate; tutor.restoringSession = true
        try tutorReceive(["type":"stats", "stats":emptyStats])
        check(tutor.stage == .join && tutor.onboarding.pending.isEmpty,
              "Switching account clears another user's writes, and skipped tutorial cannot bypass a required pseudo")
        var stale = onboardingWire; stale["profileComplete"] = true
        try tutorReceive(["type":"onboarding_updated", "clientId":tutorID, "onboarding":stale])
        check(tutor.onboarding.server?.profileComplete == false,
              "An old account's late onboarding acknowledgement cannot complete this account's profile")
        try tutorReceive(["type":"profile_updated", "profile":["id":otherID, "name":"Sam", "avatar":"robot"], "onboarding":stale])
        check(tutor.stage == .home && tutor.onboarding.server?.profileComplete == true && !tutor.onboarding.offersContext,
              "A skipped account can complete its required pseudo without restarting the tutorial")
        tutor.resetForSignOut()
        check(tutor.name.isEmpty && tutor.avatar == "robot"
              && UserDefaults.standard.string(forKey: "quizzup.name") == nil
              && UserDefaults.standard.string(forKey: "quizzup.avatar") == nil,
              "Signing out clears the previous account's cached nickname and avatar")
        check(tutor.onboarding.server == nil && tutor.onboardingLaunch == nil && tutor.onboarding.pending.isEmpty,
              "Sign out removes all presented help and account-bound in-memory intents")
        let recoveredTutorial = GameSocket()
        let endWire: [String: Any] = ["type":"game_end", "finalScore":80, "won":true, "tie":false,
            "others":[], "leaderboard":[], "reason":"complete", "coins":0, "xp":120,
            "xpBreakdown":["matchScore":80, "finishBonus":40, "winBonus":0, "xpTotal":120], "stats":playedStats]
        recoveredTutorial.handle(try JSONSerialization.data(withJSONObject: endWire))
        let adGame = GameSocket()
        var deferredLaunch: (() -> Void)?
        var launches = 0
        adGame.beforeStartingMatch = { deferredLaunch = $0 }
        adGame.beginMatch { launches += 1 }
        check(adGame.isStarting && launches == 0, "The pre-game gate runs before server readiness")
        adGame.beginMatch { launches += 100 }
        deferredLaunch?()
        deferredLaunch?()
        check(launches == 1, "Double taps and duplicate ad callbacks only launch once")
        adGame.playAgain()
        check(!adGame.isStarting, "Returning home does not open the ad gate")
        adGame.isStarting = true
        adGame.respondToChallenge("unrelated-declined-challenge", accept: false)
        check(adGame.isStarting, "Declining an unrelated challenge preserves an in-flight launch")
        adGame.playAgain()
        var completedIDs: [String] = []
        adGame.onCompletedMatch = { completedIDs.append($0) }
        var adEnd = endWire
        adEnd["gameId"] = "ads-completed-game"
        adGame.handle(try JSONSerialization.data(withJSONObject: adEnd))
        adEnd["reason"] = "opponent_left"
        adGame.handle(try JSONSerialization.data(withJSONObject: adEnd))
        check(completedIDs == ["ads-completed-game"], "Only server-confirmed completed games advance ad cadence")
        check(recoveredTutorial.stage == .finished && !recoveredTutorial.onboardingProgressionVisible,
              "A recovered final result waits for this account's onboarding eligibility")
        var recoveredState = onboardingWire
        recoveredState["status"] = "completed"; recoveredState["profileComplete"] = true
        recoveredTutorial.handle(try JSONSerialization.data(withJSONObject: ["type":"identified",
            "profile":["id":recoveredID, "name":"Sam", "avatar":"robot"], "onboarding":recoveredState]))
        check(recoveredTutorial.onboardingProgressionVisible,
              "Identifying after a recovered final result reveals its still-unseen progression explanation")
        let bypassTutorial = GameSocket()
        var pendingState = recoveredState; pendingState["status"] = "pending"
        bypassTutorial.handle(try JSONSerialization.data(withJSONObject: ["type":"identified",
            "profile":["id":bypassID, "name":"Sam", "avatar":"robot"], "onboarding":pendingState]))
        bypassTutorial.handle(try JSONSerialization.data(withJSONObject: ["type":"game_start", "opponents":[], "totalRounds":6]))
        check(!bypassTutorial.onboarding.showsWelcome && bypassTutorial.onboarding.pending.contains(.complete)
              && bypassTutorial.onboarding.server?.status == .pending,
              "Starting a real game without the invitation dismisses the first-quiz welcome while awaiting saved completion")
        try receive(["type":"identified", "profile":["id":"alice", "name":"Alice", "avatar":"fox"]])
        check(game.clientId == "alice" && game.name == "Alice" && game.avatar == "fox", "Canonical server identity")
        game.roomScreenOpen = true
        game.roomPending = true
        let room: [String: Any] = ["type":"room_created", "code":"AB234", "players":[["id":"self", "name":"Alice", "avatar":"fox", "connected":true]], "isHost":true, "canStart":false]
        try receive(room)
        check(!game.roomPending && game.privateRoom?.code == "AB234" && game.privateRoom?.canStart == false, "Only a confirmed room is presented, with the server’s launch eligibility")
        var readyRoom = room
        readyRoom["type"] = "room_update"
        readyRoom["canStart"] = true
        try receive(readyRoom)
        var afterRoomAd: (() -> Void)?
        game.beforeStartingMatch = { afterRoomAd = $0 }
        game.startPrivateRoom(game.privateRoom!)
        check(game.isStarting && !game.roomPending, "Room readiness is not sent before the interstitial closes")
        var unreadyRoom = room
        unreadyRoom["type"] = "room_update"
        try receive(unreadyRoom) // The guest leaves while the host watches the ad.
        afterRoomAd?()
        check(!game.roomPending && !game.isStarting && game.roomError != nil,
              "A room that becomes unready during an ad cancels cleanly and can be retried")
        try receive(readyRoom)
        check(game.privateRoom?.canStart == true && game.roomError == nil,
              "A returning guest restores the current room eligibility after the cancelled launch")
        game.startPrivateRoom(game.privateRoom!)
        var replacementRoom = readyRoom
        replacementRoom["code"] = "CD567"
        try receive(replacementRoom)
        afterRoomAd?()
        check(!game.roomPending && !game.isStarting && game.roomError != nil,
              "A deferred launch cannot start a different replacement room")
        game.beforeStartingMatch = { $0() }
        try receive(["type":"room_closed"])
        check(game.privateRoom == nil && game.roomError != nil, "Remote room closure clears the lobby and displays a recovery message")
        try receive(["type":"leaderboard_list", "category":"science", "entries":[["id":"alice", "rank":1, "name":"Alice", "avatar":"fox", "xp":84]]])
        check(game.topicLeaderboards["science"]?.first?.score == 84, "The category ranking uses authoritative topic XP")
        try receive(["type":"game_start", "totalRounds":6, "opponents":[["id":"old", "clientId":"bob", "name":"Bob", "avatar":"owl"]]])
        check(game.opponents.count == 1 && game.opponents[0].score == 0, "Game start without score defaults")
        game.isStarting = true
        try receive(["type":"game_reconnected", "score":34, "totalRounds":6, "opponents":[["id":"new", "name":"Bob", "avatar":"owl", "score":28, "answered":true]]])
        check(!game.isStarting && game.score == 34 && game.opponents[0].id == "new" && game.opponents[0].score == 28, "Recovered game restores scores and clears start lock")
        let question: [String: Any] = ["type":"question", "round":3, "totalRounds":6, "question":"Question", "category":"Science", "icon":"", "answers":["A","B","C","D"], "timeLimit":10, "isBonus":false, "readingMs":1500, "answerOpensInMs":2050, "remainingMs":10000]
        try receive(question)
        check(!game.answersVisible && !game.answerInputOpen && game.timeLeft == 10, "Question appears before answers without spending answer time")
        check(!game.opponents[0].answered, "A new round resets the previous opponent answer")
        try receive(["type":"opponent_answered", "id":"new"])
        var answering = question
        answering.merge(["readingMs":0, "answerOpensInMs":0, "remainingMs":6000]) { _, new in new }
        try receive(answering)
        try receive(["type":"answer_ack", "round":3, "yourAnswer":1, "yourCorrect":true, "pointsEarned":18, "yourScore":52])
        let acceptedClock = game.timeLeft
        game.refreshRoundClock(at: Date().addingTimeInterval(1.25))
        check(game.timeLeft > 0 && game.timeLeft < acceptedClock && game.answerAccepted && !game.answerInputOpen,
              "Accepted answer stays locked while the shared opponent deadline keeps counting down")
        let feedbackID = game.answerFeedback?.id
        check(game.answerFeedback?.correct == true, "Correct sound is requested only after a confirmed answer")
        try receive(["type":"answer_ack", "round":3, "yourAnswer":1, "yourCorrect":true, "pointsEarned":18, "yourScore":52])
        check(game.answerFeedback?.id == feedbackID, "Duplicate acknowledgements do not replay answer sounds")
        game.refreshRoundClock(at: Date().addingTimeInterval(9))
        check(game.timeLeft == 0 && !game.answerInputOpen, "The shared deadline expires without reopening a submitted answer")
        try receive(["type":"opponent_answered", "id":"new"])
        var recovered = question
        recovered.merge(["reconnect":true, "answered":true, "yourAnswer":1, "yourCorrect":true, "pointsEarned":18, "readingMs":0, "answerOpensInMs":0, "remainingMs":4300]) { _, new in new }
        try receive(recovered)
        check(game.answerAccepted && game.selectedAnswer == 1 && !game.answerInputOpen && game.opponents[0].answered, "Recovered answer remains locked and opponent state survives")
        check(game.answerFeedback == nil, "A recovered answer does not replay old feedback")
        let recoveredClock = game.timeLeft
        game.refreshRoundClock(at: Date().addingTimeInterval(1.25))
        check(game.timeLeft > 0 && game.timeLeft < recoveredClock && !game.answerInputOpen,
              "Recovered accepted answer resumes the server remaining time without reopening input")
        try receive(["type":"round_result", "round":3, "correctIndex":1, "yourAnswer":1, "yourCorrect":true, "pointsEarned":18, "yourScore":52, "others":[["id":"new", "answered":true, "correct":true, "score":45]]])
        check(game.score == 52 && game.opponents[0].score == 45 && game.reveal?.correctIndex == 1, "Reveal advances both authoritative score rails")
        game.isStarting = true
        try receive(["type":"already_playing"])
        check(!game.isStarting && game.stage == .question, "Duplicate start rejection preserves recovered duel")
        game.profileSaving = true
        try receive(["type":"rate_limited"])
        check(!game.profileSaving && game.stage == .question && game.socialError != nil, "Rate limiting remains recoverable")
        game.profileSaving = true
        try receive(["type":"profile_update_failed", "code":"CONTENT_NOT_ALLOWED"])
        check(!game.profileSaving && game.socialError == game.t("contentNotAllowed"), "Rejected profile content gives an actionable localized error")
        game.community.publishing = true
        try receive(["type":"community_error", "action":"post_create", "code":"CONTENT_NOT_ALLOWED"])
        check(!game.community.publishing && game.community.error == game.t("contentNotAllowed"), "Rejected community content unlocks the preserved draft with a localized error")
        let message: [String: Any] = ["id":"m1", "fromId":"alice", "toId":"bob", "kind":"text", "text":"On joue ?", "createdAt":1793920000000, "clientMessageId":"draft1"]
        game.pendingMessageID = "draft1"
        try receive(["type":"dm_sent", "message":message])
        check(game.pendingMessageID == nil && game.lastSentMessageID == "draft1" && game.messages["bob"]?.count == 1, "Only server acknowledgement confirms a sent message")
        try receive(["type":"dm_sent", "message":message])
        check(game.messages["bob"]?.count == 1, "Repeated message acknowledgement is idempotent")
        try receive(["type":"dm", "message":["id":"broken"]])
        check(game.messages["bob"]?.count == 1, "Malformed message cannot erase a conversation")
        let earlier: [String: Any] = ["id":"m0", "fromId":"bob", "toId":"alice", "kind":"text", "text":"Salut", "createdAt":1793919999000]
        try receive(["type":"dm_history", "targetId":"bob", "messages":[earlier], "hasMore":true])
        check(game.messages["bob"]?.map(\.id) == ["m0", "m1"] && game.historyHasMore["bob"] == true, "Earlier history merges without discarding newer confirmed messages")
        let unaffectedAuth = AuthManager()
        game.identify(idToken: "capture-fixture", authManager: unaffectedAuth)
        try receive(answering)
        game.isStarting = true; game.cancelPending = true; game.rematchWaiting = true
        try receive(["type":"match_aborted", "code":"ACCOUNT_DELETED"])
        check(game.stage == .home && game.question == nil && game.roundIntro == nil && game.reveal == nil && game.result == nil,
              "An aborted match returns the unaffected opponent home without stale round or result UI")
        check(!game.isStarting && !game.cancelPending && !game.rematchWaiting && !game.answerInputOpen && !game.recoverGameOnIdentify,
              "An aborted match clears pending match controls and retained recovery")
        check(!unaffectedAuth.deletionResumed && game.clientId == "alice" && game.connected && game.messages["bob"]?.count == 2,
              "Opponent account deletion preserves this player's identity, transport and conversations")
        let abortedClock = game.timeLeft
        game.refreshRoundClock(at: Date().addingTimeInterval(60))
        check(game.timeLeft == abortedClock, "The cancelled round clock cannot update after an aborted match")
        try receive(["type":"game_start", "totalRounds":6, "opponents":[]])
        try receive(answering)
        check(game.stage == .question && game.answerInputOpen && game.recoverGameOnIdentify,
              "The unaffected player can enter a fresh game after cancellation")
        game.conversationOpen = true; game.activeConversation = "bob"
        check(game.recoverGameOnIdentify, "A fresh launch can recover a retained game")
        game.playAgain()
        check(!game.recoverGameOnIdentify, "Leaving results prevents replaying the retained finished game")
        game.disconnect()
        check(!game.recoverGameOnIdentify, "A transport loss preserves intentional result dismissal")
        try receive(["type":"game_reconnected", "score":52, "totalRounds":6, "opponents":[]])
        check(game.recoverGameOnIdentify, "An authoritative active-game recovery restores recovery for its eventual result")
        game.playAgain()
        try receive(["type":"game_start", "totalRounds":6, "opponents":[]])
        check(game.recoverGameOnIdentify, "A newly started game restores active and result recovery")
        game.resetForSignOut()
        check(game.stage == .authGate && game.clientId == nil && game.messages.isEmpty && game.activeConversation == nil && !game.conversationOpen, "Sign out clears account and conversation state")
        let deletingAuth = AuthManager()
        game.identify(idToken: "capture-fixture", authManager: deletingAuth)
        try receive(["type":"auth_required", "code":"ACCOUNT_DELETED"])
        check(deletingAuth.deletionResumed && game.stage == .authGate, "A server deletion tombstone opens identity cleanup instead of retrying gameplay")
        print("Verified native receiver contracts with no live network or identity provider")
    }
}

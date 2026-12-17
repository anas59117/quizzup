import Foundation

@MainActor
extension GameSocket {
    func challengeFriend(_ id: String, category: String) {
        guard duelAction == nil || duelActionError != nil else { return }
        if let action = duelAction, action.peerID == id, action.category == category, action.challengeID == nil {
            retryDuelAction(); return
        }
        duelAction = NativeDuelAction(id: UUID().uuidString, peerID: id, category: category)
        transmitDuelAction()
    }

    func respondToChallenge(_ id: String, accept: Bool) {
        if let action = duelAction, action.challengeID == id, action.accept == accept, duelActionError != nil {
            retryDuelAction(); return
        }
        guard duelAction == nil || duelActionError != nil,
              let challenge = messages.values.flatMap({ $0 }).compactMap(\.challenge).first(where: { $0.id == id }),
              challenge.toId == clientId, challenge.status == "pending" else { return }
        duelAction = NativeDuelAction(id: UUID().uuidString, peerID: challenge.fromId,
                                     category: challenge.category, challengeID: id, accept: accept)
        transmitDuelAction()
    }

    func retryDuelAction() {
        guard duelAction != nil, duelActionError != nil else { return }
        transmitDuelAction()
    }

    private func transmitDuelAction() {
        guard let action = duelAction else { return }
        duelAttempt = UUID()
        let attempt = duelAttempt
        duelActionError = nil; socialError = nil
        guard connected, clientId != nil else { failDuelAction(); return }
        guard !isStarting else { failDuelAction(); return }
        let deliver = { [weak self] in
            guard let self, self.duelAction?.id == action.id, self.duelAttempt == attempt else { return }
            if self.duelOwnsLaunchGate {
                self.isStarting = false; self.duelOwnsLaunchGate = false
            }
            var payload: [String: Any] = ["requestId": action.id]
            if let challenge = action.challengeID, let accept = action.accept {
                payload.merge(["type": "challenge_respond", "challengeId": challenge, "accept": accept]) { _, new in new }
            } else if let category = action.category {
                payload.merge(["type": "challenge_create", "targetId": action.peerID, "category": category, "mode": "live"]) { _, new in new }
            } else { self.failDuelAction(); return }
            guard self.send(payload) else { self.failDuelAction(); return }
            Task {
                try? await Task.sleep(nanoseconds: 15_000_000_000)
                guard self.duelAction?.id == action.id, self.duelAttempt == attempt, self.duelActionError == nil else { return }
                self.failDuelAction()
            }
        }
        if action.accept == true {
            duelOwnsLaunchGate = true
            beginMatch(deliver)
        } else { deliver() }
    }

    func failDuelAction(code: String? = nil) {
        guard duelAction != nil else { return }
        duelAttempt = UUID()
        if duelOwnsLaunchGate { isStarting = false; duelOwnsLaunchGate = false }
        switch code {
        case "CHALLENGE_PENDING":
            duelActionError = lang == "fr" ? "Une invitation est déjà en attente dans cette conversation." : "An invitation is already waiting in this conversation."
        case "CHALLENGE_UNAVAILABLE":
            duelActionError = lang == "fr" ? "Cette invitation n’est plus disponible. Recharge la conversation." : "This invitation is no longer available. Reload the conversation."
        case "PLAYERS_UNAVAILABLE":
            duelActionError = lang == "fr" ? "Ton ami doit être connecté et disponible pour jouer en direct." : "Your friend must be online and available to play live."
        case "NOT_FRIENDS", "CHALLENGE_FORBIDDEN":
            duelActionError = lang == "fr" ? "Ce duel n’est plus disponible avec ce joueur." : "This duel is no longer available with this player."
        default:
            duelActionError = lang == "fr" ? "La demande n’est pas encore confirmée. Tu peux réessayer." : "The request is not confirmed yet. You can retry."
        }
    }

    // A server event for an earlier request cannot resolve a later invitation.
    func handleDuelEvent(_ type: String, object: [String: Any]) -> Bool {
        if type == "challenge_action_confirmed" {
            if let raw = object["challenge"] as? [String: Any], let challenge = decode(raw, as: NativeChallenge.self) {
                _ = handleSocial("challenge_updated", object: ["challenge": raw])
                confirmDuelAction(requestID: object["requestId"] as? String, challenge: challenge)
            }
            return true
        }
        if type == "dm_sent", let message = decode(object["message"], as: NativeMessage.self), let challenge = message.challenge {
            confirmDuelAction(requestID: object["requestId"] as? String, challenge: challenge)
        }
        if type == "social_error", let action = duelAction,
           object["requestId"] as? String == action.id {
            failDuelAction(code: object["code"] as? String)
            return true
        }
        if type == "social_error", object["requestId"] is String,
           ["challenge_create", "challenge_respond"].contains(object["action"] as? String ?? "") {
            return true
        }
        return false
    }

    private func confirmDuelAction(requestID: String?, challenge: NativeChallenge) {
        guard let action = duelAction, requestID == action.id else { return }
        if let id = action.challengeID {
            guard challenge.id == id, challenge.toId == clientId, challenge.fromId == action.peerID else { return }
            guard action.accept == true ? ["accepted", "completed", "expired"].contains(challenge.status) : challenge.status == "declined" else { return }
        } else {
            guard challenge.fromId == clientId, challenge.toId == action.peerID, challenge.category == action.category else { return }
        }
        lastConfirmedDuelRequestID = action.id
        if duelOwnsLaunchGate { isStarting = false; duelOwnsLaunchGate = false }
        duelAttempt = UUID()
        duelAction = nil; duelActionError = nil
    }
}

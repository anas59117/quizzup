import SwiftUI

struct NativeLeaveGameButton: View {
    @EnvironmentObject var game: GameSocket
    @State private var showConfirmation = false
    private var fr: Bool { game.lang == "fr" }

    var body: some View {
        Button { showConfirmation = true } label: {
            HStack(spacing: 5) {
                if game.leavingGame { ProgressView().tint(.white) }
                else { Image(systemName: "xmark").accessibilityHidden(true) }
                Text(fr ? "Quitter" : "Leave")
            }
            .font(.caption.weight(.semibold)).padding(.horizontal, 10).frame(minHeight: 44)
            .background(Color.black.opacity(0.35), in: RoundedRectangle(cornerRadius: 10))
        }
        .buttonStyle(.plain).foregroundColor(.white).disabled(game.leavingGame)
        .accessibilityLabel(fr ? "Quitter la partie" : "Leave game")
        #if DEBUG && STORE_CAPTURE
        .onAppear {
            if StoreCaptureConfiguration.options?.screen == "question-leave" {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { showConfirmation = true }
            }
        }
        #endif
        .confirmationDialog(fr ? "Quitter cette partie ?" : "Leave this game?", isPresented: $showConfirmation, titleVisibility: .visible) {
            Button(fr ? "Quitter la partie" : "Leave game", role: .destructive) { game.leaveCurrentGame() }
            Button(fr ? "Continuer à jouer" : "Keep playing", role: .cancel) { }
        } message: {
            Text(game.soloMode
                 ? (fr ? "Tu reviendras au choix des thèmes. Cette partie sera abandonnée." : "You will return to the topics. This game will be abandoned.")
                 : (fr ? "Tu reviendras au choix des thèmes. Quitter compte comme un forfait." : "You will return to the topics. Leaving counts as a forfeit."))
        }
    }
}

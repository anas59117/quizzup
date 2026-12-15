import SwiftUI

struct ContentView: View {
    @EnvironmentObject var game: GameSocket
    @EnvironmentObject private var auth: AuthManager
    @EnvironmentObject private var audio: NativeAudioManager
    @Environment(\.scenePhase) private var scenePhase
    @AppStorage(NativeAppearance.storageKey) private var appearance = NativeAppearance.defaultValue.rawValue

    private var appearanceScheme: ColorScheme? {
        switch game.stage {
        case .waiting, .roundIntro, .question, .finished: return .dark
        default: return Theme.colorScheme(for: .stored(appearance))
        }
    }

    private var musicCue: NativeMusicCue? {
        switch game.stage {
        case .waiting: return .search
        case .roundIntro, .question: return .duel
        default: return nil
        }
    }

    var body: some View {
        ZStack {
            Theme.pageBackground.ignoresSafeArea()
            switch game.stage {
            case .authGate: AuthGateView()
            case .join: JoinView()
            case .home: HomeView()
            case .waiting: WaitingView()
            case .roundIntro: RoundIntroView()
            case .question: QuestionView()
            case .finished: ResultView()
            case .error: ErrorView()
            }
        }
        .foregroundColor(game.stage == .home ? nil : Theme.text)
        .preferredColorScheme(appearanceScheme)
        .overlay(alignment: .topLeading) {
            if game.stage == .roundIntro {
                NativeLeaveGameButton().padding(.leading, 16).padding(.top, 6)
            }
        }
        .overlay(alignment: .topTrailing) {
            if game.stage == .waiting || game.stage == .roundIntro {
                NativeAudioToggle().padding(.trailing, 16).padding(.top, 6)
            }
        }
        .sheet(item: $game.onboardingLaunch) { launch in
            NativeOnboardingGuide(solo: launch.solo, manual: launch.manual, initialPractice: launch.initialPractice)
        }
        .onAppear {
            game.loadCategories()
            audio.setForeground(scenePhase == .active)
            audio.setContext(musicCue)
        }
        .onChange(of: game.stage) { stage in
            audio.setContext(musicCue)
            #if !(DEBUG && STORE_CAPTURE)
            AdsManager.shared.sceneBecameActive()
            #endif
            if stage == .finished, let result = game.result {
                audio.playVictory(NativeVictoryFeedback(won: result.won, tie: result.tie, solo: game.soloMode))
                #if !(DEBUG && STORE_CAPTURE)
                AdsManager.shared.requestTrackingAuthorizationIfNeeded()
                #endif
            }
        }
        .onChange(of: game.answerFeedback) { feedback in
            guard let feedback else { return }
            audio.setContext(musicCue)
            audio.playFeedback(feedback)
        }
        .onChange(of: auth.deletionPending) { pending in
            if pending { game.resetForSignOut() }
        }
        .onChange(of: scenePhase) { phase in
            audio.setForeground(phase == .active)
            if phase == .active {
                game.refreshRoundClock()
                #if !(DEBUG && STORE_CAPTURE)
                AdsManager.shared.sceneBecameActive()
                #endif
            }
        }
    }
}

struct ErrorView: View {
    @EnvironmentObject var game: GameSocket
    var body: some View {
        VStack(spacing: 16) {
            Text(game.t("connectionLost")).font(.title2.bold())
            Text(game.socialError ?? game.t("serverUnreachable")).foregroundColor(.white).multilineTextAlignment(.center)
            Button(game.t("retry")) { game.retryConnection() }
                .buttonStyle(PrimaryButtonStyle())
        }
        .padding()
    }
}

struct PrimaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .foregroundColor(Theme.onGold)
            .tint(Theme.onGold)
            .frame(maxWidth: .infinity)
            .padding()
            .background(Theme.gold)
            .cornerRadius(12)
            .opacity(configuration.isPressed ? 0.8 : 1)
    }
}

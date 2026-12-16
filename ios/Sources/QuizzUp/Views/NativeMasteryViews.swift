import SwiftUI

enum NativeMasteryCopy {
    static func level(_ mastery: NativeTopicMastery?, french: Bool) -> String {
        guard let mastery else { return french ? "À découvrir" : "Not explored yet" }
        return "\(french ? "Niveau" : "Level") \(min(10, max(1, mastery.level)))"
    }

    static func tier(_ value: String, french: Bool) -> String {
        switch value {
        case "intermediate": return french ? "Confirmé" : "Intermediate"
        case "advanced": return french ? "Avancé" : "Advanced"
        case "expert": return "Expert"
        default: return french ? "Découverte" : "Discovery"
        }
    }

    static func accuracy(_ value: Double) -> Int {
        value.isFinite ? Int(min(100, max(0, value)).rounded()) : 0
    }
}

struct NativeMasteryStatus: View {
    let mastery: NativeTopicMastery?
    let french: Bool
    var ink: Color = Theme.ink
    var muted: Color = Theme.muted
    var accent: Color = Theme.accent

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(NativeMasteryCopy.level(mastery, french: french))
                .font(.headline).foregroundColor(ink)
            if let mastery {
                Text(NativeMasteryCopy.tier(mastery.tier, french: french))
                    .font(.subheadline.weight(.semibold)).foregroundColor(accent)
                if mastery.distinctAnswered > 0 {
                    Text(french ? "\(NativeMasteryCopy.accuracy(mastery.accuracy)) % de bonnes réponses · \(mastery.distinctAnswered) questions différentes"
                         : "\(NativeMasteryCopy.accuracy(mastery.accuracy))% correct · \(mastery.distinctAnswered) different questions")
                        .font(.caption).foregroundColor(muted)
                }
                if mastery.provisional {
                    Text(french ? "Ton niveau se précise en jouant." : "Your level becomes clearer as you play.")
                        .font(.caption).foregroundColor(muted)
                }
            } else {
                Text(french ? "Joue pour découvrir ton niveau dans ce thème." : "Play to discover your level in this topic.")
                    .font(.subheadline).foregroundColor(muted)
            }
            Text(french ? "Le niveau évolue avec tes réponses et la difficulté des questions." : "Your level follows your answers and question difficulty.")
                .font(.caption).foregroundColor(muted)
        }
        .fixedSize(horizontal: false, vertical: true)
        .accessibilityElement(children: .combine)
    }
}

struct NativeMasteryResult: View {
    let progression: NativeTopicProgression
    let french: Bool
    @EnvironmentObject private var game: GameSocket
    private var improved: Bool { progression.after.level > progression.before.level }
    private var topicTitle: String {
        let entry = NativeCatalog.entry(for: progression.categoryKey)
        return NativeQuizLanguage.catalogTitle(key: progression.categoryKey, categories: game.categories,
                                               french: entry?.label ?? progression.categoryKey,
                                               english: entry?.englishLabel, language: game.lang)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(topicTitle)
                .font(.subheadline.weight(.semibold)).foregroundColor(.white.opacity(0.85))
            if improved {
                Label(french ? "Niveau \(progression.after.level) atteint !" : "Level \(progression.after.level) reached!", systemImage: "sparkles")
                    .font(.headline).foregroundColor(.white)
            }
            NativeMasteryStatus(mastery: progression.after, french: french,
                                ink: .white, muted: .white.opacity(0.85), accent: Color(hex: 0xFFD54A))
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.black.opacity(0.22), in: RoundedRectangle(cornerRadius: 16))
    }
}

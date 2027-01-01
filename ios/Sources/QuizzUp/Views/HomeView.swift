import SwiftUI

private enum BrowseTab {
    case home, themes, messages, profile

    var symbol: String {
        switch self {
        case .home: return "house"
        case .themes: return "square.grid.2x2"
        case .messages: return "bubble.left"
        case .profile: return "person"
        }
    }

    func title(fr: Bool) -> String {
        switch self {
        case .home: return fr ? "Accueil" : "Home"
        case .themes: return fr ? "Thèmes" : "Themes"
        case .messages: return "Messages"
        case .profile: return fr ? "Profil" : "Profile"
        }
    }
}

enum NativeBrowseRoute: Hashable {
    case topic(Category)
    case community(Category?)
    case myPosts
    case message(NativeFriend, preferredCategory: Category?)
}

struct HomeView: View {
    @Environment(\.colorScheme) private var colorScheme
    @EnvironmentObject var game: GameSocket
    @State private var tab: BrowseTab = .home
    @State private var path: [NativeBrowseRoute] = []
    @State private var themesRootID = UUID()
    @State private var showSettings = false
    @State private var showPlay = false
    @State private var showRoom = false
    @State private var roomMode: NativeRoomSheet.Mode = .create
    @State private var focusSearch = false
    @State private var messageCategory: Category?
    private var fr: Bool { game.lang == "fr" }
    private var visibleTopic: Category? {
        guard let route = path.last, case let .topic(category) = route else { return nil }
        return category
    }
    private var unread: Int { game.conversations.reduce(0) { $0 + $1.unread } }
    private var browseBackground: Color {
        if let category = visibleTopic {
            let value = NativeCatalog.entry(for: category.key)?.detailTint ?? "#4B2436"
            return Color(hex: UInt32(value.dropFirst(), radix: 16) ?? 0x4B2436)
        }
        return tab == .messages || game.conversationOpen ? Theme.contentBackground : Theme.pageBackground
    }

    var body: some View {
        VStack(spacing: 0) {
            if tab == .home, !game.incomingRoomInvitations.isEmpty {
                NativeRoomInvitationsView(onAccept: { roomMode = .join; showRoom = true })
                    .padding(.horizontal, 16).padding(.top, 8)
            }
            navigation
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            if !game.conversationOpen {
                dock.id(visibleTopic?.key ?? "browse")
            }
        }
        .background(browseBackground.ignoresSafeArea())
        .tint(Theme.accent)

        .sheet(isPresented: $showSettings) { NativeSettingsView() }
        .sheet(isPresented: $showPlay, onDismiss: { game.completePlaySheetDismissal() }) {
            NativePlaySheet(category: nil)
        }
        .sheet(isPresented: $showRoom) {
            NativeRoomSheet(category: nil, mode: roomMode)
                .presentationDetents([.large]).presentationDragIndicator(.visible)
        }
        .onChange(of: path) { routes in
            if !routes.contains(.myPosts), game.community.leavePersonalFeed() {
                game.requestCommunity(NativeCommunityFilter())
            }
        }
        .onAppear {
            if game.recoveringPrivateRoom { roomMode = .join; showRoom = true }
            if game.returnToThemes { tab = .themes; game.returnToThemes = false }
            #if DEBUG && STORE_CAPTURE
            switch StoreCaptureConfiguration.options?.screen {
            case "themes", "family": tab = .themes
            case "messages", "messages-empty", "friend-search", "friend-search-empty", "friend-search-large": tab = .messages
            case "profile", "profile-empty", "profile-edit", "profile-help", "profile-friends": tab = .profile
            case "personal-posts": tab = .profile; path = [.myPosts]
            case "community", "community-compose", "community-suggestion", "community-discussion", "community-empty": path = [.community(nil)]
            case "settings", "settings-live": showSettings = true
            case "party-picker": roomMode = .create; showRoom = true
            case "room", "party-lobby": roomMode = .join; showRoom = true
            case "play": showPlay = true
            case let screen? where screen.hasPrefix("thread"):
                tab = .messages
                if let friend = game.friends.first { path = [.message(friend, preferredCategory: nil)] }
            case "detail", "detail-scrolled":
                if let category = game.categories.first(where: { $0.key == "spider_man" }) {
                    path = [.topic(category)]
                }
            case "home-return":
                if let category = game.categories.first(where: { $0.key == "ligue_champions" }) {
                    path = [.topic(category)]
                    DispatchQueue.main.asyncAfter(deadline: .now() + 1) { closeRoute() }
                }
            default: break
            }
            #endif
            if game.categories.isEmpty { game.loadCategories() }
            game.requestProfile()
        }
    }

    private var navigation: some View {
        NavigationStack(path: $path) {
            VStack(spacing: 0) {
                if tab == .home || tab == .themes { header }
                Group {
                    switch tab {
                    case .home:
                        NativeHomeContent(onSeeAll: { select(.themes) }, onCommunity: { openCommunity() })
                    case .themes:
                        NativeThemesView(focusSearch: $focusSearch)
                            .id(themesRootID)
                    case .messages:
                        NativeMessagesView(
                            onInvite: { openRoom(.create) },
                            onJoin: { openRoom(.join) },
                            preferredCategory: messageCategory
                        )
                    case .profile:
                        NativeProfileView(
                            onOpenMessages: { select(.messages) },
                            onSettings: { showSettings = true },
                            onDiscoverTopics: { select(.themes) },
                            onInvite: { openRoom(.create) },
                            onJoin: { openRoom(.join) }
                        )
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .clipped()
            }
            .background(Theme.pageBackground.ignoresSafeArea())
            .toolbar(.hidden, for: .navigationBar)
            .navigationDestination(for: NativeBrowseRoute.self) { route in
                switch route {
                case let .topic(category):
                    NativeTopicDetail(
                        category: category,
                        onBack: closeRoute,
                        onSettings: { showSettings = true },
                        onChallenge: {
                            select(.messages)
                            messageCategory = category
                        },
                        onCommunity: { openCommunity(category) }
                    )
                case let .community(category):
                    NativeCommunityView(category: category, onClose: closeRoute, onSettings: { showSettings = true })
                        .toolbar(.hidden, for: .navigationBar)
                case .myPosts:
                    NativeCommunityView(category: nil, onClose: closeRoute, onSettings: { showSettings = true }, mine: true)
                        .toolbar(.hidden, for: .navigationBar)
                case let .message(friend, preferredCategory):
                    NativeMessageThread(friend: friend, preferredCategory: preferredCategory)
                        #if DEBUG && STORE_CAPTURE
                        .dynamicTypeSize(StoreCaptureConfiguration.options?.screen == "thread-large" ? .accessibility3 : .large)
                        #endif
                }
            }
        }
    }

    private var header: some View {
        HStack(spacing: 2) {
            NativeBrandLogo()
            Spacer(minLength: 12)
            if tab == .home {
                Button { openCommunity() } label: {
                    Image(systemName: "person.2")
                        .font(.system(size: 21)).frame(width: 44, height: 44)
                }
                .accessibilityLabel(fr ? "Communauté" : "Community")
                Button {
                    select(.themes)
                    focusSearch = true
                } label: {
                    Image(systemName: "magnifyingglass")
                        .font(.system(size: 22)).frame(width: 44, height: 44)
                }
                .accessibilityLabel(fr ? "Rechercher un quiz" : "Search quizzes")
            }
            Button { showSettings = true } label: {
                Image(systemName: "gearshape")
                    .font(.system(size: 22)).frame(width: 44, height: 44)
            }
            .accessibilityLabel(fr ? "Réglages" : "Settings")
        }
        .buttonStyle(.plain)
        .foregroundColor(.white)
        .padding(.horizontal, 16).padding(.top, 14).padding(.bottom, tab == .home ? 12 : 20)
        .frame(maxWidth: 560).frame(maxWidth: .infinity)
        .background(Theme.pageBackground)
    }

    private var dock: some View {
        let dark = visibleTopic != nil || colorScheme == .dark
        return HStack(spacing: 0) {
            dockItem(.home, dark: dark)
            dockItem(.themes, dark: dark)
            Button { showPlay = true } label: {
                VStack(spacing: 4) {
                    Image(systemName: "bolt")
                        .font(.system(size: 24, weight: .semibold))
                    Text(fr ? "Jouer" : "Play")
                        .font(.system(size: 11, weight: .heavy))
                }
                .foregroundColor(Color(hex: 0x231900))
                .frame(width: 50, height: 58)
                .background(Theme.gold, in: RoundedRectangle(cornerRadius: 19))
                .offset(y: -5)
                .frame(maxWidth: .infinity, minHeight: 61)
                .contentShape(Rectangle())
            }
            .disabled(game.isStarting)
            dockItem(.messages, dark: dark)
            dockItem(.profile, dark: dark)
        }
        .buttonStyle(.plain)
        .padding(.horizontal, 4).padding(.vertical, 5)
        .background(visibleTopic != nil ? Color(hex: 0x291B24) : Theme.paper, in: RoundedRectangle(cornerRadius: 26))
        .overlay {
            RoundedRectangle(cornerRadius: 26)
                .strokeBorder(dark ? .white.opacity(0.15) : Theme.ink.opacity(0.12))
                .allowsHitTesting(false)
        }
        .shadow(color: .black.opacity(0.15), radius: 11, x: 0, y: 5)
        .padding(.horizontal, 10).padding(.top, 4).padding(.bottom, 3)
        .frame(maxWidth: 680).frame(maxWidth: .infinity)
    }

    private func dockItem(_ item: BrowseTab, dark: Bool) -> some View {
        let active = tab == item
        let color = active ? (visibleTopic != nil ? Color(hex: 0xFFE296) : Theme.accent) : (visibleTopic != nil ? Color(hex: 0xD3BDC6) : Theme.muted)
        let messageCount = item == .messages ? unread : 0
        return Button { select(item) } label: {
            VStack(spacing: 5) {
                Image(systemName: item.symbol)
                    .font(.system(size: 21, weight: .medium))
                    .overlay(alignment: .topTrailing) {
                        if messageCount > 0 {
                            Text(messageCount > 99 ? "99+" : String(messageCount))
                                .font(.system(size: 9, weight: .bold))
                                .foregroundColor(.white)
                                .padding(.horizontal, 4).frame(minWidth: 16, minHeight: 16)
                                .background(Theme.brand, in: Capsule())
                                .offset(x: 10, y: -5)
                                .accessibilityHidden(true)
                        }
                    }
                Text(item.title(fr: fr))
                    .font(.system(size: 10, weight: active ? .bold : .medium))
                    .lineLimit(1).minimumScaleFactor(0.8)
            }
            .foregroundColor(color)
            .frame(maxWidth: .infinity, minHeight: 59)
            .contentShape(Rectangle())
        }
        .accessibilityAddTraits(active ? .isSelected : [])
        .accessibilityValue(messageCount > 0 ? (fr ? "\(messageCount) non lus" : "\(messageCount) unread") : "")
    }

    private func select(_ destination: BrowseTab) {
        path.removeAll()
        // Reselecting Themes also clears its local family, search and scroll state.
        if destination == .themes { themesRootID = UUID() }
        tab = destination
        messageCategory = nil
        if destination == .profile || destination == .messages { game.requestProfile() }
    }

    private func openRoom(_ mode: NativeRoomSheet.Mode) {
        roomMode = mode
        showRoom = true
    }

    private func openCommunity(_ category: Category? = nil) {
        path.append(.community(category))
    }

    private func closeRoute() {
        if !path.isEmpty { path.removeLast() }
    }
}

private struct NativeHomeContent: View {
    @EnvironmentObject var game: GameSocket
    let onSeeAll: () -> Void
    let onCommunity: () -> Void
    private let columns = [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)]
    private var fr: Bool { game.lang == "fr" }
    private var personalKeys: Set<String> { Set(game.followedThemes + game.topicProgress.map(\.key)) }
    private var ordered: [Category] {
        let keys = game.followedThemes + game.topicProgress.map(\.key) + NativeCatalog.featuredKeys
        let byKey = Dictionary(game.categories.map { ($0.key, $0) }, uniquingKeysWith: { first, _ in first })
        var seen = Set<String>()
        return (keys.compactMap { byKey[$0] } + game.categories).filter { seen.insert($0.key).inserted }
    }
    private var personal: [Category] { Array(ordered.filter { personalKeys.contains($0.key) }.prefix(4)) }
    private var primary: [Category] {
        guard personal.isEmpty else { return personal }
        let byKey = Dictionary(game.categories.map { ($0.key, $0) }, uniquingKeysWith: { first, _ in first })
        let starters = NativeCatalog.mostPlayedStarterKeys.compactMap { byKey[$0] }
        let displayed = Set(starters.map(\.key))
        return Array((starters + ordered.filter { !displayed.contains($0.key) }).prefix(4))
    }
    private var discoveries: [Category] {
        let displayed = Set(primary.map(\.key))
        return Array(ordered.filter { !personalKeys.contains($0.key) && !displayed.contains($0.key) }.prefix(2))
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                if game.onboarding.showsWelcome {
                    NativeOnboardingWelcome(onChoose: onSeeAll)
                } else if game.onboarding.needsCommunity {
                    NativeOnboardingCommunityHint(onOpen: onCommunity)
                }
                VStack(alignment: .leading, spacing: 9) {
                    HStack {
                        NativeSectionTitle(title: personal.isEmpty ? (fr ? "Les plus joués" : "Most played") : (fr ? "Mes thèmes" : "My themes"))
                        Spacer(minLength: 6)
                        Button(action: onSeeAll) {
                            HStack(spacing: 5) {
                                Text(fr ? "Tout voir" : "See all").font(.system(size: 14, weight: .medium))
                                Image(systemName: "arrow.right").font(.system(size: 13))
                            }
                            .frame(minHeight: 44)
                        }
                        .buttonStyle(.plain).foregroundColor(.white)
                    }
                    if ordered.isEmpty {
                        NativeCatalogEmptyView()
                    } else {
                        LazyVGrid(columns: columns, spacing: 12) {
                            ForEach(primary) { category in
                                NavigationLink(value: NativeBrowseRoute.topic(category)) {
                                    NativeTopicTile(
                                        category: category,
                                        level: game.topicProgress.first { $0.key == category.key }?.mastery?.level
                                    )
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                }
                if !discoveries.isEmpty {
                    VStack(alignment: .leading, spacing: 9) {
                        NativeSectionTitle(title: fr ? "À découvrir" : "Discover")
                        LazyVGrid(columns: columns, spacing: 12) {
                            ForEach(discoveries) { category in
                                NavigationLink(value: NativeBrowseRoute.topic(category)) {
                                    NativeTopicTile(category: category, landscape: true)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                }
                communityTeaser
            }
            .padding(.horizontal, 16).padding(.bottom, 24)
            .frame(maxWidth: 560).frame(maxWidth: .infinity)
        }
        .refreshable { game.loadCategories(); game.requestProfile() }
    }

    private var communityTeaser: some View {
        Button(action: onCommunity) {
            HStack(spacing: 16) {
                VStack(alignment: .leading, spacing: 6) {
                    Text(fr ? "Communauté" : "Community")
                        .font(.system(size: 16, weight: .bold)).tracking(-0.25)
                    if let post = game.community.latestPost {
                        HStack(spacing: 10) {
                            if post.isOfficial == true {
                                Image(systemName: "bolt.circle").font(.system(size: 29, weight: .semibold))
                                    .foregroundColor(.white).frame(width: 44, height: 44)
                                    .background(Theme.brand, in: Circle())
                            } else { NativePlayerPortrait(avatar: post.authorAvatar, size: 44) }
                            VStack(alignment: .leading, spacing: 3) {
                                Text(post.authorName).font(.system(size: 14, weight: .bold))
                                if let category = game.categories.first(where: { $0.key == post.category }) {
                                    Text(NativeCatalog.title(for: category, lang: game.lang))
                                        .font(.system(size: 11)).foregroundColor(Theme.muted)
                                }
                                if !post.text.isEmpty {
                                    Text(post.text).font(.system(size: 13)).lineLimit(2)
                                }
                            }
                        }
                        .padding(.top, 4)
                    } else {
                        Text(fr ? "Rejoindre les discussions" : "Join the discussions")
                            .font(.system(size: 13)).foregroundColor(Theme.muted)
                    }
                }
                Spacer(minLength: 0)
                Image(systemName: "arrow.right").font(.system(size: 17)).foregroundColor(Theme.accent)
            }
            .multilineTextAlignment(.leading).foregroundColor(Theme.ink).padding(16)
            .frame(maxWidth: .infinity, minHeight: 80, alignment: .leading)
            .background(Theme.paper, in: RoundedRectangle(cornerRadius: 19))
        }
        .buttonStyle(.plain)
    }
}

import { mergeResultOpponents } from './match-result';
import { useLeaveGame } from './LeaveGame';
import React, { useState, useEffect, useRef, useCallback, useMemo, Suspense, lazy } from 'react';
import './design-tokens.css';
import './App.css';
import './design-system.css';
import './design-v4.css';
import './mobile-comfort.css';
import './shop-art.css';
import './audit-polish.css';
import './duel-premium.css';
import SFX from './sounds';
import DuelMusic from './duel-music';
import { useSocial, GameChat } from './social';
import { ensureSignedIn, linkGoogleAccount, preloadFirebase } from './firebase';
import { useStats } from './stats';
import { useFeed } from './feed';
import { useMatchHistory } from './MatchHistory';
import './community.css';
import './home-refinement.css';
import './browse-theme.css';
import './progression.css';
import './web-harmony.css';
import './accessibility.css';
import './mobile-scroll.css';
import { SkipLink } from './SkipLink';
import { HomeLoading } from './HomeLoading';
import { useBrowseMotion } from './useBrowseMotion';
import { usePlayers, PlayerSheet, topicLabel } from './players';
import { FriendPartyPicker, FriendPartyLobby, PartyInvitationList, mergeRoomInvitation } from './FriendParty';
import { useTheme, TopControls, BrowseHeader, NavBar, ErrorScreen, Toast } from './ui';
import { HomeContent, CategoriesContent, CategoryPreviewContent, ProfileContent, LeaderboardContent, WaitingContent, RoundIntroContent, QuestionContent, FinishedContent, ShopContent } from './screens';
import { CATEGORIES as CATS_V4 } from './ui';
import { initAds, adsEnabled, countFinishedGame, interstitialThen, requestRewardOffer } from './ads';
import { useI18n } from './i18n';
import { useGameSocket } from './useGameSocket';
import { OnboardingOverlay, useOnboarding } from './OnboardingOverlay';
import { createOnboardingProfileController } from './OnboardingProfile';
import { useDailyStreak } from './DailyStreak';
import { ChallengeReceiver } from './ChallengeLink';
import { useNotifications, NotificationContainer } from './NotificationSystem';
import { useSeasonPass, SeasonPassPanel } from './SeasonPass';
import { FriendsScreen } from './social';
import { LeagueContent, useLeague } from './LeagueSystem';
import TournamentPage from './TournamentPage';
import { AVATAR_IDS } from './PlayerAvatar';
import { isProfilePhoto, uploadProfilePhoto } from './profile-photo';
import { anchorQuestion, roundTiming } from './round-timing';

const LazyFeedScreen = lazy(() => import('./FeedScreen').then(m => ({ default: m.FeedScreen })));
const LazyMessenger = lazy(() => import('./Messenger').then(m => ({ default: m.Messenger })));
const LazyMatchHistory = lazy(() => import('./MatchHistory').then(m => ({ default: m.MatchHistory })));

const LIVE_SESSION_KEY = 'quizzup-live-session';
const HISTORY_KEY = 'quizzup';
const BROWSABLE_STAGES = new Set(['home', 'feed', 'categories', 'profile', 'leaderboard', 'enter_code', 'party_select', 'shop', 'friends', 'league', 'seasonpass', 'tournament', 'category_preview', 'messages', 'history']);
const SESSION_STAGES = new Set(['waiting', 'room_wait', 'playing', 'finished', 'error']);

function browserLocation(stage, family) {
  if (SESSION_STAGES.has(stage)) return { stage: 'session', family: null };
  if (BROWSABLE_STAGES.has(stage)) return { stage, family: stage === 'categories' ? family : null };
  return null; // The brief boot splash is not a page in browser history.
}

function sameBrowserLocation(a, b) {
  return a?.stage === b?.stage && a?.family === b?.family;
}

function readLiveSession() {
  try {
    const value = sessionStorage.getItem(LIVE_SESSION_KEY);
    return value === 'game' || value === 'room' ? value : null;
  } catch {
    return null;
  }
}

function writeLiveSession(value) {
  try {
    if (value) sessionStorage.setItem(LIVE_SESSION_KEY, value);
    else sessionStorage.removeItem(LIVE_SESSION_KEY);
  } catch {}
}

function AppContent() {
  const { t, lang } = useI18n();
  const [theme, toggleTheme] = useTheme();
  const [muted, setMuted] = useState(SFX.muted);
  const toggleMute = useCallback(() => setMuted(SFX.toggle()), []);
  useEffect(() => { initAds(); }, []);

  // Detect challenge URLs
  useEffect(() => {
    const p = window.location.pathname;
    const m = p.match(/^\/challenge\/(.+)$/);
    if (m) { setChallengeCode(m[1]); }
  }, []);
  // Rewarded ad on the result screen: showAdFn from Google, or null when no
  // ad is ready. adClaimed flips once the server credited the bonus.
  const [adOffer, setAdOffer] = useState(null);
  const [adClaimed, setAdClaimed] = useState(false);
  const adGameRef = useRef(null);
  const adHooks = useMemo(() => ({
    beforeAd: () => DuelMusic.setPaused(true),
    afterAd: () => DuelMusic.setPaused(false),
  }), []);
  const [stage, setStage] = useState('join');
  useEffect(() => { DuelMusic.setMuted(muted); }, [muted]);
  useEffect(() => {
    DuelMusic.setActive(stage === 'playing');
    return () => DuelMusic.setActive(false);
  }, [stage]);
  useEffect(() => { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); }, [stage]);
  const [fatalReason, setFatalReason] = useState('connection');
  const [fatalCode, setFatalCode] = useState('');
  const [categoryFamily, setCategoryFamily] = useState(null);
  useBrowseMotion(stage, categoryFamily);
  const previewOriginRef = useRef('home');
  const lastBrowserLocationRef = useRef(null);
  const restoringBrowserHistoryRef = useRef(false);
  const browserBackHandlerRef = useRef(null);
  const [name, setName] = useState(() => {
    // No sign-up screen: first-time visitors get a generated pseudo they can
    // change later in Profile, and go straight to Home.
    let saved = '';
    try { saved = localStorage.getItem('quizzup-name') || ''; } catch { /* ignore */ }
    return saved.trim() ? saved : `Joueur${Math.floor(1000 + Math.random() * 9000)}`;
  });
  const [avatar, setAvatar] = useState(() => {
    let saved = '';
    try { saved = localStorage.getItem('quizzup-avatar') || ''; } catch { /* ignore */ }
    return saved || 'robot';
  });
  useEffect(() => {
    try {
      if (name.trim()) localStorage.setItem('quizzup-name', name.trim());
      else localStorage.removeItem('quizzup-name');
      localStorage.setItem('quizzup-avatar', avatar);
    } catch {}
  }, [name, avatar]);
  const [myId, setMyId] = useState(null);
  const [opponents, setOpponents] = useState([]); // [{id,name,avatar,clientId,score,answered,correct}]
  // Per-match answer tally for the v4 results screen (correct ratio + mean
  // answer time). The backend doesn't send these, so we count them locally.
  const matchTallyRef = useRef({ correct: 0, answered: 0, rounds: 0, totalMs: 0 });
  const questionShownAtRef = useRef(0);
  const [room, setRoom] = useState(null); // { code, players, isHost, canStart }
  const [roomInvitations, setRoomInvitations] = useState([]);
  const [partyCategory, setPartyCategory] = useState(null);
  const [partyError, setPartyError] = useState(null);
  const [partyEditingRoom, setPartyEditingRoom] = useState(false);
  const [intro, setIntro] = useState(null);
  const [question, setQuestion] = useState(null);
  const activeRoundRef = useRef(0);
  const [score, setScore] = useState(0);
  const [totalRounds, setTotalRounds] = useState(6);
  const [selected, setSelected] = useState(null);
  const [timeLeft, setTimeLeft] = useState(10);
  const [reveal, setReveal] = useState(null);
  const [reported, setReported] = useState(false);
  const [result, setResult] = useState(null);
  const [rematchWaiting, setRematchWaiting] = useState(false);
  const [rematchStarting, setRematchStarting] = useState(false);
  const [, setJoinError] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [linking, setLinking] = useState(false);
  const [pending, setPending] = useState(false);
  const [toast, setToast] = useState(null);
  const [leaderboard, setLeaderboard] = useState({ entries: [], total: 0, yourRank: null });
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardCategory, setLeaderboardCategory] = useState(null);
  const [leaderboardReturn, setLeaderboardReturn] = useState('profile');
  const leaderboardCategoryRef = useRef(null);
  const tickRef = useRef(null);
  // Keeps preloading <img> objects alive until their download finishes.
  const preloadedImagesRef = useRef(new Map());
  const pendingTimerRef = useRef(null);
  const toastTimerRef = useRef(null);
  const bootNameRef = useRef(name);
  const bootSessionRef = useRef(readLiveSession());
  const matchActionRef = useRef(null);
  const cancelQueueRef = useRef(false);
  const afterQueueExitRef = useRef(null);
  const [skipRoomRecovery, setSkipRoomRecovery] = useState(false);
  const { isFirstTime, markDone } = useOnboarding();
  const [showOnboarding, setShowOnboarding] = useState(false);
  const dailyStreak = useDailyStreak();
  const [challengeCode, setChallengeCode] = useState(null);

  const messageHandlerRef = useRef(null);

  const clearPending = useCallback(() => {
    if (pendingTimerRef.current) {
      clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
    }
    setPending(false);
  }, []);

  const showToast = useCallback((message, tone = 'info', duration = 3200) => {
    if (!message) return;
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, tone });
    toastTimerRef.current = setTimeout(() => {
      toastTimerRef.current = null;
      setToast(null);
    }, duration);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = null;
    setToast(null);
  }, []);

  const {
    wsRef,
    connect,
    send: sendSocket,
    closeSocket,
    scheduleRecovery,
    reconnecting,
  } = useGameSocket({
    name,
    avatar,
    lang,
    firebaseUser,
    shouldRecover: !!firebaseUser && stage !== 'error',
    // A page load with a persisted name is only an *opportunistic* recovery
    // probe. Most returning users have no active match, so only an already
    // visible playing screen requires a missing match to be fatal.
    expectGameRecovery: stage === 'playing',
    expectRoomRecovery: stage === 'room_wait' || (stage === 'party_select' && partyEditingRoom && !!room),
    recoverGameOnIdentify: (
      stage === 'playing'
      || (stage === 'join' && bootSessionRef.current === 'game')
    ),
    recoverRoomOnIdentify: (
      !skipRoomRecovery
      && (
        stage === 'room_wait'
        || (stage === 'party_select' && partyEditingRoom && !!room)
        || (stage === 'join' && bootSessionRef.current === 'room')
      )
    ),
    onMessageRef: messageHandlerRef,
    onFatalError: (err) => {
      cancelQueueRef.current = false;
      afterQueueExitRef.current = null;
      setFatalReason('connection');
      setFatalCode(err?.code || '');
      setStage('error');
    },
    onPendingClear: clearPending,
  });

  const [onboardingSave, setOnboardingSave] = useState({ pending: false, error: null });
  const onboardingSendRef = useRef(connect);
  onboardingSendRef.current = connect;
  const onboardingProfileRef = useRef(null);
  if (!onboardingProfileRef.current) {
    onboardingProfileRef.current = createOnboardingProfileController({
      send: message => onboardingSendRef.current(message),
      onState: setOnboardingSave,
      onSaved: profile => {
        setName(profile.name);
        if (profile.avatar) setAvatar(profile.avatar);
        markDone();
        setShowOnboarding(false);
      },
    });
  }
  useEffect(() => () => onboardingProfileRef.current.dispose(), []);

  const leaveGame = useLeaveGame({ send: sendSocket, onLeft: data => {
    bootSessionRef.current = null; writeLiveSession(null); matchActionRef.current = null;
    if (tickRef.current) clearInterval(tickRef.current);
    activeRoundRef.current = 0;
    setResult(null); setQuestion(null); setIntro(null); setReveal(null); setSelected(null);
    setRoom(null); setOpponents([]); setScore(0); clearPending();
    social.clearGameChat(); statsHook.handleStatsMessage(data);
    setCategoryFamily(null); setStage('categories');
  } });

  const clientId = firebaseUser?.uid || null;
  const social = useSocial(wsRef, clientId, lang);
  const history = useMatchHistory(wsRef);
  const [messagePeer, setMessagePeer] = useState(null);
  const [messageChallengePeer, setMessageChallengePeer] = useState(null);
  const clearMessageChallenge = useCallback(() => setMessageChallengePeer(null), []);
  const openMessages = (peerId = null) => {
    players.close();
    setMessagePeer(peerId);
    clearMessageChallenge();
    if (stage === 'messages' && peerId && peerId !== social.activeConversationId) social.openConversation(peerId);
    setStage('messages');
  };
  const openPlayerChallenge = (peerId) => {
    openMessages(peerId);
    setMessageChallengePeer(peerId);
  };
  const league = useLeague();
  const { notifications, notify, removeNotification } = useNotifications();
  const seasonPass = useSeasonPass();

  const statsHook = useStats();

  const feed = useFeed(wsRef, clientId);
  const [communityInThread, setCommunityInThread] = useState(false);
  const players = usePlayers(wsRef);

  const [sharedPostId, setSharedPostId] = useState(() =>
    /^#post-[a-zA-Z0-9_-]+$/.test(window.location.hash) ? window.location.hash.slice(6) : null
  );
  const shareOpened = useRef(false);
  useEffect(() => {
    const update = () => {
      const hash = window.location.hash;
      if (/^#post-[a-zA-Z0-9_-]+$/.test(hash)) {
        feed.setFilter({scope:'all',category:null});
        setSharedPostId(hash.slice(6));
        setStage('feed');
      }
    };
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, [feed.setFilter]);
  useEffect(() => {
    if (social.connected && sharedPostId && !shareOpened.current && stage === 'home') {
      shareOpened.current = true;
      setStage('feed');
    }
  }, [social.connected, sharedPostId, stage]);
  useEffect(() => {
    if(stage!=='feed' && feed.filter.scope==='mine'){feed.setFilter({scope:'all',category:null});return;}
    if (!social.connected) return;
    if (stage === 'feed' || stage === 'home') {
      feed.refresh();
      if (sharedPostId) feed.openPost(sharedPostId);
    }
    if (stage === 'history') history.refresh();
  }, [stage, social.connected, sharedPostId, feed.refresh, feed.openPost, feed.filter.scope, feed.setFilter, history.refresh]);

  useEffect(() => () => {
    if (tickRef.current) clearInterval(tickRef.current);
    if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
  }, []);

  // The authoritative backend requires a cryptographically verified identity.
  // Guest mode uses a backend-signed token; Google linking remains optional.
  useEffect(() => {
    let cancelled = false;
    ensureSignedIn()
      .then((user) => { if (!cancelled) setFirebaseUser(user); })
      .catch((err) => {
        console.error('Identity bootstrap failed', err);
        if (!cancelled) {
          setFatalReason('auth');
          setFatalCode(err?.code || err?.message || '');
          setStage('error');
        }
      });
    return () => { cancelled = true; };
  }, []);

  // Fetch the Google-link code only when the profile (where the button is)
  // opens, so the popup still opens instantly on click.
  const googleLinked = !!(firebaseUser && !firebaseUser.isAnonymous);
  useEffect(() => {
    if (stage === 'profile' && !googleLinked) preloadFirebase();
  }, [stage, googleLinked]);

  const linkGoogle = useCallback(async () => {
    setLinking(true);
    try {
      const result = await linkGoogleAccount();
      setFirebaseUser(result.user);
      showToast(t('googleLinked'), 'success');
    } catch (err) {
      console.error('Google link failed', err);
      showToast(t('googleLinkUnavailable'), 'error', 4500);
    } finally {
      setLinking(false);
    }
  }, [showToast, t]);

  const roundComplete = Array.isArray(reveal?.others);
  useEffect(() => {
    if (stage !== 'playing' || !question || roundComplete) return undefined;
    if (tickRef.current) clearInterval(tickRef.current);
    const update = () => setTimeLeft(roundTiming(question).timeLeft);
    update();
    tickRef.current = setInterval(update, 50);
    return () => clearInterval(tickRef.current);
  }, [question, stage, roundComplete]);

  messageHandlerRef.current = (data) => {
    if (leaveGame.consume(data)) return;
    switch (data.type) {
      case 'session':
        setMyId(data.playerId);
        break;
      case 'identified':
        sendSocket({ type: 'room_invites_list' });
        if (data.profile?.name) setName(data.profile.name);
        if (data.profile?.avatar) setAvatar(data.profile.avatar);
        social.handleMessage(data);
        if (stage === 'history') history.refresh();
        if (stage === 'feed') {feed.refresh();if(sharedPostId)feed.openPost(sharedPostId);}
        if (stage === 'leaderboard' && !data.queuedActionFlushed) {
          setLeaderboardLoading(true);
          if (!sendSocket({ type: 'leaderboard_list', category: leaderboardCategoryRef.current || undefined, ranking: leaderboardCategoryRef.current ? 'mastery' : undefined })) setLeaderboardLoading(false);
        }
        if (cancelQueueRef.current && stage === 'waiting') {
          if (!data.queuedActionFlushed) sendSocket({ type: 'cancel_queue' });
          break;
        }

        if (skipRoomRecovery) {
          setSkipRoomRecovery(false);
          // Defensive fallback: the server should not reconnect a room when
          // recoverRoom=false, but if it ever does, leave it immediately.
          if (data.roomReconnected) sendSocket({ type: 'leave_room' });
          setRoom(null);
          setStage('home');
          break;
        }

        // A returning browser probes for an unfinished game/lobby because the
        // display identity is persisted locally. No recovery is the normal
        // case: continue to Home instead of treating it as an error.
        if (
          stage === 'join'
          && bootNameRef.current.trim()
          && !data.reconnected
          && !data.roomReconnected
        ) {
          bootSessionRef.current = null;
          writeLiveSession(null);
          if (isFirstTime) {
            setShowOnboarding(true);
          }
          setStage('home');
          break;
        }

        // If the transport hook already flushed an action that was queued
        // before authentication, do not replay it a second time. If the
        // action had previously reached the server (e.g. we were waiting for
        // an opponent), replay it after reconnect so the server can requeue us.
        if (
          matchActionRef.current
          && !data.queuedActionFlushed
          && (stage === 'waiting' || stage === 'home' || pending)
        ) {
          connect(matchActionRef.current);
        }
        break;
      case 'game_reconnected':
        cancelQueueRef.current = false;
        afterQueueExitRef.current = null;
        bootSessionRef.current = 'game';
        writeLiveSession('game');
        matchActionRef.current = null;
        clearPending();
        setScore(data.score || 0);
        setTotalRounds(data.totalRounds || 6);
        if (data.you) {
          if (data.you.name) setName(data.you.name);
          if (data.you.avatar) setAvatar(data.you.avatar);
        }
        setOpponents((data.opponents || []).map((o) => ({
          ...o,
          score: o.score || 0,
          answered: !!o.answered,
          correct: !!o.correct,
        })));
        setRoom(null);
        setStage('playing');
        break;
      case 'waiting':
        clearPending();
        setStage('waiting');
        break;
      case 'queue_cancelled': {
        if (!cancelQueueRef.current) break;
        const nextAction = afterQueueExitRef.current;
        cancelQueueRef.current = false;
        afterQueueExitRef.current = null;
        matchActionRef.current = null;
        clearPending();
        setStage('home');
        if (nextAction) {
          setSoloMode(true);
          matchActionRef.current = nextAction;
          beginPending();
          if (!connect(nextAction)) {
            matchActionRef.current = null;
            clearPending();
            showToast(t('matchStartUnavailable'), 'error');
          }
        }
        break;
      }
      case 'queue_cancel_failed':
        cancelQueueRef.current = false;
        afterQueueExitRef.current = null;
        clearPending();
        break;
      case 'room_created':
      case 'room_update':
        if (stage === 'playing') break;
        setSkipRoomRecovery(false);
        bootSessionRef.current = 'room';
        writeLiveSession('room');
        clearPending();
        setRoom({ code: data.code, players: data.players, isHost: data.isHost, canStart: data.canStart, categoryKey: data.categoryKey ?? null, invitations: data.invitations || [] });
        setPartyError(null);
        setJoinError(false);
        if (!(stage === 'party_select' && partyEditingRoom && data.type === 'room_update')) setStage('room_wait');
        break;
      case 'room_invite':
        setRoomInvitations(items => mergeRoomInvitation(items, data.invitation));
        clearPending();
        break;
      case 'room_invites':
        setRoomInvitations(data.invitations || []);
        break;
      case 'room_invite_error': {
        clearPending();
        const key = ({ INVALID_SELECTION: 'partyErrorSelection', NOT_FRIENDS: 'partyErrorFriends', ROOM_FULL: 'partyErrorFull', ROOM_UNAVAILABLE: 'partyErrorUnavailable', ALREADY_PLAYING: 'partyErrorBusy', INVITE_UNAVAILABLE: 'partyErrorUnavailable', HOST_ONLY: 'partyErrorHost', RATE_LIMITED: 'partyErrorRate' })[data.code] || 'partyErrorUnavailable';
        setPartyError(t(key));
        showToast(t(key), 'error');
        sendSocket({ type: 'room_invites_list' });
        break;
      }
      case 'room_not_found':
      case 'room_unavailable':
      case 'room_full':
        clearPending();
        setJoinError(true);
        break;
      case 'already_playing':
        matchActionRef.current = null;
        clearPending();
        showToast(t('alreadyPlaying'), 'info');
        break;
      case 'rematch_waiting':
        clearPending();
        setRematchWaiting(true);
        setRematchStarting(false);
        break;
      case 'rematch_starting':
        clearPending();
        setRematchWaiting(false);
        setRematchStarting(true);
        break;
      case 'rematch_unavailable':
      case 'rematch_cancelled':
        clearPending();
        setRematchWaiting(false);
        setRematchStarting(false);
        break;
      case 'match_aborted':
        cancelQueueRef.current = false;
        afterQueueExitRef.current = null;
        matchActionRef.current = null;
        bootSessionRef.current = null;
        writeLiveSession(null);
        clearPending();
        setRoom(null);
        setStage('home');
        break;
      case 'rate_limited':
        clearPending();
        feed.handleMessage(data);
        if (stage === 'leaderboard') setLeaderboardLoading(false);
        showToast(t('slowDown'), 'error');
        break;
      case 'room_left':
        bootSessionRef.current = null;
        writeLiveSession(null);
        setSkipRoomRecovery(false);
        setRoom(null);
        setStage('home');
        break;
      case 'room_closed':
        bootSessionRef.current = null;
        writeLiveSession(null);
        setSkipRoomRecovery(false);
        setRoom(null);
        setStage('home');
        break;
      case 'game_start':
        setRematchWaiting(false);
        setRematchStarting(false);
        cancelQueueRef.current = false;
        afterQueueExitRef.current = null;
        bootSessionRef.current = 'game';
        writeLiveSession('game');
        matchActionRef.current = null;
        SFX.gameStart();
        clearPending();
        setOpponents(data.opponents.map((o) => ({ ...o, score: 0, answered: false, correct: false })));
        setTotalRounds(data.totalRounds);
        setScore(0);
        setRoom(null);
        setQuestion(null);
        setIntro(null);
        setReveal(null);
        setSelected(null);
        setStage('playing');
        break;
      case 'round_intro':
        activeRoundRef.current = 0;
        if (Array.isArray(data.preloadImages)) {
          const cache = preloadedImagesRef.current;
          data.preloadImages.forEach((src) => {
            if (typeof src !== 'string' || cache.has(src)) return;
            const img = new window.Image();
            img.decoding = 'async';
            img.src = src;
            cache.set(src, img);
            if (cache.size > 40) cache.delete(cache.keys().next().value);
          });
        }
        if (data.isBonus) SFX.bonusIntro(); else SFX.roundIntro();
        setIntro(data);
        setQuestion(null);
        setReveal(null);
        setReported(false);
        setStage('playing');
        break;
      case 'question':
        activeRoundRef.current = data.round || 1;
        setIntro(null);
        questionShownAtRef.current = Date.now() + (data.answerOpensInMs || 0);
        if ((data.round || 1) === 1 && !data.reconnect) {
          matchTallyRef.current = { correct: 0, answered: 0, rounds: 0, totalMs: 0 };
        }
        setQuestion(anchorQuestion(data));
        setSelected(data.reconnect && data.answered ? data.yourAnswer : null);
        setReveal(null);
        if (!data.reconnect) {
          setOpponents((prev) => prev.map((o) => ({ ...o, answered: false, correct: false })));
        }
        break;
      case 'report_ack':
        setReported(true);
        break;
      case 'answer_ack':
        if (!activeRoundRef.current || data.round !== activeRoundRef.current) break;
        setReveal(data);
        setScore(data.yourScore);
        setSelected(data.yourAnswer);
        break;
      case 'opponent_answered':
        if (!activeRoundRef.current) break;
        setOpponents((prev) => prev.map((opponent) => opponent.id === data.id
          ? { ...opponent, answered: true } : opponent));
        break;
      case 'round_result':
        activeRoundRef.current = 0;
        // Outcome sounds belong to QuestionContent/GameFeel: acknowledgment
        // and final result are two messages for one answer, not two outcomes.
        if (!data.reconnect && data.timedOut && data.yourAnswer == null) SFX.timeUp();
        if (!data.reconnect) {
          const tally = matchTallyRef.current;
          tally.rounds += 1;
          if (data.yourCorrect) tally.correct += 1;
          const answered = data.yourAnswer !== null && data.yourAnswer !== undefined;
          if (answered && questionShownAtRef.current) {
            tally.answered += 1;
            tally.totalMs += Math.max(0, Date.now() - questionShownAtRef.current);
          }
        }
        setReveal(data);
        setScore(data.yourScore);
        setOpponents((prev) => data.others.map((upd) => ({ ...prev.find((o) => o.id === upd.id), ...upd })));
        if (tickRef.current) clearInterval(tickRef.current);
        break;
      case 'game_end':
        setRematchWaiting(false);
        setRematchStarting(false);
        bootSessionRef.current = null;
        writeLiveSession(null);
        if (data.won) SFX.victory(); else if (data.tie) SFX.tie(); else SFX.defeat();
        if (!data.reconnect) countFinishedGame(data.gameId);
        setAdOffer(null);
        setAdClaimed(false);
        dailyStreak.claim();
        setResult({ ...data, matchTally: { ...matchTallyRef.current } });
        setScore(data.finalScore);
        setStage('finished');
        setOpponents(prev => mergeResultOpponents(prev, data.others));
        statsHook.handleStatsMessage(data);
        dismissToast(); // Result rewards are rendered inline below the headline.
        break;
      case 'notification':
        if (data.notification?.type === 'friend_overtook') {
          showToast(t('friendOvertook', { name: data.notification.fromName, topic: topicLabel(data.notification.category) }), 'info', 5000);
        }
        break;
      case 'notifications': {
        const list = Array.isArray(data.notifications) ? data.notifications.filter((n) => n?.type === 'friend_overtook') : [];
        if (list.length === 1) {
          showToast(t('friendOvertook', { name: list[0].fromName, topic: topicLabel(list[0].category) }), 'info', 5000);
        } else if (list.length > 1) {
          showToast(t('friendsOvertookMany', { n: list.length }), 'info', 5000);
        }
        break;
      }
      case 'stats':
        statsHook.handleStatsMessage(data);
        if (AVATAR_IDS.includes(data.stats?.equippedItems?.avatars)) {
          setAvatar(current => isProfilePhoto(current) ? current : data.stats.equippedItems.avatars);
        }
        break;
      case 'shop_result':
        clearPending();
        if (data.ok && data.action === 'equip' && AVATAR_IDS.includes(data.itemId) && !isProfilePhoto(avatar)) {
          // Persist the confirmed choice as the public identity too, so future
          // opponents see the same character as this player's shop/profile.
          setAvatar(data.itemId);
          sendSocket({ type: 'profile_update', name, avatar: data.itemId });
        }
        if (data.ok) showToast(t(data.action === 'buy' ? 'shopBought' : 'shopEquipped'), 'success');
        else showToast(t(data.error === 'coins' ? 'shopNotEnough' : 'shopError'), 'error');
        break;
      case 'ad_reward_result':
        if (data.ok) {
          setAdClaimed(true);
          showToast(t('adRewardOk', { n: data.coins }), 'success');
        } else {
          showToast(t(data.error === 'limit' ? 'adRewardLimit' : 'adRewardError'), 'error');
        }
        break;
      case 'profile_updated':
        onboardingProfileRef.current.consume(data);
        clearPending();
        if (data.profile) {
          if (data.profile.name) setName(data.profile.name);
          if (data.profile.avatar) setAvatar(data.profile.avatar);
        }
        showToast(t('profileUpdated'), 'success');
        break;
      case 'profile_update_failed': {
        onboardingProfileRef.current.consume(data);
        clearPending();
        const key = { CONTENT_NOT_ALLOWED: 'contentNotAllowed', AVATAR_NOT_OWNED: 'avatarNotOwned' }[data.code];
        showToast(t(key || 'profileUpdateUnavailable'), 'error');
        break;
      }
      case 'follow_updated':
        players.handleMessage(data);
        feed.handleMessage(data);
        if (data.mine) statsHook.handleStatsMessage({ stats: data.mine });
        if (data.reason === 'limit') showToast(t('followLimit'), 'error');
        break;
      case 'new_follower':
        statsHook.handleStatsMessage({ stats: { followers: data.followers } });
        if (data.from?.name) showToast(t('newFollower', { name: data.from.name }), 'success');
        break;
      case 'leaderboard_list':
        // Drop a late reply for a ranking the user already switched away from.
        if ((data.category || null) !== leaderboardCategoryRef.current) break;
        setLeaderboard({
          entries: Array.isArray(data.entries) ? data.entries : [],
          total: Number(data.total) || 0,
          yourRank: Number(data.yourRank) || null,
        });
        setLeaderboardLoading(false);
        break;
      case 'error':
        cancelQueueRef.current = false;
        afterQueueExitRef.current = null;
        matchActionRef.current = null;
        clearPending();
        setFatalReason('connection');
        setFatalCode(data.code || 'SERVER_ERROR');
        setStage('error');
        break;
      default:
        history.handleMessage(data);
        social.handleMessage(data);
        feed.handleMessage(data);
        players.handleMessage(data);
        break;
    }
  };

  useEffect(() => {
    const canIdentify = clientId && firebaseUser && typeof firebaseUser.getIdToken === 'function';
    // A name that existed when the page loaded can be used to recover a game
    // after refresh. First-time visitors do not connect while still typing
    // their name; they identify after entering Home instead.
    const recoveringFromRefresh = stage === 'join' && !!bootNameRef.current.trim();
    if (canIdentify && (stage === 'home' || recoveringFromRefresh)) {
      connect({ type: 'identify' });
    }
  }, [stage, clientId, firebaseUser]);



  const [soloMode, setSoloMode] = useState(false);
  const [matchCategory, setMatchCategory] = useState(null);
  // `pending` blocks a second matchmaking request (double-tap, rapid-fire
  // click) from going out before the server answers the first one — nothing
  // previously stopped duplicate join/solo/create_room/join_room/start_room
  // sends from the same click burst. Cleared by every terminal server
  // response (see attachHandlers) and defensively after a short timeout in
  // case a response is somehow missed.
  const beginPending = useCallback(() => {
    if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
    setPending(true);
    pendingTimerRef.current = setTimeout(() => {
      pendingTimerRef.current = null;
      setPending(false);
    }, 15000);
  }, []);

  function startWithCategory(catKey, mode) {
    if (pending) return;
    setMatchCategory(catKey);
    const solo = mode === 'solo' || (mode !== 'duel' && soloMode);
    setSoloMode(solo);
    const action = { type: solo ? 'solo' : 'join', category: catKey };
    matchActionRef.current = action;
    beginPending();
    connect(action);
  }

  // v4: show the Category Preview screen first (Spider-Man hero + stats + "Jouer maintenant")
  function previewCategory(catKey) {
    if (pending) return;
    previewOriginRef.current = stage;
    setMatchCategory(catKey);
    setStage('category_preview');
  }

  function quickMatch(mode) {
    if (pending) return;
    setMatchCategory(null);
    const solo = mode === 'solo' || (mode !== 'duel' && soloMode);
    setSoloMode(solo);
    const action = { type: solo ? 'solo' : 'join', category: null };
    matchActionRef.current = action;
    beginPending();
    connect(action);
  }

  function cancelMatchmaking(nextAction = null) {
    if (pending) return;
    cancelQueueRef.current = true;
    afterQueueExitRef.current = nextAction;
    matchActionRef.current = null;
    beginPending();
    // Queue the cancellation through authentication/reconnection too. Never
    // start solo until the server confirms the multiplayer queue was left.
    if (!connect({ type: 'cancel_queue' })) {
      cancelQueueRef.current = false;
      afterQueueExitRef.current = null;
      clearPending();
      closeSocket();
      setStage('home');
      showToast(t('matchStartUnavailable'), 'error');
    }
  }

  function switchToSolo() {
    cancelMatchmaking({ type: 'solo', category: matchCategory });
  }

  // Called as an onClick handler too, so a non-string argument means "global".
  function openLeaderboard(category = null, returnTo = 'profile') {
    const cat = typeof category === 'string' ? category : null;
    leaderboardCategoryRef.current = cat;
    setLeaderboardCategory(cat);
    setLeaderboardReturn(typeof returnTo === 'string' ? returnTo : 'profile');
    setLeaderboard({ entries: [], total: 0, yourRank: null });
    setLeaderboardLoading(true);
    setStage('leaderboard');
    if (!connect({ type: 'leaderboard_list', category: cat || undefined, ranking: cat ? 'mastery' : undefined })) {
      setLeaderboardLoading(false);
      showToast(t('rankingUnavailable'), 'error');
    }
  }

  // Opens a theme's community page (its filtered feed + level + ranking).
  function openCommunity(postId) {
    feed.setFilter({ scope: 'all', category: null });
    setCommunityInThread(false);
    setStage('feed');
    if (typeof postId === 'string') feed.openPost(postId);
  }

  function openTopic(key) {
    if (!key) return;
    feed.setFilter({ scope: 'all', category: key });
    setStage('feed');
  }

  async function saveProfile(nextName, nextAvatar, photoDraft = null) {
    if (pending) return;
    const cleanName = String(nextName || '').replace(/\s+/g, ' ').trim().slice(0, 20);
    if (!cleanName) return;
    beginPending();
    try {
      const confirmedAvatar = photoDraft ? await uploadProfilePhoto(photoDraft) : nextAvatar;
      if (!connect({ type: 'profile_update', name: cleanName, avatar: confirmedAvatar })) {
        throw new Error(t('profileUpdateUnavailable'));
      }
      if (AVATAR_IDS.includes(confirmedAvatar) && confirmedAvatar !== statsHook.stats.equippedItems?.avatars) {
        sendSocket({ type: 'shop_equip', itemId: confirmedAvatar });
      }
      return confirmedAvatar;
    } catch (error) {
      clearPending();
      showToast(t('profileUpdateUnavailable'), 'error');
      throw error;
    }
  }

  function createRoom(category = null) {
    if (pending) return;
    setPartyCategory(typeof category === 'string' ? category : null);
    setPartyEditingRoom(false);
    setPartyError(null);
    setStage('party_select');
  }

  function openFriendCode() {
    setJoinError(false);
    setPartyError(null);
    connect({ type: 'room_invites_list' });
    setStage('enter_code');
  }

  function invitePartyFriends(friendIds) {
    if (pending || !friendIds.length) return;
    beginPending();
    setPartyError(null);
    if (partyEditingRoom) setStage('room_wait');
    connect(partyEditingRoom && room ? { type: 'invite_room', code: room.code, friendIds } : { type: 'create_room', category: partyCategory, friendIds, presentationVersion: 1 });
  }

  function acceptPartyInvitation(invitationId) {
    if (pending || !BROWSABLE_STAGES.has(stage) || room) return;
    beginPending();
    connect({ type: 'accept_room_invite', invitationId, name, avatar, presentationVersion: 1 });
  }

  function declinePartyInvitation(invitationId) {
    if (pending) return;
    beginPending();
    connect({ type: 'decline_room_invite', invitationId });
  }

  function editPartyFriends(invitation) {
    if (!room?.isHost || pending) return;
    if (invitation?.status === 'pending') connect({ type: 'cancel_room_invite', code: room.code, invitationId: invitation.id });
    setPartyCategory(room.categoryKey);
    setPartyEditingRoom(true);
    setPartyError(null);
    setStage('party_select');
  }

  function startRoomMatch() {
    if (!room || pending) return;
    beginPending();
    connect({ type: 'start_room', code: room.code });
  }

  // Tapping the "Themes" nav tab directly (not via a family tile on Home)
  // should land on the family overview, not silently reuse whichever family
  // was last opened.
  const onNav = useCallback((s) => { if (s === 'categories') setCategoryFamily(null); if (s === 'messages') { setMessagePeer(null); clearMessageChallenge(); } setStage(s === 'shop' ? 'home' : s); }, [clearMessageChallenge]);

  function answer(index) {
    if (leaveGame.isPending() || selected !== null || reveal || reconnecting || !question || !roundTiming(question).canAnswer) return;
    // Only mark the answer as "selected" once it's actually been sent — the
    // old code called setSelected unconditionally before checking the
    // socket, so if the connection had silently dropped the button would
    // still highlight as picked while nothing was transmitted, locking the
    // player into a screen that looks answered but never gets a result.
    if (sendSocket({ type: 'answer', answerIndex: index })) {
      SFX.select();
      setSelected(index);
    } else {
      scheduleRecovery();
    }
  }

  const reportQuestion = useCallback(() => {
    if (reported) return;
    sendSocket({ type: 'report' });
  }, [reported]);

  // Keeps the same (already-identified) connection instead of closing and
  // reopening it — the backend now recognizes a just-finished game as free
  // to leave immediately, so there's no need to force a fresh connection
  // between matches. That close/reopen used to race against the new
  // socket's handshake on any real network latency, occasionally dropping
  // the identify message that links a rematch's stats to the player.
  const playAgain = useCallback(() => {
    sendSocket({ type: 'cancel_rematch' });
    setRematchWaiting(false);
    setRematchStarting(false);
    bootSessionRef.current = null;
    writeLiveSession(null);
    matchActionRef.current = null;
    setResult(null); setQuestion(null); setIntro(null); setReveal(null);
    setSelected(null); setRoom(null);
    social.clearGameChat();
    setStage('home');
  }, [social, sendSocket]);

  // "New opponent" / "New game" previously reused playAgain — identical to
  // "Back Home" — so the button's own label ("nouvel adversaire") was a
  // promise it never kept: the player landed on Home and had to manually
  // tap Quick Play again. This mirrors what `rematch` already does, minus
  // forcing the same category/opponent.
  function requestRematch() {
    if (pending || rematchWaiting || rematchStarting) return;
    beginPending();
    if (!connect({ type: 'rematch' })) clearPending();
  }

  function newMatch() { playAgain(); quickMatch(); }

  // Ask Google for a rewarded ad each time a result screen appears.
  const resultGameId = stage === 'finished' ? result?.gameId : null;
  const sendSocketRef = useRef(sendSocket);
  sendSocketRef.current = sendSocket;
  useEffect(() => {
    adGameRef.current = resultGameId || null;
    if (!resultGameId || !adsEnabled()) return;
    requestRewardOffer({
      onOffer: (showAdFn) => { if (adGameRef.current === resultGameId) setAdOffer(() => showAdFn); },
      onViewed: () => {
        setAdOffer(null);
        sendSocketRef.current({ type: 'ad_reward', gameId: resultGameId });
      },
      onDismissed: () => setAdOffer(null),
      ...adHooks,
    });
  }, [resultGameId, adHooks]);

  // Record league result once when a finished screen appears.
  const addLeagueResult = league.addResult;
  useEffect(() => {
    if (stage !== 'finished' || !result) return;
    addLeagueResult(result);
  }, [stage, result, addLeagueResult]);

  function watchAd() {
    if (typeof adOffer === 'function') adOffer();
  }

  function buyFrame(itemId) {
    if (pending) return;
    beginPending();
    if (!sendSocket({ type: 'shop_buy', itemId })) {
      clearPending();
      showToast(t('shopError'), 'error');
    }
  }

  function equipFrame(itemId) {
    if (pending) return;
    beginPending();
    if (!sendSocket({ type: 'shop_equip', itemId })) {
      clearPending();
      showToast(t('shopError'), 'error');
    }
  }

  // React screens do not change the URL. Mirror meaningful screens in the
  // browser's history so the device Back button can restore the prior view.
  useEffect(() => {
    const next = browserLocation(stage, categoryFamily);
    if (!next) return;
    if (restoringBrowserHistoryRef.current) {
      restoringBrowserHistoryRef.current = false;
      lastBrowserLocationRef.current = next;
      return;
    }
    const previous = lastBrowserLocationRef.current;
    if (sameBrowserLocation(previous, next)) return;
    const state = { ...(window.history.state || {}), [HISTORY_KEY]: next };
    if (!previous) {
      if (next.stage === 'session') {
        window.history.replaceState({ ...state, [HISTORY_KEY]: { stage: 'home', family: null } }, '');
        window.history.pushState(state, '');
      } else {
        window.history.replaceState(state, '');
      }
    } else if (previous.stage === 'session' && next.stage !== 'session') {
      window.history.replaceState(state, '');
    } else {
      window.history.pushState(state, '');
    }
    lastBrowserLocationRef.current = next;
  }, [stage, categoryFamily]);

  browserBackHandlerRef.current = (event) => {
    const sheetBack = new Event('quizzup-play-back', { cancelable: true });
    if (!window.dispatchEvent(sheetBack)) {
      window.history.pushState({ ...window.history.state, [HISTORY_KEY]: browserLocation(stage, categoryFamily) }, '');
      return;
    }
    if (stage === 'messages') {
      const messengerBack = new Event('quizzup-messenger-back', { cancelable: true });
      if (!window.dispatchEvent(messengerBack)) {
        window.history.pushState({ ...window.history.state, [HISTORY_KEY]: { stage: 'messages', family: null } }, '');
        return;
      }
    }

    let target = event.state?.[HISTORY_KEY];
    if (!target) return;
    if (target.stage === 'session' || target.stage === 'shop') {
      // A completed or abandoned match cannot be resurrected by Forward.
      target = { stage: 'home', family: null };
      window.history.replaceState({ ...event.state, [HISTORY_KEY]: target }, '');
    }
    if (!BROWSABLE_STAGES.has(target.stage)) return;
    const current = browserLocation(stage, categoryFamily);
    if (sameBrowserLocation(current, target)) {
      lastBrowserLocationRef.current = target;
      return;
    }
    if (current?.stage === 'session') {
      // Closing the socket also removes the player from a queue or room.
      closeSocket();
      bootSessionRef.current = null;
      writeLiveSession(null);
      setSkipRoomRecovery(true);
      matchActionRef.current = null;
      cancelQueueRef.current = false;
      afterQueueExitRef.current = null;
      clearPending();
      setRematchWaiting(false);
      setRematchStarting(false);
      setRoom(null);
      setResult(null);
      setQuestion(null);
      setIntro(null);
      setReveal(null);
      setSelected(null);
      social.clearGameChat();
    }
    restoringBrowserHistoryRef.current = true;
    setCategoryFamily(target.family || null);
    setStage(target.stage);
  };

  useEffect(() => {
    const onPopState = (event) => browserBackHandlerRef.current(event);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Safety net: never leave someone on the splash if the connection is slow.
  useEffect(() => {
    if (stage !== 'join') return undefined;
    const timer = setTimeout(() => setStage((s) => (s === 'join' ? 'home' : s)), 5000);
    return () => clearTimeout(timer);
  }, [stage]);

  const topProps = useMemo(() => ({ muted, toggleMute, theme, toggleTheme, onLeave: leaveGame.gameId ? leaveGame.request : null, leaving: leaveGame.pending, leaveError: leaveGame.error, solo: leaveGame.solo }), [muted, toggleMute, theme, toggleTheme, leaveGame.gameId, leaveGame.request, leaveGame.pending, leaveGame.error, leaveGame.solo]);

  // --- Screens ---------------------------------------------------------------
  if (stage === 'join') {
    // Brief splash while the saved/generated identity connects and any
    // unfinished game is recovered; then Home (or the recovered match).
    return (
      <div className="app app-nav app-top app-home app-boot">
        <Toast toast={toast} onDismiss={dismissToast} />
        <HomeLoading />
      </div>
    );
  }

  if (showOnboarding) {
    return (
      <div className="app">
        <OnboardingOverlay
          onComplete={chosenName => onboardingProfileRef.current.request(chosenName, avatar)}
          saving={onboardingSave.pending}
          error={onboardingSave.error ? t({ CONTENT_NOT_ALLOWED: 'contentNotAllowed', INVALID_NAME: 'onbNameHint' }[onboardingSave.error] || 'profileUpdateUnavailable') : ''}
          defaultName={name}
        />
      </div>
    );
  }

  const partyAlerts = BROWSABLE_STAGES.has(stage) && !['enter_code', 'party_select'].includes(stage) && !room
    ? <PartyInvitationList invitations={roomInvitations} onAccept={acceptPartyInvitation} onDecline={declinePartyInvitation} pending={pending} compact /> : null;

  if (stage === 'party_select') {
    const excludedIds = partyEditingRoom && room ? [...room.players.map(player => player.clientId), ...room.invitations.filter(invite => invite.status === 'pending').map(invite => invite.target.id)] : [];
    const maxSelection = partyEditingRoom && room ? Math.max(0, 4 - excludedIds.length) : 3;
    return <div className="app app-party"><TopControls {...topProps} /><Toast toast={toast} onDismiss={dismissToast} />{partyAlerts}
      <FriendPartyPicker friends={social.friends} categoryKey={partyEditingRoom ? room?.categoryKey : partyCategory}
        onCategoryChange={partyEditingRoom ? undefined : setPartyCategory} onInvite={invitePartyFriends}
        onBack={() => { setPartyError(null); setStage(partyEditingRoom && room ? 'room_wait' : 'home'); }}
        onFindFriends={() => setStage('friends')} pending={pending} error={partyError} maxSelection={maxSelection} excludedIds={excludedIds} />
    </div>;
  }

  if (stage === 'home' || stage === 'shop') {
    return (
      <div className="app app-nav app-top app-home">
        <Toast toast={toast} onDismiss={dismissToast} />{partyAlerts}
        <NotificationContainer notifications={notifications} onDismiss={removeNotification} />
        <HomeContent
          controls={<TopControls {...topProps} home />}
          communityPost={feed.posts[0]}
          name={name} avatar={avatar} frame={statsHook.stats.frame} stats={statsHook.stats} soloMode={soloMode} setSoloMode={setSoloMode}
          friendCount={social.friends.length}
          onOpenMessages={() => openMessages()} unreadCount={social.unreadCount}
          onOpenCommunity={openCommunity} onOpenHistory={() => setStage('history')}
          quickMatch={quickMatch} startWithCategory={previewCategory}
          onOpenProfile={() => setStage('profile')} onSeeAll={(fam, focusSearch) => { setCategoryFamily(fam || null); setStage('categories'); if (focusSearch) requestAnimationFrame(() => document.querySelector('.cat-search input, input[type=search]')?.focus()); }}
          createRoom={createRoom} onOpenEnterCode={openFriendCode}
          onStartTournament={() => setStage('tournament')}
          onOpenFriends={() => setStage('friends')}
          onOpenLeague={() => setStage('league')}
          onOpenSeasonPass={() => setStage('seasonpass')}
          pending={pending}
        />
        <NavBar active="home" onNav={onNav} onQuickMatch={quickMatch} onInviteFriend={createRoom} onJoinFriend={openFriendCode} unreadCount={social.unreadCount} pending={pending} />
        {challengeCode && <ChallengeReceiver code={challengeCode} onAccept={() => { setChallengeCode(null); setStage('categories'); }} onDecline={() => setChallengeCode(null)} />}
      </div>
    );
  }

  if (stage === 'room_wait' && room) {
    const cancel = () => {
      // If the socket is alive, leave explicitly and keep the authenticated
      // connection. If it is already down, cancel the scheduled reconnect so
      // the client cannot reattach to a lobby the user just chose to leave.
      bootSessionRef.current = null;
      writeLiveSession(null);
      setSkipRoomRecovery(true);
      if (!sendSocket({ type: 'leave_room' })) closeSocket();
      setRoom(null);
      setStage('home');
    };
    return (
      <div className="app app-party"><TopControls {...topProps} /><Toast toast={toast} onDismiss={dismissToast} />{partyAlerts}
        <FriendPartyLobby {...room} myId={myId} pending={pending} error={partyError}
          onStart={startRoomMatch} onCancel={cancel} onReplace={editPartyFriends} onAddFriends={() => editPartyFriends()}
          onCancelInvite={invitationId => { beginPending(); connect({ type: 'cancel_room_invite', code: room.code, invitationId }); }}
          onCategoryChange={category => { beginPending(); connect({ type: 'update_room', code: room.code, category }); }}
        />
      </div>);
  }

  if (stage === 'enter_code') {
    return (
      <div className="app app-party"><TopControls {...topProps} /><Toast toast={toast} onDismiss={dismissToast} />{partyAlerts}
        <main className="container party-screen" id="main-content">
          <button type="button" className="party-link" onClick={() => setStage('home')}>{t('back')}</button>
          <PartyInvitationList invitations={roomInvitations} onAccept={acceptPartyInvitation} onDecline={declinePartyInvitation} pending={pending} />
          {partyError && <p className="party-error" role="alert">{partyError}</p>}
        </main>
      </div>);
  }

  if (stage === 'categories') {
    return (
      <div className="app app-nav app-top app-themes">
        <Toast toast={toast} onDismiss={dismissToast} />{partyAlerts}
        <CategoriesContent controls={<TopControls {...topProps} home onCommunity={() => openCommunity()} />} startWithCategory={previewCategory} onBack={() => setStage('home')}
          family={categoryFamily} onSelectFamily={setCategoryFamily} pending={pending} />
        <NavBar active="categories" onNav={onNav} onQuickMatch={quickMatch} onInviteFriend={createRoom} onJoinFriend={openFriendCode} unreadCount={social.unreadCount} pending={pending} />
      </div>
    );
  }

  if (stage === 'category_preview') {
    const previewCat = CATS_V4.find((cat) => cat.key === matchCategory);
    return (
      <div className="app app-nav app-top app-category-preview">
        <Toast toast={toast} onDismiss={dismissToast} />{partyAlerts}
        <CategoryPreviewContent
          controls={<TopControls {...topProps} home />}
          category={previewCat}
          stats={statsHook.stats}
          onBack={() => setStage(previewOriginRef.current)}
          onPlay={(mode) => matchCategory && startWithCategory(matchCategory, mode)}
          onChallenge={() => openMessages()}
          onInvite={() => createRoom(matchCategory)}
          onJoin={openFriendCode}
          onCommunity={() => { feed.setFilter({ scope: 'all', category: matchCategory }); setStage('feed'); }}
          onLeaderboard={() => openLeaderboard(matchCategory, 'category_preview')}
          following={(statsHook.stats.followedThemes || []).includes(matchCategory)}
          onToggleFollow={() => sendSocket({ type: 'theme_follow', category: matchCategory, following: !(statsHook.stats.followedThemes || []).includes(matchCategory) })}
          pending={pending}
        />
        <NavBar active={previewOriginRef.current === 'categories' ? 'categories' : 'home'} onNav={onNav} onQuickMatch={quickMatch} onInviteFriend={createRoom} onJoinFriend={openFriendCode} unreadCount={social.unreadCount} pending={pending} />
      </div>
    );
  }

  if (stage === 'messages') return <div className={`app app-top app-messenger${!social.activeConversationId && !social.activeAsyncChallengeId ? ' app-nav messenger-inbox-nav' : ''}`}><Toast toast={toast} onDismiss={dismissToast} />{partyAlerts}<Suspense fallback={<HomeLoading />}><LazyMessenger ownAvatar={avatar} social={social} onBack={() => setStage('home')} onOpenPlayer={players.open} onInviteFriend={createRoom} onJoinFriend={openFriendCode} pending={pending} initialPeerId={messagePeer} initialChallengePeer={messageChallengePeer} onChallengeOpened={clearMessageChallenge} /></Suspense>{!social.activeConversationId && !social.activeAsyncChallengeId && <NavBar active="messages" onNav={onNav} onQuickMatch={quickMatch} onInviteFriend={createRoom} onJoinFriend={openFriendCode} unreadCount={social.unreadCount} pending={pending} />}<PlayerSheet players={players} social={social} onSelectTopic={openTopic} onMessage={openMessages} onChallenge={openPlayerChallenge} /></div>;
  if (stage === 'history') return <div className="app app-nav app-top"><Suspense fallback={<HomeLoading />}><LazyMatchHistory history={history} onBack={() => setStage('profile')} onOpenPlayer={players.open} onMessage={openMessages} friends={social.friends} /></Suspense><PlayerSheet players={players} social={social} onSelectTopic={openTopic} onMessage={openMessages} onChallenge={openPlayerChallenge} /><NavBar active="profile" onNav={onNav} onQuickMatch={quickMatch} onInviteFriend={createRoom} onJoinFriend={openFriendCode} unreadCount={social.unreadCount} pending={pending} /></div>;

  if (stage === 'feed') {
    return (
      <div className={`app app-nav app-community${communityInThread ? " community-in-thread" : ""}`}>
        <Toast toast={toast} onDismiss={dismissToast} />{partyAlerts}
        <main id="main-content" tabIndex={-1} aria-labelledby="community-title" className="community-main">
          <Suspense fallback={<HomeLoading />}>
            <LazyFeedScreen
              feed={feed}
              avatar={avatar}
              onThreadChange={setCommunityInThread}
              controls={<TopControls {...topProps} home />}
              myTopics={statsHook.stats.topics || []}
              onPlayTopic={startWithCategory}
              onOpenTopicLeaderboard={(key) => openLeaderboard(key, 'feed')}
              onOpenPlayer={players.open}
              onBackToProfile={()=>setStage('profile')}
            />
          </Suspense>
        </main>
        <PlayerSheet players={players} social={social} onSelectTopic={openTopic} onMessage={openMessages} onChallenge={openPlayerChallenge} />
        {!communityInThread && <NavBar active="feed" onNav={onNav} onQuickMatch={quickMatch} onInviteFriend={createRoom} onJoinFriend={openFriendCode} unreadCount={social.unreadCount} pending={pending} />}
      </div>
    );
  }

  if (stage === 'profile') {
    return (
      <div className="app app-nav app-top app-profile"><Toast toast={toast} onDismiss={dismissToast} />{partyAlerts}
        <NotificationContainer notifications={notifications} onDismiss={removeNotification} />
        <ProfileContent
          controls={<TopControls {...topProps} home onCommunity={() => openCommunity()} />}
          onInviteFriend={createRoom} onJoinFriend={openFriendCode} pending={pending}
          avatar={avatar} name={name} stats={statsHook.stats}
          isGoogleLinked={!!(firebaseUser && !firebaseUser.isAnonymous)} googleEmail={firebaseUser?.email}
          linkGoogle={linkGoogle} linking={linking} clientId={clientId} social={social}
          onOpenOwnPosts={()=>{setSharedPostId(null);feed.setFilter({scope:'mine',category:null});setStage('feed');}}
          onOpenMessages={openMessages}
          onOpenLeaderboard={openLeaderboard}
          onStartTournament={() => setStage('tournament')} onOpenSeasonPass={() => setStage('seasonpass')}
          onSaveProfile={saveProfile} profileSaving={pending}
          onOpenHistory={() => setStage('history')} onDiscoverTopics={() => onNav('categories')}
          onOpenTopic={openTopic}
          streak={dailyStreak}
          league={league}
          onOpenLeague={() => setStage('league')}
        />
        <PlayerSheet players={players} social={social} onSelectTopic={openTopic} onMessage={openMessages} onChallenge={openPlayerChallenge} />
        <NavBar active="profile" onNav={onNav} onQuickMatch={quickMatch} onInviteFriend={createRoom} onJoinFriend={openFriendCode} unreadCount={social.unreadCount} pending={pending} />
      </div>);
  }

  if (stage === 'shop') {
    return (
      <div className="app app-nav app-top app-shop"><Toast toast={toast} onDismiss={dismissToast} />{partyAlerts}
        <ShopContent
          controls={<TopControls {...topProps} />}
          avatar={avatar} name={name} stats={statsHook.stats}
          onBuy={buyFrame} onEquip={equipFrame} onPlay={quickMatch}
          onBack={() => setStage('home')} pending={pending}
        />
        <NavBar active="shop" onNav={onNav} onQuickMatch={quickMatch} onInviteFriend={createRoom} onJoinFriend={openFriendCode} unreadCount={social.unreadCount} pending={pending} />
      </div>);
  }

  if (stage === 'leaderboard') {
    return (
      <div className="app app-nav app-top"><TopControls {...topProps} /><Toast toast={toast} onDismiss={dismissToast} />{partyAlerts}
        <LeaderboardContent
          board={leaderboard}
          loading={leaderboardLoading}
          category={leaderboardCategory}
          onChangeCategory={(key) => openLeaderboard(key, leaderboardReturn)}
          onOpenPlayer={players.open}
          onBack={() => setStage(leaderboardReturn)}
        />
        <PlayerSheet players={players} social={social} onSelectTopic={openTopic} onMessage={openMessages} onChallenge={openPlayerChallenge} />
        <NavBar active="profile" onNav={onNav} onQuickMatch={quickMatch} onInviteFriend={createRoom} onJoinFriend={openFriendCode} unreadCount={social.unreadCount} pending={pending} />
      </div>);
  }

  if (stage === 'friends') {
    return (
      <div className="app app-nav app-top app-friends"><Toast toast={toast} onDismiss={dismissToast} />{partyAlerts}
        <div className="container friends-page">
          <BrowseHeader controls={<TopControls {...topProps} />} />
          <div className="friends-header">
            <button className="friends-back" onClick={() => setStage('home')}>←</button>
            <h2 className="friends-title">👥 {t('friends')}</h2>
          </div>
          <button className="social-btn" onClick={() => openMessages()}>Messages {social.unreadCount || ''}</button>
          <FriendsScreen onOpenMessages={openMessages} onOpenPlayer={players.open} social={social} onInviteFriend={createRoom} onJoinFriend={openFriendCode} pending={pending} />
        </div>
        <NavBar active="home" onNav={onNav} onQuickMatch={quickMatch} onInviteFriend={createRoom} onJoinFriend={openFriendCode} unreadCount={social.unreadCount} pending={pending} />
      </div>);
  }

  if (stage === 'league') {
    return (
      <div className="app app-nav app-top app-progression"><BrowseHeader controls={<TopControls {...topProps} home onCommunity={() => openCommunity()} />} /><Toast toast={toast} onDismiss={dismissToast} />{partyAlerts}
        <LeagueContent league={league} onBack={() => setStage('profile')} onPlay={() => quickMatch('duel')} t={t} />
        <NavBar active="profile" onNav={onNav} onQuickMatch={quickMatch} onInviteFriend={createRoom} onJoinFriend={openFriendCode} unreadCount={social.unreadCount} pending={pending} />
      </div>);
  }

  if (stage === 'seasonpass') {
    return (
      <div className="app app-nav app-top app-progression"><BrowseHeader controls={<TopControls {...topProps} home onCommunity={() => openCommunity()} />} /><Toast toast={toast} onDismiss={dismissToast} />{partyAlerts}
        <SeasonPassPanel pass={seasonPass} onBack={() => setStage('profile')} t={t} />
        <NavBar active="profile" onNav={onNav} onQuickMatch={quickMatch} onInviteFriend={createRoom} onJoinFriend={openFriendCode} unreadCount={social.unreadCount} pending={pending} />
      </div>);
  }

  if (stage === 'playing' && reconnecting) {
    return (
      <div className="app game-bg"><TopControls {...topProps} /><Toast toast={toast} onDismiss={dismissToast} />{partyAlerts}
        <div className="container center">
          <h2 className="logo">{t('reconnecting')}</h2>
          <p className="tagline">{t('reconnectHold')}</p>
        </div>
      </div>
    );
  }

  if (stage === 'waiting') {
    return (
      <div className="app game-bg app-matchmaking"><TopControls {...topProps} /><Toast toast={toast} onDismiss={dismissToast} />{partyAlerts}
        <WaitingContent
          avatar={avatar} frame={statsHook.stats.frame} name={name} level={statsHook.stats.level}
          categoryKey={matchCategory}
          onCancel={() => cancelMatchmaking()} onPlaySolo={switchToSolo}
          pending={pending} reconnecting={reconnecting}
        />
      </div>);
  }

  if (stage === 'playing' && !question) {
    return (
      <div className="app game-bg"><TopControls {...topProps} playing /><Toast toast={toast} onDismiss={dismissToast} />{partyAlerts}
        <RoundIntroContent intro={intro || { round: 1, category: CATS_V4.find(cat => cat.key === matchCategory)?.label || t('randomTopic') }} totalRounds={totalRounds} opponents={opponents} avatar={avatar} frame={statsHook.stats.frame} name={name} level={statsHook.stats.level} />
      </div>);
  }

  if (stage === 'playing' && question) {
    return (
      <div className="app game-bg app-question"><Toast toast={toast} onDismiss={dismissToast} />{partyAlerts}
        <QuestionContent
          question={question} timeLeft={timeLeft} reveal={reveal} selected={selected} answer={answer}
          opponents={opponents} avatar={avatar} frame={statsHook.stats.frame} name={name} score={score}
          reportQuestion={reportQuestion} reported={reported} social={social} GameChat={GameChat}
          controls={<TopControls {...topProps} playing />}
        />
      </div>);
  }

  if (stage === 'finished' && result) {
    return (
      <div className="app results-bg"><TopControls {...topProps} />
        <FinishedContent
          result={result} opponents={opponents} myId={myId} avatar={avatar} name={name} frame={statsHook.stats.frame} social={social}
          leagueAward={(league.recentResults || []).find(entry => entry.gameId === result.gameId)}
          notices={[...(toast ? [toast] : []), ...notifications]}
          onOpenMessages={openMessages}
          addFriend={social.addFriend}
          playAgain={() => interstitialThen(playAgain, adHooks)} rematch={requestRematch}
          rematchWaiting={rematchWaiting} rematchStarting={rematchStarting}
          newMatch={() => interstitialThen(newMatch, adHooks)}
          adOffer={adOffer} onWatchAd={watchAd} adClaimed={adClaimed}
          streak={dailyStreak}
        />
      </div>);
  }

  if (stage === 'error') {
    return (
      <div className="app"><TopControls {...topProps} /><Toast toast={toast} onDismiss={dismissToast} />{partyAlerts}
        <ErrorScreen reason={fatalReason} code={fatalCode} onRetry={() => window.location.reload()} />
      </div>);
  }

  if (stage === 'tournament') {
    return (
      <div className="app app-nav app-top app-progression">
        <BrowseHeader controls={<TopControls {...topProps} home onCommunity={() => openCommunity()} />} />
        <Toast toast={toast} onDismiss={dismissToast} />{partyAlerts}
        <TournamentPage onBack={() => setStage('profile')} onPlay={() => quickMatch('duel')} />
        <NavBar active="profile" onNav={onNav} onQuickMatch={quickMatch} onInviteFriend={createRoom} onJoinFriend={openFriendCode} unreadCount={social.unreadCount} pending={pending} />
      </div>
    );
  }

  return null;
}

export default function App() {
  return <><SkipLink /><AppContent /></>;
}



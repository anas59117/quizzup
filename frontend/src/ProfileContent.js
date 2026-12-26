// Editorial player card in QuizzUp red and ivory.
// Show identity and topic mastery first, with artwork reserved for earned specialties.
// The mastery summary reflects server-confirmed topic progress.
import React, { useEffect, useRef, useState } from 'react';
import { BrowseHeader, CATEGORIES, Icon } from './ui';
import { useI18n } from './i18n';
import { FREE_AVATAR_IDS, PlayerAvatar } from './PlayerAvatar';
import { ProfilePhotoEditor } from './ProfilePhotoEditor';
import { ProfileStats } from './stats';
import { StreakCalendar } from './DailyStreak';
import { getTopicCover } from './topicCovers';
import { localizedTopicTitle } from './topicTitles';
import {PlayerProgress, profileCopy, masteryLevel} from './PlayerProgress';
import {ProfileFriends} from './ProfileFriends';

const categoriesByKey = new Map(CATEGORIES.map(category => [category.key, category]));

export function ProfileContent({
  avatar, name, stats, isGoogleLinked, googleEmail, linkGoogle, linking,
  clientId, social, onOpenLeaderboard, onSaveProfile, profileSaving, onOpenTopic, onDiscoverTopics, streak,
  league, onOpenLeague, onStartTournament, onOpenSeasonPass, onInviteFriend, onJoinFriend, pending, controls, onOpenHistory, onOpenOwnPosts, onOpenMessages,
}) {
  const { t, lang } = useI18n();
  const copy=profileCopy(lang);
  const friendsSection = useRef(null);
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(name || '');
  const [draftAvatar, setDraftAvatar] = useState(avatar || 'robot');
  const [submitted, setSubmitted] = useState(false);
  const [draftPhoto, setDraftPhoto] = useState(null);
  const [photoError, setPhotoError] = useState('');
  const [uploading, setUploading] = useState(false);
  const saving = profileSaving || uploading;
  const fallbackAvatar = stats.equippedItems?.avatars || 'robot';

  const normalizedName = draftName.replace(/\s+/g, ' ').trim().slice(0, 20);
  const unchanged = normalizedName === (name || '') && draftAvatar === avatar && !draftPhoto;

  useEffect(() => {
    if (!editing) {
      setDraftName(name || '');
      setDraftAvatar(avatar || 'robot');
      setDraftPhoto(null);
      setPhotoError('');
    }
  }, [name, avatar, editing]);

  useEffect(() => {
    if (
      submitted
      && !saving
      && !draftPhoto
      && normalizedName === (name || '')
      && draftAvatar === avatar
    ) {
      setSubmitted(false);
      setEditing(false);
    }
  }, [submitted, saving, draftPhoto, normalizedName, draftAvatar, name, avatar]);

  const cancelEdit = () => {
    if (saving) return;
    setDraftName(name || '');
    setDraftAvatar(avatar || 'robot');
    setSubmitted(false);
    setDraftPhoto(null);
    setPhotoError('');
    setEditing(false);
  };

  const saveEdit = async () => {
    if (!normalizedName || unchanged || saving) return;
    setPhotoError('');
    setSubmitted(true);
    setUploading(true);
    try {
      const savedAvatar = await onSaveProfile(normalizedName, draftAvatar, draftPhoto);
      if (savedAvatar) { setDraftAvatar(savedAvatar); setDraftPhoto(null); }
    } catch (err) {
      setSubmitted(false);
      setPhotoError(err.message || 'Le profil n’a pas pu être enregistré. Réessaie.');
    } finally { setUploading(false); }
  };

  const topics = [...(stats.masteryTopics || stats.topics || [])].sort((a,b) => (b.mastery?.level || 0) - (a.mastery?.level || 0) || (b.mastery?.distinctAnswered || 0) - (a.mastery?.distinctAnswered || 0));
  const friendCount = social?.friends?.length || 0;
  const hasPlayed = stats.games > 0 || topics.length > 0;
  const hasLeagueActivity = league && (league.wins > 0 || league.losses > 0 || league.lp > 0);

  return (
    <main id="main-content" tabIndex={-1} aria-labelledby="profile-title" className="container pf-v4 profile-player">
      {controls && <BrowseHeader controls={controls} />}
      <div className="profile-layout">
        <div className="profile-overview">
          <header className="profile-player-card">
            <div className="profile-player-identity">
              <div className="pf-avatar-wrap">
                <div className="pf-avatar"><PlayerAvatar avatar={avatar} fallbackAvatar={fallbackAvatar} /></div>
                <button className="pf-edit-dot" aria-label={t('editProfile')} onClick={() => editing ? cancelEdit() : setEditing(true)} aria-expanded={editing} disabled={saving}>
                  <Icon name="edit" size={16} />
                </button>
              </div>
              <div className="profile-player-name">
                <span className="profile-player-kicker">{t('myProfile')}</span>
                <h1 id="profile-title" tabIndex={-1} className="pf-name">{name}</h1>
              </div>
              <button className="profile-edit-action" type="button" aria-label={t('editProfile')} onClick={()=>editing?cancelEdit():setEditing(true)} disabled={saving} aria-expanded={editing}>{lang==='fr'?'Modifier':lang==='es'?'Editar':'Edit'}</button>
            </div>
            <div className="pf-level-card profile-player-progress">
              <PlayerProgress stats={stats}/>
            </div>
            <div className="profile-player-social">
              {social && <button type="button" onClick={() => {
                friendsSection.current?.scrollIntoView?.({ block: 'start' });
                friendsSection.current?.focus({ preventScroll: true });
              }}><Icon name="users" size={16} /> {t(friendCount === 1 ? 'socialFriendsOne' : 'socialFriends', { n: friendCount })}</button>}
              <span>{t(stats.following === 1 ? 'followedPlayersOne' : 'followedPlayers', { n: stats.following || 0 })}</span>
            </div>
          </header>
          {editing && (
            <div className="profile-editor">
              <label className="profile-editor-label" htmlFor="profile-name-input">{t('displayName')}</label>
              <input
                id="profile-name-input"
                className="input profile-name-input"
                value={draftName}
                maxLength={20}
                autoComplete="nickname"
                disabled={saving}
                onChange={(event) => setDraftName(event.target.value)}
              />
              <ProfilePhotoEditor avatar={draftAvatar} fallbackAvatar={fallbackAvatar} draft={draftPhoto}
                onChange={draft => { setDraftPhoto(draft); setSubmitted(false); setPhotoError(''); }}
                onRemove={() => { setDraftPhoto(null); setDraftAvatar(fallbackAvatar); setSubmitted(false); }} busy={saving} />
              <div className="profile-editor-label">{t('chooseAvatar')}</div>
              <div className="profile-avatar-grid" role="group" aria-label={t('chooseAvatar')}>
                {FREE_AVATAR_IDS.map((option, index) => (
                  <button
                    key={option}
                    className={`avatar-opt ${draftAvatar === option ? 'active' : ''}`}
                    onClick={() => { setDraftAvatar(option); setDraftPhoto(null); setSubmitted(false); }}
                    disabled={saving}
                    aria-label={`${t('avatar')} ${index + 1}`}
                    aria-pressed={draftAvatar === option}
                  >
                    <PlayerAvatar avatar={option} />
                  </button>
                ))}
              </div>
              {photoError && <p className="profile-photo-error" role="alert">{photoError}</p>}
              {submitted && !saving && !unchanged && <p className="profile-photo-error" role="status">Le profil attend la confirmation. Si la connexion a été coupée, réessaie.</p>}
              <div className="profile-editor-actions">
                <button className="profile-editor-cancel" onClick={cancelEdit} disabled={saving}>
                  {t('cancelEdit')}
                </button>
                <button
                  className="profile-editor-save"
                  onClick={saveEdit}
                  disabled={!normalizedName || unchanged || saving}
                >
                  {saving ? t('saving') : t('saveChanges')}
                </button>
              </div>
            </div>
          )}

          {!hasPlayed && (
            <section className="profile-player-section profile-first-quiz" aria-labelledby="profile-first-quiz">
              <div><h2 id="profile-first-quiz">{t('yourTurnToPlay')}</h2>
                <p>{t('playFirstGameSpecialties')}</p>
              </div>
              {onDiscoverTopics && <button type="button" onClick={onDiscoverTopics}><Icon name="bolt" size={17} />{t('chooseFirstQuiz')}</button>}
            </section>
          )}

          <section className="profile-account" aria-label={t('saveProgressGoogle')}>
            {isGoogleLinked ? (
              <div className="profile-account-linked"><Icon name="check" size={18} /><span><strong>{t('googleAccountLinked')}</strong>{googleEmail && <small>{googleEmail}</small>}</span></div>
            ) : (
              <button className="profile-account-action" onClick={linkGoogle} disabled={linking || !clientId} aria-busy={!!linking}>
                <Icon name="key" size={17} /><span>{linking ? t('connecting') : t('saveProgressGoogle')}</span><Icon name="arrow" size={15} />
              </button>
            )}
          </section>
        </div>

        <div className="profile-activity">
          {onOpenOwnPosts && <button type="button" className="profile-own-posts" onClick={onOpenOwnPosts}><Icon name="chat" size={20}/><span>{copy.posts}</span><Icon name="arrow" size={18}/></button>}
          {topics.length > 0 ? (
            <section className="profile-player-section" aria-labelledby="profile-specialties">
              <h2 id="profile-specialties" className="pf-section-title">{t('mySpecialties')}</h2>
              <p className="profile-specialty-caption">{copy.perTopic}</p>
              <div className="pf-themes profile-specialty-grid">
                {topics.slice(0, 3).map(topic => <Specialty key={topic.key} topic={topic} lang={lang} levelLabel={t('level')} onSelect={onOpenTopic} />)}
              </div>
              {topics.length > 3 && (
                <details className="profile-more-topics">
                  <summary>{t('myOtherTopics')} <span>{topics.length - 3}</span></summary>
                  <div>{topics.slice(3).map(topic => <Specialty key={topic.key} topic={topic} lang={lang} levelLabel={t('level')} onSelect={onOpenTopic} compact />)}</div>
                </details>
              )}
            </section>
          ) : null}

          {social && <section ref={friendsSection} className="profile-player-section profile-friends" aria-label={t('myFriendsLabel')} tabIndex={-1}>
            <ProfileFriends social={social} clientId={clientId} onOpenMessages={onOpenMessages} onInviteFriend={onInviteFriend} onJoinFriend={onJoinFriend} pending={pending}/>
          </section>}

          <section className="profile-player-section" aria-labelledby="profile-results">
            <div className="profile-player-section-head">
              <h2 id="profile-results" className="pf-section-title">{t('statistics')}</h2>
              {onOpenHistory && <button className="profile-history-action" type="button" onClick={onOpenHistory}><Icon name="feed" size={17} />{t('matchHistoryTitle')}</button>}
            </div>
            {hasPlayed || stats.coins > 0 ? <ProfileStats stats={stats} /> : (
              <p className="profile-results-empty">{t('resultsAfterFirst')}</p>
            )}
          </section>

          {streak?.streak > 0 && <StreakCalendar streak={streak.streak} calendar={streak.calendar || []}
            nextMilestone={streak.nextMilestone} milestoneProgress={streak.milestoneProgress} />}

          {hasLeagueActivity && (
            <button className="profile-league-card" type="button" onClick={onOpenLeague}>
              <span className="pl-tier">{league.tier.icon} {league.tier.label}</span>
              <span className="pl-lp">{league.lp} LP</span>
              <span className="pl-progress"><span className="pl-progress-fill" style={{ width: `${league.progress}%`, background: league.tier.color }} /></span>
              <span className="pl-stats">{league.wins} {t('wins').toLowerCase()} · {league.losses} {t('losses').toLowerCase()} · {league.winRate}% {t('successRate')}</span>
            </button>
          )}
          <div className="profile-secondary-links">
            <button type="button" onClick={onStartTournament}>{t('tournament')}</button>
            {!hasLeagueActivity && <button type="button" onClick={onOpenLeague}>{t('league')}</button>}
            <button type="button" onClick={onOpenSeasonPass}>{t('seasonPass')}</button>
          </div>
          <button className="leaderboard-cta" type="button" onClick={onOpenLeaderboard}>
            <span className="leaderboard-cta-icon"><Icon name="trophy" size={20} /></span>
            <span className="leaderboard-cta-copy"><strong>{t('globalLeaderboard')}</strong><small>{t('leaderboardCta')}</small></span>
            <Icon name="arrow" size={18} />
          </button>
          <a className="privacy-link" href="/privacy.html" target="_blank" rel="noopener noreferrer">{t('privacyPolicy')}</a>
        </div>
      </div>
    </main>
  );
}

function Specialty({ topic, lang, levelLabel, onSelect, compact = false }) {
  const category = categoriesByKey.get(topic.key);
  const cover = category && getTopicCover(category);
  const title = category ? localizedTopicTitle(category, lang) : topic.key;
  return (
    <button type="button" className={compact ? 'profile-specialty-row' : 'pf-theme-tile profile-specialty'} onClick={() => onSelect?.(topic.key)}>
      {!compact && <span className="profile-specialty-art">
        {cover?.src ? <img src={cover.src} srcSet={cover.srcSet} sizes="(min-width: 900px) 180px, 31vw"
          alt="" loading="lazy" decoding="async" style={{ objectPosition: cover.embeddedTitle ? 'center top' : cover.focal }} /> : <Icon name="themes" size={22} />}
      </span>}
      <span className="pf-theme-copy">
        <strong className="pf-theme-name">{title}</strong>
        <span className="pf-theme-level">{masteryLevel(topic.mastery, lang)}</span>
      </span>
      {compact && <Icon name="arrow" size={16} />}
    </button>
  );
}

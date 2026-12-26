import React,{useState} from 'react';
import {useI18n} from './i18n';
import {Icon} from './ui';
import {PlayerAvatar} from './PlayerAvatar';
import {FriendsScreen} from './social';
import {FriendInviteActions} from './FriendInviteActions';
import {profileCopy} from './PlayerProgress';
import {FriendSearchSheet,FRIEND_SEARCH_COPY} from './FriendSearchSheet';
const EMPTY=[];

export function ProfileFriends({social,onOpenMessages,onInviteFriend,onJoinFriend,pending}){
 const {lang,t}=useI18n(),copy=profileCopy(lang);
 const [expanded,setExpanded]=useState(false),[adding,setAdding]=useState(false);
 const friends=social.friends || EMPTY,requests=social.requests || EMPTY;
 const friendCopy=FRIEND_SEARCH_COPY[lang] || FRIEND_SEARCH_COPY.fr;
 return <>
  <div className="profile-friends-heading"><h2 className="pf-section-title">{t('myFriendsLabel')}</h2>
   {friends.length>0 && <button className="profile-friends-all" type="button" onClick={()=>setExpanded(v=>!v)} aria-expanded={expanded}>{expanded?copy.lessFriends:copy.allFriends}</button>}
  </div>
  <button className="profile-add-friend" type="button" onClick={()=>setAdding(true)} aria-haspopup="dialog"><Icon name="users" size={17}/>{friendCopy.title}</button>
  {adding && <FriendSearchSheet social={social} onClose={()=>setAdding(false)}/>}
  {!expanded && <>
   {friends.length>0 ? <div className="profile-friend-strip">{friends.slice(0,4).map(friend=><button className="profile-friend-portrait" type="button" key={friend.id} title={friend.name} onClick={()=>onOpenMessages?onOpenMessages(friend.id):setExpanded(true)}><PlayerAvatar avatar={friend.avatar}/><span>{friend.name}</span></button>)}</div>
    : <p className="profile-friends-empty">{t('friendsEmptyTitle')}</p>}
   {requests.length>0 && <button type="button" onClick={()=>setExpanded(true)}>{t('friendRequests')} · {requests.length}</button>}
   <FriendInviteActions onInviteFriend={onInviteFriend} onJoinFriend={onJoinFriend} pending={pending}/>
  </>}
  {expanded && <FriendsScreen social={social} onInviteFriend={onInviteFriend} onJoinFriend={onJoinFriend} pending={pending} showContactsFirst/>}
 </>;
}

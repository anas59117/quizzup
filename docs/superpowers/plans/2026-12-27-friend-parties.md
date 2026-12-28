# Friend parties implementation plan

**Goal:** Implement the approved no-code 2–4-player invitation flow on native iOS and website, preserving existing gameplay and legacy room clients.
**Spec:** Approved visual `C:/Users/User/.codex/visualizations/2026/10/11/01a12d23-1228-74d2-bd8b-2ce6714cc14e/quizzup-quatre-joueurs-maquette-v2.png`.
**Architecture:** Reuse existing private rooms and game lifecycle. Add authenticated friend invitation records and live snapshots to those rooms. Web and native implementations consume the same additive protocol; codes remain internal and old installed clients remain compatible.
**Execution:** Backend, web and native ownership are disjoint. Use dispatching-parallel-agents after freezing the protocol below; review the combined change before publishing.

## Global constraints
- No manual room-code entry in the new primary flow. Choose 1–3 existing friends, accept/decline invitations, show presence, start with 2–4 present players.
- Preserve scoring, six-round gameplay, question localization, unrelated data and public payload privacy. Never expose answer correctness before reveal.
- Keep native Theme colors and existing portraits. Stable 2×2 score seats at 3–4 players, readable scores and truncated long names. Explicit Light/Dark preferences remain respected.
- No new dependencies. Respect account identity, friendship/block checks, busy state, host-only mutation and action rate limits. No automatically joining a game on receipt.
- Legacy create_room/join_room/start_room/leave_room remain compatible. New fields are additive.

## Shared protocol (binding for all implementations)

All outgoing snapshots use authenticated public profiles `{ id, name, avatar }` with `id` equal to stable clientId, not ephemeral playerId.

### Client messages
- Existing `create_room` accepts optional `friendIds: string[]` (1–3 selected stable friend IDs); normal name/avatar/category/presentationVersion remain supported. Validate the entire selection before creating/inviting.
- `invite_room { code, friendIds: string[] }`: host adds selected friends; joined + pending reserved seats cannot exceed four. No duplicates or self invite.
- `cancel_room_invite { code, invitationId }`: host revokes a pending invitation (for replacement).
- `accept_room_invite { invitationId, name, avatar, presentationVersion: 1 }`: invited authenticated recipient joins the room if pending, eligible and available. Never trust a client-supplied recipient or host identity.
- `decline_room_invite { invitationId }`: recipient declines idempotently.
- `room_invites_list`: ask for own currently pending incoming invitations, including after reconnect.
- `update_room { code, category }`: host changes the chosen quiz before start, after validating release/category rules; broadcasts to participants and updates invitation views.
- Existing `start_room { code }` starts with actual connected participants (2–4). Starting cancels outstanding invitations and notifies recipients; no late entry into a started match.

### Server messages
- Existing `room_created` / `room_update`: preserve existing fields (`code`, players with ephemeral player `id`, `isHost`, `canStart`) and add `categoryKey: string|null`, `maxPlayers: 4`, `invitations: RoomInvitation[]` visible only to actual room participants. Player records additionally include stable `clientId`. Invitations include accepted/declined/cancelled/unavailable states so the lobby can explain what happened.
- `room_invite { invitation: RoomInvitation }`: incoming invitation notification, including updates to that invitation; UI stores/replaces by ID, never auto-joins.
- `room_invites { invitations: RoomInvitation[] }`: recipient's pending incoming snapshot.
- `room_invite_error { code: string }`: actionable error for room invitation commands; sender remains in current stage. Codes: INVALID_SELECTION, NOT_FRIENDS, ROOM_FULL, ROOM_UNAVAILABLE, ALREADY_PLAYING, INVITE_UNAVAILABLE, HOST_ONLY, RATE_LIMITED. Existing legacy room error messages stay compatible.
- `RoomInvitation = { id: string, code: string, host: {id,name,avatar}, target: {id,name,avatar}, categoryKey: string|null, status: 'pending'|'accepted'|'declined'|'cancelled'|'expired'|'unavailable', createdAt: number, expiresAt: number }`.
- Room closure/expiry, host exit, unfriend/block, start and stale accept must invalidate invitations. A reconnect restores incoming pending invitations and an already joined room; invitees who disconnect from the lobby use existing room grace behavior.

## Task 1: Backend room invitations
**Ownership:** backend/server.js, new backend/room-invitations.js and focused test files; backend/social.js only if a small needed public helper is missing. Do not edit frontend or ios.
- [ ] Inspect existing room/session/auth/social helpers and existing room regression tests.
- [ ] Add failing tests for selection validation, receiver-only acceptance/decline, host-only mutation, friendship/block checks, max4/reserved seats, duplicate commands, expiry, start cancellation, reconnect and busy users.
- [ ] Implement invitation state as a focused module using injectable clock/identity callbacks; integrate existing lifecycle without duplicate room ownership.
- [ ] Exercise real WebSocket room flow with 3 and 4 clients and a fifth rejected, shared question identities and safe public fields.
- [ ] Run focused room/social tests and self-review; report changed files and exact results. No commit/push until root integrates.

## Task 2: Website party flow
**Ownership:** frontend/src and frontend styles/tests only.
- [ ] Add friend selection, search, max3, count-aware CTA, empty/error states; do not immediately create a room on opening the picker.
- [ ] Add incoming invitation UI with Rejoindre/Refuser; refresh snapshot after identify/reconnect, never hijack an active match.
- [ ] Replace primary code lobby with approved participant grid, joined and invitation states, host-only theme/edit/replacement and dynamic Lancer à N. Keep pending invites explicit when starting early.
- [ ] Keep score seats stable with 2×2 compact cards for3–4 players, long names truncated and response registered without premature correctness.
- [ ] Test real component actions and protocol messages, including2/3/4, pending cancel/replace, unavailable/empty, reconnect snapshots, keyboard and long text. Run production build.

## Task 3: Native iOS party flow
**Ownership:** ios/Sources, ios/Tests, ios/scripts and native fixtures only; no backend/frontend edits.
- [ ] Add additive Codable invitation models and socket state/message handling using shared protocol; request snapshots after identify/reconnect.
- [ ] Replace NativeRoomSheet create with friend selector and joined lobby; join mode shows incoming invitations instead of requiring a code.
- [ ] Expose entry from home/themes/messages using existing views; receiving an invitation offers explicit join/decline. Preserve theme context.
- [ ] Apply approved compact score grid, stable seats, long-name handling, readable question/timer and neutral answered states.
- [ ] Keep all strings French/English, existing assets, VoiceOver labels,44pt controls and Dynamic Type safe layout. Handle close/decline/host exit/reconnect without stuck sheets.
- [ ] Include already prepared default automatic appearance change from commit3b46848d by reproducing only NativeAppearance/test lines if absent. Root owns corresponding web default integration.
- [ ] Run native model/release tests and macOS CI; prepare capture fixtures for actual implemented screens if feasible. No fabricated device test claim.

## Task 4: Integration, review and release
**Ownership:** root orchestration, protocol/documentation, cross-layer tests, release workflow.
- [ ] Independently review all three diffs for spec compliance and code quality; fix critical findings before release.
- [ ] Full backend and frontend CI, native Swift tests and build, live isolated-account 2/3/4-player acceptance/start/exit checks.
- [ ] Publish server/site after passing checks. Prepare/upload native update and submit using existing authorized release workflow when validation passes; accurately distinguish uploaded/submitted/approved/public states.
- [ ] Report concrete result, remaining external Apple gates and no unverified 'zero errors' claim.

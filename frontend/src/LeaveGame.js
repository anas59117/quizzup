import React, { useEffect, useRef, useState } from 'react';
import { useI18n } from './i18n';
import './web-parity.css';

const GAMEPLAY = new Set(['round_intro', 'question', 'answer_ack', 'opponent_answered', 'round_result', 'game_end']);

export function createLeaveGameController({ send, onLeft, onChange = () => {}, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let state = { gameId: null, solo: false, pending: false, error: false };
  let attempt = null, timer = null, blocked = false, abandoned = null;
  const update = patch => { state = { ...state, ...patch }; onChange(state); };
  const stop = () => { if (timer !== null) clearTimer(timer); timer = null; };
  const failed = () => { stop(); update({ pending: false, error: true }); };
  return {
    state: () => state,
    request() {
      if (!state.gameId || state.pending) return false;
      if (!attempt || attempt.gameId !== state.gameId) attempt = {
        gameId: state.gameId,
        requestId: globalThis.crypto?.randomUUID?.() || `leave-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      };
      update({ pending: true, error: false });
      timer = setTimer(failed, 12000);
      if (!send({ type: 'leave', ...attempt })) { failed(); return false; }
      return true;
    },
    consume(data) {
      if (data.type === 'game_start' || data.type === 'game_reconnected') {
        if (data.gameId === abandoned) return true;
        if (state.pending && data.gameId === state.gameId) return true;
        if (data.gameId && data.gameId !== state.gameId) {
          stop(); attempt = null; blocked = false;
          update({ gameId: data.gameId, solo: Array.isArray(data.opponents) && data.opponents.length === 0, pending: false, error: false });
        }
      }
      if (data.type === 'left_game' || data.type === 'leave_failed') {
        if (!attempt || data.gameId !== attempt.gameId || data.requestId !== attempt.requestId) return true;
        if (data.type === 'leave_failed') failed();
        else {
          stop(); abandoned = attempt.gameId; attempt = null; blocked = true;
          update({ gameId: null, pending: false, error: false }); onLeft(data);
        }
        return true;
      }
      if (GAMEPLAY.has(data.type) && (state.pending || blocked)) return true;
      if (data.type === 'game_end') { stop(); attempt = null; blocked = true; update({ gameId: null, error: false }); }
      return false;
    },
    dispose: stop,
  };
}

export function useLeaveGame(options) {
  const callbacks = useRef(options); callbacks.current = options;
  const [state, setState] = useState({ gameId: null, solo: false, pending: false, error: false });
  const controller = useRef(null);
  if (!controller.current) controller.current = createLeaveGameController({
    send: message => callbacks.current.send(message),
    onLeft: message => callbacks.current.onLeft(message), onChange: setState,
  });
  useEffect(() => () => controller.current.dispose(), []);
  return { ...state, request: controller.current.request, consume: controller.current.consume,
    isPending: () => controller.current.state().pending };
}

export function LeaveGameButton({ onLeave, pending, error, solo }) {
  const { lang } = useI18n();
  const [open, setOpen] = useState(false);
  const dialog = useRef(null);
  const c = lang === 'fr' ? { leave: 'Quitter', title: 'Quitter cette partie ?', confirm: 'Quitter la partie', keep: 'Continuer à jouer',
    solo: 'Tu reviendras au choix des thèmes. Cette partie sera abandonnée.', duel: 'Tu reviendras au choix des thèmes. Quitter compte comme un forfait.',
    waiting: 'Sortie en cours…', error: 'Impossible de confirmer la sortie. Réessaie.' }
    : lang === 'es' ? { leave: 'Salir', title: '¿Salir de esta partida?', confirm: 'Salir de la partida', keep: 'Seguir jugando',
      solo: 'Volverás a los temas. Se abandonará esta partida.', duel: 'Volverás a los temas. Salir cuenta como una derrota por abandono.',
      waiting: 'Saliendo…', error: 'No se pudo confirmar la salida. Inténtalo de nuevo.' }
    : { leave: 'Leave', title: 'Leave this game?', confirm: 'Leave game', keep: 'Keep playing',
      solo: 'You will return to the topics. This game will be abandoned.', duel: 'You will return to the topics. Leaving counts as a forfeit.',
      waiting: 'Leaving…', error: 'We could not confirm leaving. Please retry.' };
  useEffect(() => {
    if (!dialog.current) return;
    if (open) { if (dialog.current.showModal) dialog.current.showModal(); else dialog.current.setAttribute('open', ''); }
    else if (dialog.current.close) dialog.current.close(); else dialog.current.removeAttribute('open');
  }, [open]);
  return <>
    <button type="button" className="ctrl-btn leave-game-button" onClick={() => setOpen(true)} disabled={pending} aria-label={c.confirm}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
      <span>{pending ? c.waiting : c.leave}</span>
    </button>
    <dialog ref={dialog} className="leave-game-dialog" aria-labelledby="leave-game-title" onCancel={event => { event.preventDefault(); if (!pending) setOpen(false); }}>
      <h2 id="leave-game-title">{c.title}</h2><p>{solo ? c.solo : c.duel}</p>
      {error && <p role="alert">{c.error}</p>}
      {pending && <p role="status">{c.waiting}</p>}
      <div className="leave-game-actions">
        <button type="button" onClick={() => setOpen(false)} disabled={pending}>{c.keep}</button>
        <button type="button" className="leave-game-confirm" onClick={onLeave} disabled={pending}>{pending ? c.waiting : c.confirm}</button>
      </div>
    </dialog>
  </>;
}

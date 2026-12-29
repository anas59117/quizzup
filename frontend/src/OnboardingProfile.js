// A local nickname is not a saved public identity. Finish onboarding only after
// the server confirms the same name through the normal profile-update protocol.
export function createOnboardingProfileController({ send, onSaved, onState,
  setTimer = setTimeout, clearTimer = clearTimeout, timeoutMs = 10000 }) {
  let current = null, timer = null;
  const clear = () => { if (timer !== null) clearTimer(timer); timer = null; current = null; };
  const fail = code => { clear(); onState({ pending: false, error: code }); };
  return {
    request(value, avatar) {
      if (current) return false;
      const name = String(value || '').replace(/\s+/g, ' ').trim();
      if (name.length < 2 || name.length > 20) { fail('INVALID_NAME'); return false; }
      const request = { name, avatar };
      current = request;
      onState({ pending: true, error: null });
      try {
        if (!send({ type: 'profile_update', name, avatar })) { fail('PROFILE_UNAVAILABLE'); return false; }
      } catch { fail('PROFILE_UNAVAILABLE'); return false; }
      timer = setTimer(() => { if (current === request) fail('PROFILE_UNAVAILABLE'); }, timeoutMs);
      return true;
    },
    consume(message) {
      if (!current) return;
      if (message.type === 'profile_update_failed') { fail(message.code || 'PROFILE_UNAVAILABLE'); return; }
      if (message.type !== 'profile_updated' || message.profile?.name !== current.name) return;
      clear();
      onState({ pending: false, error: null });
      onSaved(message.profile);
    },
    dispose: clear,
  };
}

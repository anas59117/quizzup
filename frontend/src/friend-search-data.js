export const initialFriendSearch = { query: '', requestId: null, players: [], loading: false, error: null, pending: {}, actionError: null };
export const normalizeFriendQuery = value => [...String(value || '').trim()].slice(0, 20).join('');
export function friendSearchReducer(state, action) {
  if (action.type === 'clear') return initialFriendSearch;
  if (action.type === 'prepare') return { ...state, query: action.query, requestId: null, players: [], loading: !!action.query, error: null, actionError: null };
  if (action.type === 'search') return { ...state, query: action.query, requestId: action.requestId, loading: true, error: null };
  if (action.type === 'friend_search_results' || action.type === 'friend_search_failed') {
    if (!state.requestId || state.requestId !== action.requestId || state.query !== action.query) return state;
    return { ...state, loading: false, error: action.type === 'friend_search_failed' ? action.code || 'unavailable' : null,
      players: action.type === 'friend_search_results' ? action.players || [] : [] };
  }
  if (action.type === 'sending') return { ...state, pending: { ...state.pending, [action.id]: true }, actionError: null };
  if (action.type === 'confirmed') {
    const pending = { ...state.pending }; delete pending[action.id];
    return { ...state, pending, actionError: null, players: state.players.map(player => player.id === action.id ? { ...player, relationship: action.relationship } : player) };
  }
  if (action.type === 'action_failed') {
    const pending = { ...state.pending }; if (action.id) delete pending[action.id];
    return { ...state, pending: action.id ? pending : {}, actionError: action.code || 'unavailable' };
  }
  return state;
}

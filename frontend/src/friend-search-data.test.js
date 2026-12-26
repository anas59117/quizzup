import {friendSearchReducer,initialFriendSearch,normalizeFriendQuery} from './friend-search-data';
test('search limits count Unicode characters and stale replies cannot replace the latest results',()=>{
 expect([...normalizeFriendQuery(' '+ '🦊'.repeat(21)+' ')]).toHaveLength(20);
 const state=friendSearchReducer(initialFriendSearch,{type:'search',query:'Sam',requestId:'latest'});
 expect(friendSearchReducer(state,{type:'friend_search_results',query:'Sam',requestId:'old',players:[{id:'wrong'}]})).toBe(state);
 const prepared=friendSearchReducer(state,{type:'prepare',query:'Cam'});
 expect(friendSearchReducer(prepared,{type:'friend_search_results',query:'Sam',requestId:'latest',players:[{id:'wrong'}]})).toBe(prepared);
});

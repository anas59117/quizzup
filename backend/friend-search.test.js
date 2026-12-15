const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quizzup-friend-search-'));
process.env.DATA_DIR = dir;
const profile = (name, extra = {}) => ({ name, avatar: 'robot', ...extra });
fs.writeFileSync(path.join(dir, 'social.json'), JSON.stringify({
  profiles: {
    self: profile('Eva'), exact: profile('ÉVA'), duplicate: profile('eva'),
    prefix: profile('Evan'), substring: profile('Super Eva'),
    hidden: profile('Eva hidden'), reverse: profile('Eva reverse'), deleted: profile('Eva ghost'),
    incomplete: profile('WebKnown', { onboarding: { version: 1, status: 'pending', profileComplete: false } }),
    short: profile('É'), broad: profile('Élodie'),
  }, friends: {}, requests: {},
}));
const social = require('./social');
const reports = require('./user-reports');
const deleted = require('./deleted-identities');
reports.blockUser('self', 'hidden'); reports.blockUser('reverse', 'self');
deleted.begin('deleted', ['deleted'], 'local-search-test-token');

test.after(async () => {
  await require('./json-writer').flushAllJsonWriters();
  assert.equal(path.dirname(dir), path.resolve(os.tmpdir()));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('nickname matching ignores case and accents, ranks exact then prefix then substring, and keeps duplicates', () => {
  const found = social.searchPlayers('self', '  EvA  ');
  assert.deepEqual(found.map(p => p.id), ['duplicate', 'exact', 'prefix', 'substring']);
  assert.equal(found[0].name, 'eva');
  assert.equal(found[1].name, 'ÉVA');
  assert.ok(found.every(p => p.online === false && p.relationship === 'none'));
  assert.ok(found.every(p => Object.keys(p).sort().join(',') === 'avatar,id,name,online,relationship'));
  assert.deepEqual(social.searchPlayers('self', 'eva'), social.searchPlayers('self', 'ÉVA'));
});

test('search excludes self, deleted identities, and blocks in both directions', () => {
  const ids = social.searchPlayers('self', 'eva').map(p => p.id);
  for (const id of ['self', 'hidden', 'reverse', 'deleted']) assert.ok(!ids.includes(id));
  assert.deepEqual(social.searchPlayers('missing-identity', 'eva'), []);
  assert.deepEqual(social.searchPlayers('deleted', 'eva'), []);
});

test('existing web nicknames remain findable independently of private onboarding state', () => {
  const found = social.searchPlayers('self', 'webknown');
  assert.deepEqual(found.map(p => p.id), ['incomplete']);
  assert.equal(found[0].name, 'WebKnown');
  assert.deepEqual(Object.keys(found[0]).sort(), ['avatar', 'id', 'name', 'online', 'relationship']);
});

test('a one-character nickname is findable by exact match without broad enumeration', () => {
  assert.deepEqual(social.searchPlayers('self', 'e').map(p => p.id), ['short']);
  assert.deepEqual(social.searchPlayers('self', 'É').map(p => p.id), ['short']);
  for (const value of ['', ' ', null, {}, ['eva'], 'a'.repeat(21)]) {
    assert.deepEqual(social.searchPlayers('self', value), []);
  }
  assert.deepEqual(social.searchPlayers('self', 'exact'), [], 'Internal account IDs are not searchable');
});

test('relationships show confirmed friendships and pending requests, including offline players', () => {
  social.sendRequest('self', 'exact');
  social.sendRequest('prefix', 'self');
  social.sendRequest('substring', 'self'); social.acceptRequest('self', 'substring');
  const byID = Object.fromEntries(social.searchPlayers('self', 'eva').map(p => [p.id, p]));
  assert.equal(byID.exact.relationship, 'outgoing');
  assert.equal(byID.prefix.relationship, 'incoming');
  assert.equal(byID.substring.relationship, 'friends');
  social.setOnline('exact', { readyState: 1 }, 'ÉVA', 'robot');
  assert.equal(social.searchPlayers('self', 'eva').find(p => p.id === 'exact').online, true);
});

test('results remain bounded and exact names win even after many prefix matches', () => {
  for (let i = 0; i < 70; i++) {
    const id = `bulk-${String(i).padStart(3, '0')}`;
    social.updateProfile(id, `Eva ${i}`, 'robot'); social.completeOnboardingProfile(id);
  }
  const found = social.searchPlayers('self', 'eva');
  assert.equal(found.length, 20);
  assert.deepEqual(found.slice(0, 2).map(p => p.id), ['duplicate', 'exact']);
  assert.deepEqual(found, social.searchPlayers('self', 'eva'), 'Stable ordering for duplicate names');
});

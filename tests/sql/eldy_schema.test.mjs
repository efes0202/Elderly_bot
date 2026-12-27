import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const DB = 'eldy_test';

function sql(query) {
  return execFileSync('sudo', ['-u', 'postgres', 'psql', '-d', DB, '-v', 'ON_ERROR_STOP=1', '-t', '-A', '-c', query], {
    encoding: 'utf8',
  }).trim();
}

function sqlJson(query) {
  const raw = sql(query);
  return raw ? JSON.parse(raw) : null;
}

const owner = 'owner_' + 'a'.repeat(32);
const family = 'family_' + 'b'.repeat(32);
const friend = 'friend_' + 'c'.repeat(32);

test('SQL bewaart berichten van twee schrijvers en beperkt vriendenlinks', () => {
  sql('truncate public.eldy_links, public.eldy_households, public.eldy_rate cascade');
  const state = {
    profile: { fullName: 'Jeanne Vermeulen', greeting: 'mevrouw Vermeulen', city: 'Berchem', familySeesMeds: true, familySeesAgenda: true },
    contacts: { family: { name: 'Els Vermeulen' } },
    medications: [{ id: 'med-1', name: 'Geheim medicijn', time: '08:00' }],
    friends: [{ id: 'fr-lea', name: 'Lea Peeters', status: 'incoming', phone: '0470' }],
    familyMessages: [{ id: 'm1', from: 'senior', text: 'hallo', at: '2026-01-01T10:00:00Z' }],
    friendMessages: [],
    requests: [{ id: 'req-1', kind: 'invite', friendId: 'fr-lea', status: 'klaargezet' }],
    calendar: [{ id: 'cal-1', title: 'Koffie', at: '2026-01-02T14:00:00Z' }],
    pendingApprovals: [{ id: 'ap1', title: 'Boodschappen', status: 'pending', amount: 50 }],
    feed: [],
  };
  const saved = sqlJson(`select public.eldy_owner_save('${owner}', $json$${JSON.stringify(state)}$json$::jsonb, 0)`);
  assert.equal(saved.revision, 1);

  const stale = {
    ...state,
    familyMessages: [{ id: 'm2', from: 'family', text: 'ik kom', at: '2026-01-01T10:05:00Z' }],
  };
  const merged = sqlJson(`select public.eldy_owner_save('${owner}', $json$${JSON.stringify(stale)}$json$::jsonb, 0)`);
  const texts = merged.state.familyMessages.map((m) => m.text).sort();
  assert.deepEqual(texts, ['hallo', 'ik kom']);

  sql(`select public.eldy_create_link('${owner}', '${family}', 'family', '', 'Familie')`);
  sql(`select public.eldy_create_link('${owner}', '${friend}', 'friend', 'fr-lea', 'Lea')`);

  const familyView = sqlJson(`select public.eldy_family_load('${family}')`);
  assert.equal(familyView.seniorName, 'Jeanne Vermeulen');
  assert.equal(familyView.medications[0].name, 'Geheim medicijn');

  const friendView = sqlJson(`select public.eldy_friend_load('${friend}')`);
  assert.equal(friendView.friend.name, 'Lea Peeters');
  assert.equal(friendView.medications, undefined);
  assert.equal(JSON.stringify(friendView).includes('Geheim'), false);
  assert.equal(JSON.stringify(friendView).includes('Els'), false);

  sql(`select public.eldy_friend_accept('${friend}')`);
  sql(`select public.eldy_friend_message('${friend}', 'Tot morgen')`);
  sql(`select public.eldy_friend_respond('${friend}', 'req-1', 'accepted')`);
  sql(`select public.eldy_family_message('${family}', 'Ik bel vanavond')`);

  const ownerView = sqlJson(`select public.eldy_owner_load('${owner}')`);
  assert.equal(ownerView.state.friends[0].status, 'accepted');
  assert.ok(ownerView.state.friendMessages.some((m) => m.text === 'Tot morgen'));
  assert.ok(ownerView.state.familyMessages.some((m) => m.text === 'Ik bel vanavond'));
  assert.equal(ownerView.state.requests[0].status, 'accepted');

  const links = sqlJson(`select public.eldy_list_links('${owner}')`);
  const friendLink = links.find((l) => l.role === 'friend');
  sql(`select public.eldy_revoke_link('${owner}', '${friendLink.id}')`);
  assert.throws(() => sql(`select public.eldy_friend_load('${friend}')`));

  const huge = { blob: 'x'.repeat(190000) };
  assert.throws(() => sql(`select public.eldy_owner_save('${owner}', $json$${JSON.stringify(huge)}$json$::jsonb, 1)`));
});

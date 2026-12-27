/** Voegt twee huishoudtoestanden samen zonder berichten te verliezen. */

function byId(list) {
  const map = new Map();
  for (const item of list || []) {
    if (item && item.id) map.set(item.id, item);
  }
  return map;
}

export function unionById(a, b) {
  const map = byId(a);
  for (const item of b || []) {
    if (!item || !item.id) continue;
    const prev = map.get(item.id);
    if (!prev) map.set(item.id, item);
    else map.set(item.id, { ...prev, ...item });
  }
  return [...map.values()].sort((x, y) => new Date(x.at || 0) - new Date(y.at || 0));
}

function mergeApprovals(remote, local) {
  const map = byId(remote);
  for (const item of local || []) {
    if (!item?.id) continue;
    const prev = map.get(item.id);
    if (!prev) map.set(item.id, item);
    else if (prev.status === 'pending' && item.status !== 'pending') map.set(item.id, { ...prev, ...item });
    else if (item.status === 'pending' && prev.status !== 'pending') map.set(item.id, prev);
    else map.set(item.id, { ...prev, ...item });
  }
  return [...map.values()];
}

function mergeFriends(remote, local) {
  const map = byId(remote);
  for (const friend of local || []) {
    if (!friend?.id) continue;
    const prev = map.get(friend.id);
    if (!prev) map.set(friend.id, friend);
    else {
      const status = prev.status === 'accepted' || friend.status === 'accepted' ? 'accepted' : friend.status || prev.status;
      map.set(friend.id, { ...prev, ...friend, status });
    }
  }
  return [...map.values()];
}

export function mergeHousehold(local, remote) {
  if (!remote || typeof remote !== 'object') return local;
  if (!local || typeof local !== 'object') return remote;
  const merged = { ...remote, ...local };
  merged.familyMessages = unionById(remote.familyMessages, local.familyMessages);
  merged.friendMessages = unionById(remote.friendMessages, local.friendMessages);
  merged.feed = unionById(remote.feed, local.feed);
  merged.friends = mergeFriends(remote.friends, local.friends);
  merged.pendingApprovals = mergeApprovals(remote.pendingApprovals, local.pendingApprovals);
  merged.calendar = unionById(remote.calendar, local.calendar).sort((a, b) => new Date(a.at) - new Date(b.at));
  merged.requests = unionById(remote.requests, local.requests);
  merged.view = local.view || remote.view;
  merged.conversation = local.conversation || remote.conversation;
  merged.pending = local.pending ?? remote.pending;
  merged.muted = local.muted;
  merged.emailDraft = local.emailDraft || remote.emailDraft;
  return merged;
}

export function familyProjection(state) {
  const p = state.profile || {};
  return {
    role: 'family',
    seniorName: p.fullName || '',
    greeting: p.greeting || '',
    city: p.city || '',
    familyName: state.contacts?.family?.name || '',
    familySeesMeds: !!p.familySeesMeds,
    familySeesAgenda: !!p.familySeesAgenda,
    familySeesSpending: !!p.familySeesSpending,
    medications: p.familySeesMeds ? state.medications || [] : [],
    medLog: p.familySeesMeds ? state.medLog || {} : {},
    calendar: p.familySeesAgenda ? state.calendar || [] : [],
    pendingApprovals: state.pendingApprovals || [],
    familyMessages: state.familyMessages || [],
    feed: (state.feed || []).slice(0, 30),
    requests: state.requests || [],
    monthSpent: p.familySeesSpending ? state.monthSpent || 0 : null,
    monthlyBudget: p.familySeesSpending ? p.monthlyBudget || 0 : null,
  };
}

export function friendProjection(state, friendId) {
  const friend = (state.friends || []).find((f) => f.id === friendId) || null;
  const invites = (state.requests || []).filter((r) => r.kind === 'invite' && r.friendId === friendId);
  return {
    role: 'friend',
    seniorName: state.profile?.greeting || state.profile?.fullName || 'de oudere',
    friend: friend
      ? { id: friend.id, name: friend.name, status: friend.status }
      : null,
    messages: (state.friendMessages || []).filter((m) => m.friendId === friendId),
    invites,
  };
}

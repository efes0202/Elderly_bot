import { applyOnboardingAnswers, atBrussels, createInitialState } from './engine.js';
import { sampleAnswers } from './onboarding.js';
import { TEST_INBOX } from './mail.js';

export function demoAnswers() {
  return {
    ...sampleAnswers(),
    fullName: 'Jeanne Vermeulen',
    greeting: 'mevrouw Vermeulen',
    age: '79',
    address: 'Dageraadplaats 4, 2600 Berchem',
    city: 'Berchem, Antwerpen',
    pharmacyMode: 'ja',
    pharmacyName: 'Apotheek Centrum',
    pharmacyPhone: '03 000 00 13',
    pharmacyAddress: 'Gitschotellei 40, 2600 Berchem',
    familyName: 'Els Vermeulen',
    familyRelation: 'dochter',
    familyPhone: '0470 00 00 21',
    emergencyName: 'Buurvrouw Hilde',
    emergencyRelation: 'buurvrouw',
    emergencyPhone: '0470 00 00 22',
    hairdresserName: 'Salon Mira',
    supermarketName: 'Buurtmarkt Berchem',
    handymanMode: 'ja',
    handymanName: 'Klusjesman Pol',
    handymanPhone: '0470 00 00 23',
    neighborName: 'Hilde',
    approverName: 'Els Vermeulen',
    hobbies: 'kaarten en wandelen',
  };
}

function withEmail(entry) {
  return entry ? { ...entry, email: TEST_INBOX } : entry;
}

export function startDemoPersona(now = new Date()) {
  let state = applyOnboardingAnswers(createInitialState(now), demoAnswers(), { complete: true, now });
  state.version = 5;
  state.requests = [];
  state.demoPersona = true;
  state.profile.demoPersona = true;
  state.trusted = (state.trusted || []).map(withEmail);
  state.trusted.push({
    id: 't-taxi',
    role: 'taxi',
    name: 'Taxi Berchem',
    phone: '03 000 00 40',
    address: 'Berchem',
    email: TEST_INBOX,
  });
  state.contacts.family = { ...state.contacts.family, email: TEST_INBOX };
  state.contacts.daughter = { ...state.contacts.daughter, email: TEST_INBOX };
  state.contacts.emergency = { ...state.contacts.emergency, email: TEST_INBOX };
  state.friends = [
    { id: 'fr-lea', name: 'Lea Peeters', phone: '0470 00 00 31', email: TEST_INBOX, status: 'accepted' },
    { id: 'fr-marc', name: 'Marc Willems', phone: '0470 00 00 32', email: TEST_INBOX, status: 'incoming' },
  ];
  state.friendMessages = [];
  state.familyMessages = [];
  state.calendar = [
    {
      id: 'cal-koffie',
      at: atBrussels(1, 14, 0, now),
      title: 'Koffie met Lea',
      who: 'Lea Peeters',
      kind: 'bezoek',
    },
    {
      id: 'cal-arts',
      at: atBrussels(3, 10, 30, now),
      title: 'Controle bij de huisarts',
      who: 'Dr. De Smet',
      kind: 'huisarts',
    },
  ];
  state.suggestion = { step: 'invite', eventId: 'cal-koffie' };
  const greet = state.profile.greeting;
  const hello = `Goeiedag, ${greet}. Morgen staat er koffie met Lea in uw agenda. Zal ik Lea uitnodigen?`;
  state.conversation = { status: 'suggest', userText: '', assistantText: hello, subtitle: hello, scan: null };
  state.pending = { kind: 'suggest-invite', friendId: 'fr-lea', eventId: 'cal-koffie' };
  state.feed = [
    {
      id: 'demo-start',
      at: now.toISOString(),
      kind: 'checkin',
      title: 'Testdemo gestart',
      detail: 'Fictief profiel van Jeanne Vermeulen. Alle contactmails gaan naar het gekozen testadres. Er is nog niets verzonden.',
    },
  ];
  return state;
}

export function ensureSocialState(state) {
  const next = { ...state };
  next.version = 5;
  next.requests = Array.isArray(next.requests) ? next.requests : [];
  next.friends = Array.isArray(next.friends) ? next.friends : [];
  next.friendMessages = Array.isArray(next.friendMessages) ? next.friendMessages : [];
  next.familyMessages = Array.isArray(next.familyMessages) ? next.familyMessages : [];
  next.trusted = (next.trusted || []).map((t) => ({ ...t, email: t.email || '' }));
  next.contacts = {
    ...next.contacts,
    family: { ...(next.contacts?.family || next.contacts?.daughter || {}), email: next.contacts?.family?.email || next.contacts?.daughter?.email || '' },
    daughter: { ...(next.contacts?.daughter || {}), email: next.contacts?.daughter?.email || '' },
    emergency: { ...(next.contacts?.emergency || {}), email: next.contacts?.emergency?.email || '' },
  };
  return next;
}

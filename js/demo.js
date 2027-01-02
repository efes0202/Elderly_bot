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
    gpName: 'Dr. Jan Janssens',
    gpPhone: '03 000 00 12',
    gpAddress: 'Statiestraat 18, 2600 Berchem',
    gpEmail: TEST_INBOX,
    pharmacyMode: 'ja',
    pharmacyName: 'Sofie Claes, Apotheek De Linde',
    pharmacyPhone: '03 000 00 13',
    pharmacyAddress: 'Gitschotellei 40, 2600 Berchem',
    pharmacyEmail: TEST_INBOX,
    familyName: 'Els Vermeulen',
    familyRelation: 'dochter',
    familyPhone: '0470 00 00 21',
    familyEmail: TEST_INBOX,
    emergencyName: 'Hilde Wouters',
    emergencyRelation: 'buurvrouw',
    emergencyPhone: '0470 00 00 22',
    emergencyEmail: TEST_INBOX,
    hairdresserName: 'Mira Claes',
    hairdresserPhone: '03 000 00 14',
    hairdresserEmail: TEST_INBOX,
    supermarketName: 'Wim Jacobs, Buurtmarkt Berchem',
    supermarketPhone: '03 000 00 15',
    supermarketEmail: TEST_INBOX,
    handymanMode: 'ja',
    handymanName: 'Pol Vermeiren',
    handymanPhone: '0470 00 00 23',
    neighborMode: 'ja',
    neighborName: 'Hilde Wouters',
    neighborPhone: '0470 00 00 22',
    neighborEmail: TEST_INBOX,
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
    name: 'Dirk Maes, Taxi Berchem',
    phone: '03 000 00 40',
    address: 'Berchem',
    email: TEST_INBOX,
  });
  state.trusted.push({
    id: 't-thuiszorg',
    role: 'thuiszorg',
    name: 'Anja Wouters',
    phone: '0470 00 00 24',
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
      title: 'Markt met Lea Peeters',
      who: 'Lea Peeters',
      kind: 'uitstap',
    },
    {
      id: 'cal-arts',
      at: atBrussels(3, 10, 30, now),
      title: 'Controle bij Dr. Jan Janssens',
      who: 'Dr. Jan Janssens',
      kind: 'huisarts',
    },
    {
      id: 'cal-zorg',
      at: atBrussels(2, 9, 0, now),
      title: 'Thuiszorg door Anja Wouters',
      who: 'Anja Wouters',
      kind: 'thuiszorg',
    },
  ];
  state.suggestion = { step: 'taxi', eventId: 'cal-koffie' };
  const hello = 'Morgen om 14:00 gaat u met Lea Peeters naar de markt. Zal ik een taxi regelen, heen en terug?';
  state.conversation = { status: 'suggest', userText: '', assistantText: hello, subtitle: hello, scan: null };
  state.pending = { kind: 'suggest-taxi', eventId: 'cal-koffie' };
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
  if (next.demoPersona || next.profile?.demoPersona) {
    next.trusted = (next.trusted || []).map((t) => {
      if (t.role === 'huisarts') return { ...t, name: 'Dr. Jan Janssens', email: t.email || TEST_INBOX };
      if (/^dr\.?\s*f$/i.test(String(t.name || '').trim()) || t.name === 'Dr. De Smet') {
        return { ...t, name: 'Dr. Jan Janssens', email: t.email || TEST_INBOX };
      }
      return { ...t, email: t.email || TEST_INBOX };
    });
    if (!next.trusted.some((t) => t.role === 'taxi')) {
      next.trusted.push({ id: 't-taxi', role: 'taxi', name: 'Dirk Maes, Taxi Berchem', phone: '03 000 00 40', address: 'Berchem', email: TEST_INBOX });
    }
    if (!next.trusted.some((t) => t.role === 'thuiszorg')) {
      next.trusted.push({ id: 't-thuiszorg', role: 'thuiszorg', name: 'Anja Wouters', phone: '0470 00 00 24', address: 'Berchem', email: TEST_INBOX });
    }
    next.contacts.family = { ...next.contacts.family, email: next.contacts.family.email || TEST_INBOX };
    next.contacts.daughter = { ...next.contacts.daughter, email: next.contacts.daughter.email || TEST_INBOX };
    next.contacts.emergency = { ...next.contacts.emergency, email: next.contacts.emergency.email || TEST_INBOX };
    next.friends = (next.friends || []).map((f) => ({ ...f, email: f.email || TEST_INBOX }));
    next.calendar = (next.calendar || []).map((e) => ({
      ...e,
      who: e.who === 'Dr. De Smet' || /^dr\.?\s*f$/i.test(String(e.who || '')) ? 'Dr. Jan Janssens' : e.who,
      title: String(e.title || '')
        .replace('Dr. De Smet', 'Dr. Jan Janssens')
        .replace('Koffie met Lea Peeters', 'Markt met Lea Peeters')
        .replace('Koffie met Lea', 'Markt met Lea Peeters'),
    }));
    const oldHello = 'Morgen om 14:00 komt Lea Peeters op de koffie. Zal ik een taxi regelen, heen en terug?';
    const newHello = 'Morgen om 14:00 gaat u met Lea Peeters naar de markt. Zal ik een taxi regelen, heen en terug?';
    if (next.conversation && (next.conversation.subtitle === oldHello || next.conversation.assistantText === oldHello)) {
      next.conversation = {
        ...next.conversation,
        subtitle: next.conversation.subtitle === oldHello ? newHello : next.conversation.subtitle,
        assistantText: next.conversation.assistantText === oldHello ? newHello : next.conversation.assistantText,
      };
    }
  }
  return next;
}

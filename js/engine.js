/** Deterministische demo-engine — geen AI-tokens, geen netwerk. */

import { isEmergencyUtterance } from './emergency.js';

export const STORAGE_KEY = 'elderly_bot_demo_v1';

export const GROCERY_CATALOG = [
  { keys: ['brood'], label: 'Brood', price: 2.4 },
  { keys: ['halfvolle melk', 'melk'], label: 'Halfvolle melk', price: 1.15 },
  { keys: ['aardbeien'], label: 'Aardbeien', price: 3.5 },
  { keys: ['eieren'], label: 'Eieren', price: 3.2 },
  { keys: ['yoghurt'], label: 'Yoghurt', price: 2.1 },
  { keys: ['kaas'], label: 'Kaas', price: 4.8 },
  { keys: ['kipfilet', 'kip'], label: 'Kipfilet', price: 7.9 },
  { keys: ['wasmiddel'], label: 'Wasmiddel', price: 8.5 },
  { keys: ['koffie'], label: 'Koffie', price: 6.4 },
  { keys: ['fruitsap', 'sap'], label: 'Fruitsap', price: 2.6 },
  { keys: ['boter'], label: 'Boter', price: 2.9 },
  { keys: ['hesp', 'ham'], label: 'Hesp', price: 3.7 },
  { keys: ['toiletpapier'], label: 'Toiletpapier', price: 5.5 },
  { keys: ['water'], label: 'Water (6 flessen)', price: 4.2 },
];

export const LARGE_BASKET_LABELS = [
  'Brood',
  'Halfvolle melk',
  'Aardbeien',
  'Kipfilet',
  'Kaas',
  'Wasmiddel',
  'Koffie',
  'Toiletpapier',
  'Water (6 flessen)',
  'Hesp',
  'Boter',
  'Eieren',
];

export function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}\s€.,-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function euro(amount) {
  const n = Number(amount) || 0;
  return '€ ' + n.toFixed(2).replace('.', ',');
}

export function todayKey(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Brussels',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function formatWhen(iso, opts = {}) {
  const d = new Date(iso);
  return new Intl.DateTimeFormat('nl-BE', {
    timeZone: 'Europe/Brussels',
    weekday: opts.weekday ?? 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatTime(iso) {
  return new Intl.DateTimeFormat('nl-BE', {
    timeZone: 'Europe/Brussels',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

function brusselsParts(d = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Brussels',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  });
  const parts = Object.fromEntries(fmt.formatToParts(d).map((p) => [p.type, p.value]));
  return parts;
}

export function atBrussels(daysFromToday, hour, minute, now = new Date()) {
  const p = brusselsParts(now);
  const base = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day) + daysFromToday, hour - 1, minute);
  // Europe/Brussels is UTC+1 in winter, UTC+2 in summer. Compute offset from a known instant.
  const probe = new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), 12, 0));
  const localHour = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Brussels', hour: '2-digit', hourCycle: 'h23' }).format(probe)
  );
  const offset = localHour - 12;
  return new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day) + daysFromToday, hour - offset, minute)).toISOString();
}

export function greetingName(state) {
  return state?.profile?.greeting || 'mevrouw Peeters';
}

export function trustedByRole(state, role) {
  return (state?.trusted || []).find((t) => t.role === role) || null;
}

export function catalogItem(label) {
  return GROCERY_CATALOG.find((g) => g.label === label) || { label, price: 2.5, keys: [normalize(label)] };
}

export function parseGroceryItems(text) {
  const n = normalize(text);
  const found = [];
  const seen = new Set();
  for (const item of GROCERY_CATALOG) {
    if (item.keys.some((k) => n.includes(normalize(k))) && !seen.has(item.label)) {
      seen.add(item.label);
      found.push({ label: item.label, price: item.price });
    }
  }
  return found;
}

export function todaysGroceries(state, now = new Date()) {
  const day = todayKey(now);
  return (state.groceries || []).filter((g) => g.date === day);
}

export function findDuplicateItems(state, items, now = new Date()) {
  const have = new Set(todaysGroceries(state, now).map((g) => g.label));
  return items.filter((i) => have.has(i.label));
}

export function basketTotal(items) {
  return Math.round(items.reduce((s, i) => s + (Number(i.price) || 0), 0) * 100) / 100;
}

export function needsFamilyApproval(amount, threshold, isNewProvider = false) {
  if (isNewProvider) return true;
  return Number(amount) > Number(threshold);
}

export function sofieVisit(state) {
  const visits = (state.calendar || [])
    .filter((e) => /sofie/i.test(e.title) || /sofie/i.test(e.who || ''))
    .sort((a, b) => new Date(a.at) - new Date(b.at));
  const upcoming = visits.find((e) => new Date(e.at).getTime() >= Date.now() - 60 * 60 * 1000) || visits[0];
  return upcoming || null;
}

export function sofieVisitAnswer(state) {
  const name = greetingName(state);
  const visit = sofieVisit(state);
  if (!visit) {
    return `Ik zie nog geen bezoek van Sofie in de agenda, ${name}.`;
  }
  const when = formatWhen(visit.at);
  return `Sofie komt ${when} langs, ${name}.`;
}

export function questionKey(text) {
  const n = normalize(text);
  if (n.includes('sofie') && (n.includes('wanneer') || n.includes('langs') || n.includes('komt'))) {
    return 'sofie-visit';
  }
  return n;
}

export function recordRepeatedQuestion(state, key, now = new Date()) {
  const counts = { ...(state.repeatedQuestions || {}) };
  counts[key] = (counts[key] || 0) + 1;
  const next = {
    ...state,
    repeatedQuestions: counts,
  };
  if (counts[key] >= 2) {
    next.feed = [
      {
        id: 'mem-' + now.getTime() + '-' + counts[key],
        at: now.toISOString(),
        kind: 'geheugen',
        title: 'Dagelijkse geheugensteun',
        detail: `Dezelfde vraag werd ${counts[key]} keer gesteld. Warm en geduldig beantwoord. Dit is geen medische of dementiediagnose.`,
      },
      ...(state.feed || []),
    ];
  }
  return { state: next, count: counts[key] };
}

function uid(prefix, now = new Date()) {
  return prefix + '-' + now.getTime() + '-' + Math.random().toString(16).slice(2, 7);
}

function addFeed(state, item, now = new Date()) {
  return [{ id: item.id || uid('f', now), at: item.at || now.toISOString(), ...item }, ...(state.feed || [])];
}

export function createInitialState(now = new Date()) {
  const day = todayKey(now);
  const sofieAt = atBrussels(1, 14, 0, now);
  const medAt = atBrussels(0, 8, 0, now);
  const gpAt = atBrussels(4, 10, 30, now);
  return {
    version: 1,
    view: 'senior',
    muted: false,
    volume: 0.9,
    calmSpeech: true,
    profile: {
      fullName: 'Maria Peeters',
      greeting: 'mevrouw Peeters',
      age: 81,
      city: 'Berchem, Antwerpen',
      address: 'Gitschotellei 12, 2600 Berchem',
      speechRate: 'rustig',
      approvalThreshold: 40,
      monthlyBudget: 250,
      medicationReminderTime: '08:00',
      appointmentReminderTime: '09:00',
      linked: true,
    },
    trusted: [
      { id: 't-kapper', role: 'kapper', name: 'Salon Lut', address: 'Driekoningenstraat 8, 2600 Berchem', phone: '03 000 00 01' },
      { id: 't-huisarts', role: 'huisarts', name: 'Dr. De Smet', address: 'Statiestraat 21, 2600 Berchem', phone: '03 000 00 02' },
      { id: 't-apotheek', role: 'apotheek', name: 'Apotheek Groenplaats', address: 'Groenplaats 4, 2000 Antwerpen', phone: '03 000 00 03' },
      { id: 't-markt', role: 'supermarkt', name: 'Colruyt Collect&Go Berchem', address: 'Fruithoflaan 15, 2600 Berchem', phone: '03 000 00 04' },
      { id: 't-klus', role: 'klusjesman', name: 'Klusjesman Marc', address: 'Berchem', phone: '03 000 00 05' },
    ],
    contacts: {
      daughter: { name: 'Sofie Peeters', relation: 'dochter', phone: '0470 00 00 01', address: 'Antwerpen' },
      emergency: { name: 'Buurvrouw Rita Vermeulen', relation: 'vast noodcontact', phone: '0470 00 00 02', address: 'Berchem' },
    },
    groceries: [],
    groceryDay: day,
    calendar: [
      {
        id: 'cal-med',
        at: medAt,
        title: 'Medicatie innemen',
        who: 'Herinnering',
        kind: 'medicatie',
      },
      {
        id: 'cal-sofie',
        at: sofieAt,
        title: 'Sofie komt langs',
        who: 'Sofie Peeters',
        kind: 'bezoek',
      },
      {
        id: 'cal-gp',
        at: gpAt,
        title: 'Controle bij Dr. De Smet',
        who: 'Dr. De Smet',
        kind: 'huisarts',
      },
    ],
    feed: [
      {
        id: 'seed-checkin',
        at: atBrussels(0, 8, 5, now),
        kind: 'checkin',
        title: 'Ochtendcheck-in',
        detail: 'Maria heeft de medicatieherinnering van 08:00 gezien. Alles rustig.',
      },
      {
        id: 'seed-remind',
        at: atBrussels(0, 9, 0, now),
        kind: 'herinnering',
        title: 'Herinnering afspraken',
        detail: 'Vandaag geen externe afspraak. Morgen komt Sofie langs om 14:00.',
      },
    ],
    pendingApprovals: [
      {
        id: 'appr-groc-64',
        type: 'boodschappen',
        title: 'Grote boodschappenmand Collect&Go Berchem',
        amount: 64,
        reason: 'Boven de goedkeuringsdrempel van € 40',
        status: 'pending',
        isNewProvider: false,
        items: LARGE_BASKET_LABELS.map((label) => catalogItem(label)),
      },
      {
        id: 'appr-loodgieter',
        type: 'klus',
        title: 'Aanvraag nieuwe loodgieter (niet de vaste klusjesman)',
        amount: 85,
        reason: 'Nieuwe aanbieder — altijd goedkeuring van familie nodig',
        status: 'pending',
        isNewProvider: true,
      },
    ],
    monthSpent: 86.4,
    pending: null,
    conversation: {
      status: 'idle',
      userText: '',
      assistantText: 'Goeiedag, mevrouw Peeters. Druk op de grote knop en zeg wat ik voor u kan regelen.',
      subtitle: 'Goeiedag, mevrouw Peeters. Druk op de grote knop en zeg wat ik voor u kan regelen.',
      scan: null,
    },
    lastEmergencyAt: null,
    repeatedQuestions: {},
  };
}

export function applyLeefprofiel(state, patch) {
  const next = structuredClone(state);
  if (patch.profile) next.profile = { ...next.profile, ...patch.profile };
  if (patch.trusted) next.trusted = patch.trusted;
  if (patch.contacts) next.contacts = { ...next.contacts, ...patch.contacts };
  if (typeof patch.calmSpeech === 'boolean') next.calmSpeech = patch.calmSpeech;
  next.profile.linked = true;
  const greet = greetingName(next);
  if (next.conversation?.status === 'idle') {
    const hello = `Goeiedag, ${greet}. Druk op de grote knop en zeg wat ik voor u kan regelen.`;
    next.conversation = { ...next.conversation, assistantText: hello, subtitle: hello };
  }
  return next;
}

export function setApprovalDecision(state, id, decision, now = new Date()) {
  const next = structuredClone(state);
  const item = next.pendingApprovals.find((p) => p.id === id);
  if (!item || item.status !== 'pending') return next;
  item.status = decision === 'approve' ? 'approved' : 'rejected';
  item.decidedAt = now.toISOString();
  if (decision === 'approve') {
    next.monthSpent = Math.round((Number(next.monthSpent) + Number(item.amount || 0)) * 100) / 100;
    if (item.type === 'boodschappen' && Array.isArray(item.items)) {
      const day = todayKey(now);
      for (const it of item.items) {
        next.groceries.push({ label: it.label, price: it.price, date: day, approved: true });
      }
    }
  }
  next.feed = addFeed(
    next,
    {
      kind: decision === 'approve' ? 'goedkeuring' : 'weigering',
      title: decision === 'approve' ? 'Familie keurde goed' : 'Familie weigerde',
      detail: `${item.title} (${euro(item.amount)}). Geen automatische betaling door de AI.`,
    },
    now
  );
  return next;
}

export function upsertCalendarEvent(state, event, now = new Date()) {
  const next = structuredClone(state);
  if (event.id) {
    const idx = next.calendar.findIndex((e) => e.id === event.id);
    if (idx >= 0) next.calendar[idx] = { ...next.calendar[idx], ...event };
    else next.calendar.push({ ...event, id: event.id });
  } else {
    next.calendar.push({
      id: uid('cal', now),
      kind: event.kind || 'afspraak',
      who: event.who || '',
      title: event.title,
      at: event.at,
    });
  }
  next.calendar.sort((a, b) => new Date(a.at) - new Date(b.at));
  next.feed = addFeed(
    next,
    {
      kind: 'agenda',
      title: 'Gedeelde agenda bijgewerkt',
      detail: `${event.title} — zichtbaar voor Maria en de spraakassistent.`,
    },
    now
  );
  return next;
}

function conversation(state, fields) {
  return {
    ...state,
    conversation: {
      ...state.conversation,
      ...fields,
    },
  };
}

function groceryConfirmText(state, items, total) {
  const shop = trustedByRole(state, 'supermarkt')?.name || 'de vaste supermarkt';
  const list = items.map((i) => i.label.toLowerCase()).join(', ');
  return `Ik zet ${list} klaar bij ${shop}. Samen ongeveer ${euro(total)}. Mag ik dat op uw lijstje zetten?`;
}

function duplicateText(state, dups) {
  const name = greetingName(state);
  const labels = dups.map((d) => d.label.toLowerCase());
  const spoken = labels.map((l) => (l === 'halfvolle melk' ? 'melk' : l));
  let joined;
  if (spoken.length === 1) joined = spoken[0].charAt(0).toUpperCase() + spoken[0].slice(1);
  else if (spoken.length === 2) joined = spoken[0].charAt(0).toUpperCase() + spoken[0].slice(1) + ' en ' + spoken[1];
  else joined = spoken.slice(0, -1).join(', ') + ' en ' + spoken[spoken.length - 1];
  const verb = spoken.length === 1 ? 'staat' : 'staan';
  return `${joined} ${verb} vanochtend al op uw lijstje, ${name} — wilt u extra toevoegen of is dit genoeg?`;
}

export function startScenario(state, scenarioId, now = new Date()) {
  if (state.pending) {
    return conversation(state, {
      status: 'confirm',
      assistantText: 'Eerst even deze vraag afronden met Ja of Nee, alstublieft.',
      subtitle: 'Eerst even deze vraag afronden met Ja of Nee, alstublieft.',
    });
  }
  if (scenarioId === 'brief') {
    const last = state.conversation?.scan?.kind;
    if (last === 'sms') {
      return interpretUtterance(state, 'Kunt u deze factuur van de elektriciteit uitleggen?', now);
    }
    return interpretUtterance(state, 'Ik heb een sms over een pakket gekregen', now);
  }
  if (scenarioId === 'factuur') {
    return interpretUtterance(state, 'Kunt u deze factuur van de elektriciteit uitleggen?', now);
  }
  if (scenarioId === 'boodschappen') {
    const today = todaysGroceries(state, now);
    const hasBread = today.some((g) => g.label === 'Brood');
    const hasMilk = today.some((g) => g.label === 'Halfvolle melk');
    if (hasBread && hasMilk) {
      return interpretUtterance(state, 'Ik wil brood en halfvolle melk', now);
    }
    return interpretUtterance(state, 'Ik wil brood, halfvolle melk en aardbeien', now);
  }
  if (scenarioId === 'grote-boodschappen') {
    return interpretUtterance(state, 'Ik wil een grote boodschappenlijst klaarzetten', now);
  }
  if (scenarioId === 'afspraak') {
    const last = state.conversation?.userText || '';
    if (/kapper/i.test(last) && !state.pending) {
      return interpretUtterance(state, 'Wat staat er vandaag op mijn planning?', now);
    }
    return interpretUtterance(state, 'Ik wil naar de kapper', now);
  }
  if (scenarioId === 'planning') {
    return interpretUtterance(state, 'Wat staat er vandaag op mijn planning?', now);
  }
  if (scenarioId === 'vergeten') {
    return interpretUtterance(state, 'Wanneer komt Sofie langs?', now);
  }
  return state;
}

export function interpretUtterance(state, text, now = new Date()) {
  const raw = String(text || '').trim();
  const n = normalize(raw);
  let next = conversation(structuredClone(state), {
    userText: raw,
    status: 'speaking',
    scan: null,
  });

  if (!n) {
    return conversation(next, {
      status: 'idle',
      assistantText: `Ik heb u niet goed verstaan, ${greetingName(next)}. Zeg het gerust nog eens.`,
      subtitle: `Ik heb u niet goed verstaan, ${greetingName(next)}. Zeg het gerust nog eens.`,
    });
  }

  if (isEmergencyUtterance(raw)) {
    return {
      ...next,
      conversation: {
        ...next.conversation,
        status: 'emergency',
        assistantText: 'Dit is een noodgeval. Gebruik de rode knop onderaan: Bel 112.',
        subtitle: 'Dit is een noodgeval. Gebruik de rode knop onderaan: Bel 112.',
      },
      openEmergency: true,
    };
  }

  if (next.pending) {
    if (/^(ja|jawel|doe maar|goed|oké|oke)\b/.test(n) || n === 'ja') {
      return confirmPending(next, true, now);
    }
    if (/^(nee|neen|niet|liever niet)\b/.test(n) || n === 'nee') {
      return confirmPending(next, false, now);
    }
    return conversation(next, {
      status: 'confirm',
      assistantText: 'Zeg of druk Ja of Nee, alstublieft. Dan weet ik of ik het mag klaarzetten.',
      subtitle: 'Zeg of druk Ja of Nee, alstublieft. Dan weet ik of ik het mag klaarzetten.',
    });
  }

  // Vergeetachtigheid — altijd hetzelfde warme antwoord
  if (questionKey(raw) === 'sofie-visit' || (n.includes('sofie') && n.includes('wanneer'))) {
    const answered = sofieVisitAnswer(next);
    const rec = recordRepeatedQuestion(next, 'sofie-visit', now);
    return conversation(rec.state, {
      status: 'answered',
      assistantText: answered,
      subtitle: answered,
      scan: null,
    });
  }

  // Phishing SMS
  if (
    n.includes('pakket') ||
    n.includes('sms') ||
    n.includes('2,95') ||
    n.includes('2.95') ||
    n.includes('phishing') ||
    n.includes('verdacht')
  ) {
    const reply =
      `Dit is phishing, ${greetingName(next)}. Een echt pakjesbedrijf vraagt u nooit via sms om € 2,95 te betalen. ` +
      `Klik niet op de link. U bent veilig. Zal ik dit aan Sofie laten weten?`;
    return {
      ...conversation(next, {
        status: 'confirm',
        assistantText: reply,
        subtitle: reply,
        scan: {
          kind: 'sms',
          title: 'Gesimuleerde sms',
          body: 'Uw pakket staat vast, betaal €2,95 via deze link om de levering te hervatten.',
        },
      }),
      pending: { kind: 'notify-family', topic: 'phishing', summary: 'Verdachte pakket-sms uitgelegd als phishing.' },
    };
  }

  // Echte factuur
  if (n.includes('factuur') || n.includes('elektriciteit') || n.includes('fluvius') || n.includes('rekening')) {
    const reply =
      `Dit is een gewone factuur van Fluvius voor elektriciteit, ${greetingName(next)}. ` +
      `Het bedrag is € 62,40 en de vervaldag is over twee weken. Dit is geen phishing. Zal ik Sofie een seintje geven?`;
    return {
      ...conversation(next, {
        status: 'confirm',
        assistantText: reply,
        subtitle: reply,
        scan: {
          kind: 'factuur',
          title: 'Factuur Fluvius',
          body: 'Afrekening elektriciteit — € 62,40 — gestructureerde mededeling +++123/4567/89012+++. Te betalen via uw vertrouwde bankapp of overschrijving.',
        },
      }),
      pending: { kind: 'notify-family', topic: 'factuur', summary: 'Echte Fluvius-factuur uitgelegd als veilig.' },
    };
  }

  // Grote boodschappenlijst (> drempel)
  if (n.includes('grote boodschap') || n.includes('grote lijst')) {
    const items = LARGE_BASKET_LABELS.map((label) => catalogItem(label));
    const total = 64;
    const reply = groceryConfirmText(next, items, total);
    return {
      ...conversation(next, { status: 'confirm', assistantText: reply, subtitle: reply }),
      pending: { kind: 'grocery', items, total, extra: false },
    };
  }

  // Boodschappen
  const groceryCue =
    n.includes('boodschap') ||
    n.includes('lijst') ||
    parseGroceryItems(raw).length > 0 ||
    n.includes('collect');
  if (groceryCue) {
    let items = parseGroceryItems(raw);
    if (!items.length) {
      items = ['Brood', 'Halfvolle melk', 'Aardbeien'].map((label) => catalogItem(label));
    }
    const dups = findDuplicateItems(next, items, now);
    if (dups.length) {
      const reply = duplicateText(next, dups);
      return {
        ...conversation(next, { status: 'confirm', assistantText: reply, subtitle: reply }),
        pending: { kind: 'grocery-dup', items, dups, total: basketTotal(items) },
      };
    }
    const total = basketTotal(items);
    const reply = groceryConfirmText(next, items, total);
    return {
      ...conversation(next, { status: 'confirm', assistantText: reply, subtitle: reply }),
      pending: { kind: 'grocery', items, total, extra: false },
    };
  }

  // Kapper / afspraak
  if (n.includes('kapper') || n.includes('salon') || (n.includes('afspraak') && n.includes('knip'))) {
    const kapper = trustedByRole(next, 'kapper');
    const salon = kapper?.name || 'uw kapper';
    const reply = `Zal ik een afspraak maken bij ${salon} op dinsdag om 10 uur, ${greetingName(next)}?`;
    return {
      ...conversation(next, { status: 'confirm', assistantText: reply, subtitle: reply }),
      pending: { kind: 'hairdresser', salon, at: atBrussels(nextWeekdayOffset(2, now), 10, 0, now) },
    };
  }

  // Planning / medicatie
  if (n.includes('planning') || n.includes('vandaag') || n.includes('medicatie') || n.includes('pil') || n.includes('agenda')) {
    const day = todayKey(now);
    const todays = (next.calendar || []).filter((e) => todayKey(new Date(e.at)) === day);
    const medTime = next.profile.medicationReminderTime || '08:00';
    let reply;
    if (!todays.length) {
      reply = `Vandaag staat er niets extra in de agenda, ${greetingName(next)}. Vergeet uw medicatie niet rond ${medTime}.`;
    } else {
      const bits = todays.map((e) => `${e.title} om ${formatTime(e.at)}`);
      reply = `Vandaag: ${bits.join('; ')}. Uw medicatie neemt u rond ${medTime}, ${greetingName(next)}.`;
    }
    return conversation(next, { status: 'answered', assistantText: reply, subtitle: reply });
  }

  const fallback = `Dat kan ik in deze demo nog niet klaarzetten, ${greetingName(next)}. Probeer gerust: een brief of factuur, boodschappen, een afspraak, of vragen wanneer Sofie langskomt.`;
  return conversation(next, { status: 'answered', assistantText: fallback, subtitle: fallback });
}

function nextWeekdayOffset(target /* 0=zo ... 2=di */, now = new Date()) {
  const wd = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Brussels', weekday: 'short' }).format(now);
  const map = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const cur = map[wd] ?? 5;
  let delta = (target - cur + 7) % 7;
  if (delta === 0) delta = 7;
  return delta;
}

function placeGroceries(state, items, now) {
  const next = structuredClone(state);
  const day = todayKey(now);
  for (const it of items) {
    next.groceries.push({ label: it.label, price: it.price, date: day });
  }
  return next;
}

export function confirmPending(state, yes, now = new Date()) {
  const pending = state.pending;
  if (!pending) return state;
  let next = structuredClone(state);
  const name = greetingName(next);
  next.pending = null;

  if (!yes) {
    const reply =
      pending.kind === 'grocery-dup'
        ? `Goed, ${name}. Het lijstje blijft zoals het is.`
        : `Goed, ${name}. Ik zet niets klaar.`;
    return conversation(next, { status: 'answered', assistantText: reply, subtitle: reply, scan: next.conversation.scan });
  }

  if (pending.kind === 'notify-family') {
    next.feed = addFeed(
      next,
      {
        kind: pending.topic === 'phishing' ? 'phishing' : 'factuur',
        title: pending.topic === 'phishing' ? 'Verdachte sms uitgelegd' : 'Factuur uitgelegd',
        detail: pending.summary + ' Maria kreeg uitleg in klare taal.',
      },
      now
    );
    const reply =
      pending.topic === 'phishing'
        ? `Ik heb het aan Sofie laten weten, ${name}. U hoeft niets te betalen.`
        : `Ik heb Sofie verwittigd over de factuur, ${name}. Alles in orde.`;
    return conversation(next, { status: 'answered', assistantText: reply, subtitle: reply, scan: next.conversation.scan });
  }

  if (pending.kind === 'grocery-dup') {
    // Ja = extra toevoegen
    return confirmPending(
      {
        ...next,
        pending: { kind: 'grocery', items: pending.items, total: pending.total, extra: true },
      },
      true,
      now
    );
  }

  if (pending.kind === 'grocery') {
    const shop = trustedByRole(next, 'supermarkt')?.name || 'de vaste supermarkt';
    const total = pending.total ?? basketTotal(pending.items);
    const threshold = Number(next.profile.approvalThreshold) || 40;
    next = placeGroceries(next, pending.items, now);
    const needs = needsFamilyApproval(total, threshold, false);
    if (needs) {
      next.pendingApprovals = [
        {
          id: uid('appr-groc', now),
          type: 'boodschappen',
          title: `Boodschappenmand ${shop}`,
          amount: total,
          reason: `Boven de goedkeuringsdrempel van ${euro(threshold)}`,
          status: 'pending',
          isNewProvider: false,
          items: pending.items,
        },
        ...next.pendingApprovals,
      ];
      next.feed = addFeed(
        next,
        {
          kind: 'goedkeuring-wacht',
          title: 'Boodschappen wachten op Sofie',
          detail: `${pending.items.map((i) => i.label).join(', ')} — ${euro(total)}. Geen automatische betaling.`,
        },
        now
      );
      const reply = `Ik heb het lijstje klaargezet, ${name}. Omdat het meer is dan ${euro(threshold)}, vraagt Sofie eerst goedkeuring. Er wordt niets automatisch betaald.`;
      return conversation(next, { status: 'answered', assistantText: reply, subtitle: reply, scan: null });
    }
    next.monthSpent = Math.round((Number(next.monthSpent) + 0) * 100) / 100;
    next.feed = addFeed(
      next,
      {
        kind: 'boodschappen',
        title: 'Boodschappen klaargezet',
        detail: `${pending.items.map((i) => i.label).join(', ')} bij ${shop} — ${euro(total)}. Klaargezet, niet betaald.`,
      },
      now
    );
    const reply = `Het lijstje staat klaar bij ${shop}, ${name}. Sofie ziet het in het familieportaal. Er wordt niets automatisch betaald.`;
    return conversation(next, { status: 'answered', assistantText: reply, subtitle: reply, scan: null });
  }

  if (pending.kind === 'hairdresser') {
    next.calendar.push({
      id: uid('cal-kapper', now),
      at: pending.at,
      title: `Kapper ${pending.salon}`,
      who: pending.salon,
      kind: 'kapper',
    });
    next.calendar.sort((a, b) => new Date(a.at) - new Date(b.at));
    next.feed = addFeed(
      next,
      {
        kind: 'afspraak',
        title: 'Afspraak klaargezet',
        detail: `Kapper ${pending.salon} — ${formatWhen(pending.at)}. Wacht niet op betaling; alleen in de agenda gezet.`,
      },
      now
    );
    const reply = `De afspraak bij ${pending.salon} staat in de agenda, ${name}. Sofie ziet het ook.`;
    return conversation(next, { status: 'answered', assistantText: reply, subtitle: reply, scan: null });
  }

  return next;
}

export function monthSummary(state) {
  const pending = (state.pendingApprovals || []).filter((p) => p.status === 'pending');
  const waiting = pending.reduce((s, p) => s + Number(p.amount || 0), 0);
  return {
    spent: Number(state.monthSpent) || 0,
    waiting,
    budget: Number(state.profile.monthlyBudget) || 0,
    pendingCount: pending.length,
  };
}

export function resetDemoState(now = new Date()) {
  return createInitialState(now);
}

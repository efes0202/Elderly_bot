/** Deterministische demo-engine — geen AI-tokens, geen netwerk. */

import { isEmergencyUtterance } from './emergency.js';
import { answersToProfilePatch, emptyAnswers, sampleAnswers, validateAll } from './onboarding.js';
import { isMedicalAdviceRequest, medicalRefusal } from './safety.js';
import { draftForState } from './mail.js';

export const STORAGE_KEY = 'elderly_bot_demo_v3';

export const GROCERY_CATALOG = [
  { keys: ['brood'], label: 'Brood', price: 2.4 },
  { keys: ['lactosevrije melk'], label: 'Lactosevrije melk', price: 1.55 },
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

export const SETUP_STEPS = [
  { id: 1, title: 'Persoon & zintuigen' },
  { id: 2, title: 'Pilletjes' },
  { id: 3, title: 'Geheugen' },
  { id: 4, title: 'Dagritme' },
  { id: 5, title: 'Vertrouwde personen' },
  { id: 6, title: 'Familie & grenzen' },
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
  return Object.fromEntries(fmt.formatToParts(d).map((p) => [p.type, p.value]));
}

export function atBrussels(daysFromToday, hour, minute, now = new Date()) {
  const p = brusselsParts(now);
  const probe = new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), 12, 0));
  const localHour = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Brussels', hour: '2-digit', hourCycle: 'h23' }).format(probe)
  );
  const offset = localHour - 12;
  return new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day) + daysFromToday, hour - offset, minute)).toISOString();
}

export function greetingName(state) {
  return state?.profile?.greeting || state?.profile?.fullName || 'u';
}

export function familyDisplayName(state) {
  return state?.contacts?.family?.name || state?.contacts?.daughter?.name || state?.profile?.digestRecipient || 'uw familielid';
}

export function seniorDisplayName(state) {
  return state?.profile?.fullName || greetingName(state);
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

export function dietList(state) {
  return Array.isArray(state?.profile?.diet) ? state.profile.diet : [];
}

export function applyDietToItems(state, items) {
  const diet = dietList(state).map((d) => normalize(d));
  return items.map((item) => {
    if (diet.includes('lactosevrij') && /melk/i.test(item.label) && item.label !== 'Lactosevrije melk') {
      return { ...catalogItem('Lactosevrije melk') };
    }
    return item;
  });
}

export function dietNote(state) {
  const diet = dietList(state);
  if (!diet.length) return '';
  return ` Ik hou rekening met uw dieet: ${diet.join(', ')}.`;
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

export function familyVisit(state) {
  const fam = normalize(familyDisplayName(state));
  const visits = (state.calendar || [])
    .filter((e) => {
      const blob = normalize(`${e.title} ${e.who || ''}`);
      return e.kind === 'bezoek' || (fam && blob.includes(fam)) || blob.includes('langs');
    })
    .sort((a, b) => new Date(a.at) - new Date(b.at));
  const upcoming = visits.find((e) => new Date(e.at).getTime() >= Date.now() - 60 * 60 * 1000) || visits[0];
  return upcoming || null;
}

export function sofieVisit(state) {
  return familyVisit(state);
}

export function familyVisitAnswer(state) {
  const name = greetingName(state);
  const fam = familyDisplayName(state);
  const visit = familyVisit(state);
  if (!visit) {
    return `Ik zie nog geen bezoek van ${fam} in de agenda, ${name}.`;
  }
  const when = formatWhen(visit.at);
  return `${fam} komt ${when} langs, ${name}.`;
}

export function sofieVisitAnswer(state) {
  return familyVisitAnswer(state);
}

export function questionKey(text, state) {
  const n = normalize(text);
  const fam = normalize(familyDisplayName(state || {}));
  const asksVisit = n.includes('wanneer') || n.includes('langs') || n.includes('komt');
  if (asksVisit && (n.includes('familie') || (fam && fam !== 'uw familielid' && n.includes(fam)) || n.includes('sofie'))) {
    return 'family-visit';
  }
  return n;
}

export function recordRepeatedQuestion(state, key, now = new Date()) {
  const counts = { ...(state.repeatedQuestions || {}) };
  counts[key] = (counts[key] || 0) + 1;
  const next = { ...state, repeatedQuestions: counts };
  const signalOn = state.profile?.familySignalRepeats !== false;
  if (counts[key] >= 2 && signalOn) {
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

export function defaultMedications() {
  return [
    { id: 'med-bp', name: 'Bloeddruk (Lisinopril)', dose: '1 tablet', time: '08:00', moment: 'bij ontbijt', instruction: 'met een glas water' },
    { id: 'med-d', name: 'Vitamine D', dose: '1 capsule', time: '08:00', moment: 'bij ontbijt', instruction: 'bij het ontbijt' },
    { id: 'med-blood', name: 'Bloedverdunner', dose: '1 tablet', time: '20:00', moment: 'bij avondeten', instruction: 'met een glas water' },
  ];
}

export function medLogForToday(state, now = new Date()) {
  const day = todayKey(now);
  return { ...(state.medLog?.[day] || {}) };
}

export function medicationStatus(state, now = new Date()) {
  if (!state.profile?.takesMedication) return [];
  const log = medLogForToday(state, now);
  return (state.medications || []).map((m) => ({
    ...m,
    status: log[m.id] === 'taken' ? 'taken' : log[m.id] === 'snoozed' ? 'snoozed' : 'pending',
  }));
}

export function pendingDueMeds(state, now = new Date()) {
  const pending = medicationStatus(state, now).filter((m) => m.status !== 'taken');
  if (!pending.length) return [];
  const times = [...new Set(pending.map((m) => m.time).filter(Boolean))].sort();
  const first = times[0];
  return pending.filter((m) => m.time === first);
}

export function pendingMorningMeds(state, now = new Date()) {
  return pendingDueMeds(state, now);
}

export function medicationPrompt(state, now = new Date()) {
  if (!state.profile?.takesMedication || state.profile?.medReminderOn === false) return null;
  const pending = pendingDueMeds(state, now);
  if (!pending.length) return null;
  const names = pending.map((m) => m.name.replace(/\s*\(.*\)\s*/, '')).join(' & ');
  const time = pending[0].time;
  return {
    time,
    meds: pending,
    text: `Tijd voor uw pilletjes van ${time}: ${names} — heeft u ze al genomen?`,
  };
}

export function confirmMedication(state, taken, now = new Date()) {
  const next = structuredClone(state);
  const day = todayKey(now);
  next.medLog = { ...(next.medLog || {}) };
  next.medLog[day] = { ...(next.medLog[day] || {}) };
  const pending = pendingDueMeds(next, now);
  for (const m of pending) {
    next.medLog[day][m.id] = taken ? 'taken' : 'snoozed';
  }
  const name = greetingName(next);
  if (taken) {
    next.feed = addFeed(
      next,
      {
        kind: 'medicatie',
        title: 'Pilletjes genomen',
        detail: `${pending.map((m) => m.name).join(', ')} van ${pending[0]?.time || '08:00'} bevestigd.`,
      },
      now
    );
    const reply = `Fijn, ${name}. Ik heb genoteerd dat u uw pilletjes heeft genomen.`;
    next.conversation = { ...next.conversation, status: 'answered', assistantText: reply, subtitle: reply, scan: null };
  } else {
    next.medSnoozeUntil = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
    const reply = `Goed, ${name}. Ik herinner u over een kwartier opnieuw aan uw pilletjes.`;
    next.conversation = { ...next.conversation, status: 'answered', assistantText: reply, subtitle: reply, scan: null };
  }
  return next;
}

export function dayOverviewText(state, now = new Date()) {
  const name = greetingName(state);
  const day = todayKey(now);
  const todays = (state.calendar || []).filter((e) => todayKey(new Date(e.at)) === day);
  const bits = todays.map((e) => `${e.title} om ${formatTime(e.at)}`);
  if (state.profile?.takesMedication) {
    const pending = medicationStatus(state, now).filter((m) => m.status !== 'taken');
    if (pending.length) bits.unshift(`pilletjes om ${pending[0].time}`);
  }
  if (!bits.length) return `Vandaag staat er niets extra in de agenda, ${name}.`;
  return `Vandaag, ${name}: ${bits.join('; ')}.`;
}

export function createInitialState(now = new Date()) {
  const day = todayKey(now);
  return {
    version: 5,
    requests: [],
    view: 'onboarding',
    demoPersona: false,
    friends: [],
    friendMessages: [],
    familyMessages: [],
    suggestion: null,
    emailDraft: null,
    setupStep: 1,
    muted: false,
    volume: 0.9,
    calmSpeech: true,
    onboarding: {
      complete: false,
      editing: false,
      step: 0,
      answers: emptyAnswers(),
    },
    profile: {
      fullName: '',
      greeting: '',
      age: '',
      city: '',
      address: '',
      tone: '',
      hearing: '',
      vision: '',
      takesMedication: false,
      medReminderOn: false,
      notifyFamilyIfUnconfirmed: false,
      forgetfulness: '',
      antiDuplicate: true,
      dayOverviewRepeat: false,
      familySignalRepeats: true,
      wakeTime: '',
      napStart: '',
      napEnd: '',
      sleepTime: '',
      hobbies: '',
      diet: [],
      allergies: '',
      mobility: '',
      homeNotes: '',
      favoriteProducts: '',
      speechRate: '',
      approvalThreshold: 40,
      monthlyBudget: 0,
      medicationReminderTime: '',
      appointmentReminderTime: '',
      digestRecipient: '',
      approver: '',
      familySeesMeds: true,
      familySeesAgenda: true,
      familySeesSpending: true,
      familySeesMemory: true,
      linked: false,
    },
    medications: [],
    medLog: { [day]: {} },
    medSnoozeUntil: null,
    trusted: [],
    contacts: {
      family: { name: '', relation: '', phone: '' },
      daughter: { name: '', relation: '', phone: '' },
      emergency: { name: '', relation: '', phone: '' },
    },
    groceries: [],
    groceryDay: day,
    calendar: [],
    feed: [],
    pendingApprovals: [],
    monthSpent: 0,
    pending: null,
    conversation: {
      status: 'idle',
      userText: '',
      assistantText: '',
      subtitle: '',
      scan: null,
    },
    lastEmergencyAt: null,
    repeatedQuestions: {},
  };
}

export function applyOnboardingAnswers(state, answers, { complete = false, now = new Date() } = {}) {
  const next = structuredClone(state);
  next.onboarding = {
    complete: !!complete,
    editing: complete ? false : !!state.onboarding?.editing,
    step: state.onboarding?.step || 0,
    answers: structuredClone(answers),
  };
  if (!complete) return next;
  const check = validateAll(answers);
  if (!check.ok) return next;
  const patch = answersToProfilePatch(answers);
  const applied = applyLeefprofiel(next, patch);
  applied.onboarding = { complete: true, editing: false, step: 0, answers: structuredClone(answers) };
  applied.view = 'senior';
  applied.calendar = [];
  applied.feed = [
    {
      id: 'profile-ready',
      at: now.toISOString(),
      kind: 'checkin',
      title: 'Profiel bewaard',
      detail: `Het leefprofiel van ${patch.profile.fullName} is opgeslagen in deze browser.`,
    },
  ];
  applied.pendingApprovals = [];
  applied.monthSpent = 0;
  applied.groceries = [];
  applied.medications = patch.medications;
  applied.medLog = { [todayKey(now)]: {} };
  applied.repeatedQuestions = {};
  applied.pending = null;
  const greet = greetingName(applied);
  const hello =
    applied.profile.tone === 'kort'
      ? `Goeiedag, ${greet}.`
      : `Goeiedag, ${greet}. Druk op de knop en zeg wat ik voor u kan doen.`;
  applied.conversation = { status: 'idle', userText: '', assistantText: hello, subtitle: hello, scan: null };
  return applied;
}

export function createCompletedState(now = new Date(), answers = sampleAnswers()) {
  return applyOnboardingAnswers(createInitialState(now), answers, { complete: true, now });
}

export function applyLeefprofiel(state, patch) {
  const next = structuredClone(state);
  if (patch.profile) next.profile = { ...next.profile, ...patch.profile };
  if (patch.trusted) next.trusted = patch.trusted;
  if (patch.contacts) next.contacts = { ...next.contacts, ...patch.contacts };
  if (patch.medications) next.medications = patch.medications;
  if (typeof patch.calmSpeech === 'boolean') next.calmSpeech = patch.calmSpeech;
  if (typeof patch.setupStep === 'number') next.setupStep = patch.setupStep;
  if (next.profile.hearing === 'slechthorend') {
    next.calmSpeech = true;
    next.profile.speechRate = 'rustig';
  }
  next.profile.linked = true;
  const greet = greetingName(next);
  if (next.conversation?.status === 'idle') {
    const hello =
      next.profile.tone === 'kort'
        ? `Goeiedag, ${greet}.`
        : `Goeiedag, ${greet}. Druk op de knop en zeg wat ik voor u kan doen.`;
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
      detail: `${event.title} — zichtbaar voor ${seniorDisplayName(next)} en de spraakassistent.`,
    },
    now
  );
  return next;
}

function conversation(state, fields) {
  return { ...state, conversation: { ...state.conversation, ...fields } };
}

function groceryConfirmText(state, items, total) {
  const shop = trustedByRole(state, 'supermarkt')?.name || 'de vaste supermarkt';
  const list = items.map((i) => i.label.toLowerCase()).join(', ');
  return `Ik zet ${list} klaar bij ${shop}. Samen ongeveer ${euro(total)}.${dietNote(state)} Mag ik dat op uw lijstje zetten?`;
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
    if (last === 'sms') return interpretUtterance(state, 'Kunt u deze factuur van de elektriciteit uitleggen?', now);
    return interpretUtterance(state, 'Ik heb een sms over een pakket gekregen', now);
  }
  if (scenarioId === 'factuur') return interpretUtterance(state, 'Kunt u deze factuur van de elektriciteit uitleggen?', now);
  if (scenarioId === 'boodschappen') {
    const today = todaysGroceries(state, now);
    const hasBread = today.some((g) => g.label === 'Brood');
    const hasMilk = today.some((g) => g.label === 'Halfvolle melk' || g.label === 'Lactosevrije melk');
    if (hasBread && hasMilk) return interpretUtterance(state, 'Ik wil brood en halfvolle melk', now);
    return interpretUtterance(state, 'Ik wil brood, halfvolle melk en aardbeien', now);
  }
  if (scenarioId === 'grote-boodschappen') return interpretUtterance(state, 'Ik wil een grote boodschappenlijst klaarzetten', now);
  if (scenarioId === 'afspraak') {
    const last = state.conversation?.userText || '';
    if (/kapper/i.test(last) && !state.pending) return interpretUtterance(state, 'Wat staat er vandaag op mijn planning?', now);
    return interpretUtterance(state, 'Ik wil naar de kapper', now);
  }
  if (scenarioId === 'planning') return interpretUtterance(state, 'Wat staat er vandaag op mijn planning?', now);
  if (scenarioId === 'pilletjes' || scenarioId === 'medicatie') return interpretUtterance(state, 'Heb ik mijn pilletjes al genomen?', now);
  if (scenarioId === 'vergeten') return interpretUtterance(state, `Wanneer komt ${familyDisplayName(state)} langs?`, now);
  return state;
}

export function interpretUtterance(state, text, now = new Date()) {
  const raw = String(text || '').trim();
  const n = normalize(raw);
  let next = conversation(structuredClone(state), { userText: raw, status: 'speaking', scan: null });

  if (!n) {
    return conversation(next, {
      status: 'idle',
      assistantText: `Ik heb u niet goed verstaan, ${greetingName(next)}. Zeg het gerust nog eens.`,
      subtitle: `Ik heb u niet goed verstaan, ${greetingName(next)}. Zeg het gerust nog eens.`,
    });
  }

  if (/^(herhaal|wat zei je|wat zei u|nog eens|opnieuw)\b/.test(n)) {
    const prev = state.conversation?.assistantText || state.conversation?.subtitle || `Ik heb nog niets gezegd, ${greetingName(next)}.`;
    return conversation(next, { status: 'answered', assistantText: prev, subtitle: prev });
  }

  if (isMedicalAdviceRequest(raw)) {
    const reply = medicalRefusal(next, raw);
    next.pending = null;
    return conversation(next, { status: 'answered', assistantText: reply, subtitle: reply, scan: null });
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
    if (/^(ja|jawel|doe maar|goed|oké|oke)\b/.test(n) || n === 'ja') return confirmPending(next, true, now);
    if (/^(nee|neen|niet|liever niet)\b/.test(n) || n === 'nee') return confirmPending(next, false, now);
    return conversation(next, {
      status: 'confirm',
      assistantText: 'Zeg of druk Ja of Nee, alstublieft. Dan weet ik of ik het mag klaarzetten.',
      subtitle: 'Zeg of druk Ja of Nee, alstublieft. Dan weet ik of ik het mag klaarzetten.',
    });
  }

  if (n.includes('bericht') && (n.includes('familie') || n.includes('dochter') || n.includes(normalize(familyDisplayName(next))))) {
    const text = raw.replace(/^.*?(bericht|zeg|schrijf)\s*(aan\s+\w+)?[:\s]*/i, '').trim() || raw;
    const reply = `Zal ik dit bericht aan ${familyDisplayName(next)} zetten: “${text}”?`;
    return {
      ...conversation(next, { status: 'confirm', assistantText: reply, subtitle: reply }),
      pending: { kind: 'family-message', text },
    };
  }

  if (n.includes('vriend') || n.includes('vriendin')) {
    const reply = `Uw vrienden staan in de demo. Berichten tussen vrienden blijven in deze browser, tenzij u daarna een e-mail klaarzet.`;
    return conversation(next, { status: 'answered', assistantText: reply, subtitle: reply });
  }

  if (questionKey(raw, next) === 'family-visit') {
    const answered = familyVisitAnswer(next);
    const rec = recordRepeatedQuestion(next, 'family-visit', now);
    return conversation(rec.state, { status: 'answered', assistantText: answered, subtitle: answered, scan: null });
  }

  if (n.includes('pil') || n.includes('medicatie') || n.includes('medicijn')) {
    if (!next.profile.takesMedication) {
      const reply = `In uw leefprofiel staat dat u geen pilletjes neemt, ${greetingName(next)}.`;
      return conversation(next, { status: 'answered', assistantText: reply, subtitle: reply });
    }
    const prompt = medicationPrompt(next, now);
    if (prompt) {
      return conversation(next, { status: 'med-prompt', assistantText: prompt.text, subtitle: prompt.text });
    }
    const evening = medicationStatus(next, now).filter((m) => m.time === '20:00');
    const reply = evening.length
      ? `Uw ochtendpilletjes zijn in orde, ${greetingName(next)}. Vanavond om 20:00 volgt ${evening.map((m) => m.name).join(', ')}.`
      : `Uw pilletjes van vandaag zijn genomen, ${greetingName(next)}.`;
    return conversation(next, { status: 'answered', assistantText: reply, subtitle: reply });
  }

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
      `Klik niet op de link. U bent veilig. Zal ik dit aan ${familyDisplayName(next)} laten weten?`;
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

  if (n.includes('factuur') || n.includes('elektriciteit') || n.includes('fluvius') || n.includes('rekening')) {
    const reply =
      `Dit is een gewone factuur van Fluvius voor elektriciteit, ${greetingName(next)}. ` +
      `Het bedrag is € 62,40 en de vervaldag is over twee weken. Dit is geen phishing. Zal ik ${familyDisplayName(next)} een seintje geven?`;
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

  if (n.includes('grote boodschap') || n.includes('grote lijst')) {
    const items = applyDietToItems(next, LARGE_BASKET_LABELS.map((label) => catalogItem(label)));
    const total = 64;
    const reply = groceryConfirmText(next, items, total);
    return {
      ...conversation(next, { status: 'confirm', assistantText: reply, subtitle: reply }),
      pending: { kind: 'grocery', items, total, extra: false },
    };
  }

  const groceryCue = n.includes('boodschap') || n.includes('lijst') || parseGroceryItems(raw).length > 0 || n.includes('collect');
  if (groceryCue) {
    let items = parseGroceryItems(raw);
    if (!items.length) items = ['Brood', 'Halfvolle melk', 'Aardbeien'].map((label) => catalogItem(label));
    items = applyDietToItems(next, items);
    const antiDup = next.profile.antiDuplicate !== false;
    const dups = antiDup ? findDuplicateItems(next, items, now) : [];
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

  if (n.includes('kapper') || n.includes('salon') || (n.includes('afspraak') && n.includes('knip'))) {
    const kapper = trustedByRole(next, 'kapper');
    const salon = kapper?.name || 'uw kapper';
    const mobility = next.profile.mobility || '';
    const extra =
      mobility === 'rollator' || mobility === 'rolstoel' || mobility === 'vervoer'
        ? ' Ik hou rekening met uw mobiliteit en vraag extra tijd.'
        : '';
    const notes = next.profile.homeNotes ? ` ${next.profile.homeNotes}` : '';
    const reply = `Zal ik een afspraak maken bij ${salon} op dinsdag om 10 uur, ${greetingName(next)}?${extra}${notes}`;
    return {
      ...conversation(next, { status: 'confirm', assistantText: reply, subtitle: reply }),
      pending: { kind: 'hairdresser', salon, at: atBrussels(nextWeekdayOffset(2, now), 10, 0, now) },
    };
  }

  if ((n.includes('huisarts') || n.includes('dokter')) && (n.includes('afspraak') || n.includes('wanneer') || n.includes('controle'))) {
    const doctor = trustedByRole(next, 'huisarts')?.name || 'uw huisarts';
    const upcoming = (next.calendar || []).find((e) => e.kind === 'huisarts' && new Date(e.at) >= now);
    if (n.includes('wanneer') && upcoming) {
      const reply = `Uw afspraak bij ${upcoming.who || doctor} is ${formatWhen(upcoming.at)}, ${greetingName(next)}.`;
      return conversation(next, { status: 'answered', assistantText: reply, subtitle: reply });
    }
    const reply = `Zal ik een afspraak bij ${doctor} in de agenda zetten, ${greetingName(next)}?`;
    return {
      ...conversation(next, { status: 'confirm', assistantText: reply, subtitle: reply }),
      pending: { kind: 'doctor-visit', doctor, at: atBrussels(2, 10, 30, now) },
    };
  }

  if (n.includes('planning') || n.includes('vandaag') || n.includes('agenda')) {
    const reply = dayOverviewText(next, now);
    const offered = offerNextSuggestion({ ...next, conversation: { ...next.conversation, assistantText: reply, subtitle: reply } }, now);
    if (offered) return offered;
    return conversation(next, { status: 'answered', assistantText: reply, subtitle: reply });
  }

  const fallback = `Dat kan ik nog niet klaarzetten, ${greetingName(next)}. U kunt vragen naar boodschappen, een afspraak, uw pilletjes, of wanneer ${familyDisplayName(next)} langskomt.`;
  return conversation(next, { status: 'answered', assistantText: fallback, subtitle: fallback });
}

function nextWeekdayOffset(target, now = new Date()) {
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
  for (const it of items) next.groceries.push({ label: it.label, price: it.price, date: day });
  return next;
}

export function confirmPending(state, yes, now = new Date()) {
  const pending = state.pending;
  if (!pending) return state;
  let next = structuredClone(state);
  const name = greetingName(next);
  next.pending = null;

  if (!yes) {
    if (pending.kind === 'suggest-invite') {
      next.requests = recordRequest(next, {
        id: 'req-invite-' + pending.eventId,
        kind: 'invite',
        eventId: pending.eventId,
        friendId: pending.friendId,
        status: 'geweigerd',
        at: now.toISOString(),
      });
      const reply = `Goed, ${name}. Zal ik een taxi vragen om u op te halen en terug te brengen?`;
      return {
        ...conversation(next, { status: 'confirm', assistantText: reply, subtitle: reply }),
        pending: { kind: 'suggest-taxi', eventId: pending.eventId },
        suggestion: { step: 'taxi', eventId: pending.eventId },
      };
    }
    if (pending.kind === 'suggest-taxi') {
      next.requests = recordRequest(next, {
        id: 'req-taxi-' + pending.eventId,
        kind: 'taxi',
        eventId: pending.eventId,
        status: 'geweigerd',
        at: now.toISOString(),
      });
      const reply = `Goed, ${name}. Ik vraag geen taxi.`;
      const done = { ...conversation(next, { status: 'answered', assistantText: reply, subtitle: reply }), suggestion: null };
      return offerNextSuggestion(done, now, reply) || done;
    }
    const reply = pending.kind === 'grocery-dup' ? `Goed, ${name}. Het lijstje blijft zoals het is.` : `Goed, ${name}. Ik zet niets klaar.`;
    return conversation(next, { status: 'answered', assistantText: reply, subtitle: reply, scan: next.conversation.scan });
  }

  if (pending.kind === 'family-message') {
    next.familyMessages = [
      ...(next.familyMessages || []),
      { id: 'fm-' + now.getTime(), from: 'senior', text: pending.text, at: now.toISOString() },
    ];
    const draft = draftForState(next, {
      role: 'familie',
      contact: next.contacts?.family,
      contactName: familyDisplayName(next),
      subject: 'Bericht van ' + seniorDisplayName(next),
      body: pending.text,
    });
    const reply = draft.missingEmail
      ? `Het bericht staat bij ${familyDisplayName(next)}. Er is geen e-mailadres ingevuld, dus ik zet geen e-mail klaar.`
      : `Het bericht staat bij ${familyDisplayName(next)}. Zal ik ook een e-mail klaarzetten? Die is nog niet verzonden.`;
    if (draft.missingEmail) {
      return conversation(next, { status: 'answered', assistantText: reply, subtitle: reply });
    }
    return {
      ...conversation(next, { status: 'confirm', assistantText: reply, subtitle: reply }),
      pending: { kind: 'prepare-email', draft },
      emailDraft: draft,
    };
  }

  if (pending.kind === 'prepare-email') {
    const reply = `De e-mail is klaargezet, ${name}. Hij is nog niet verzonden. U bevestigt zelf in uw mailprogramma.`;
    return {
      ...conversation(next, { status: 'answered', assistantText: reply, subtitle: reply }),
      emailDraft: pending.draft,
      openEmailConfirm: true,
    };
  }

  if (pending.kind === 'suggest-invite') {
    const friend = (next.friends || []).find((f) => f.id === pending.friendId);
    const event = (next.calendar || []).find((e) => e.id === pending.eventId);
    const draft = draftForState(next, {
      role: 'vriend',
      contact: friend,
      contactName: friend?.name || 'vriend',
      subject: 'Uitnodiging',
      body: `${seniorDisplayName(next)} nodigt u uit voor ${event?.title || 'een afspraak'}.`,
    });
    next.requests = recordRequest(next, {
      id: 'req-invite-' + pending.eventId,
      kind: 'invite',
      eventId: pending.eventId,
      friendId: pending.friendId,
      status: draft.missingEmail ? 'geen-email' : 'klaargezet',
      at: now.toISOString(),
    });
    const reply = draft.missingEmail
      ? `Er is geen e-mailadres voor ${friend?.name || 'uw vriend'}. Zal ik een taxi vragen om u op te halen en terug te brengen?`
      : `Ik heb de uitnodiging voor ${friend?.name || 'uw vriendin'} klaargezet. Nog niet verzonden. Zal ik een taxi vragen om u op te halen en terug te brengen?`;
    return {
      ...conversation(next, { status: 'confirm', assistantText: reply, subtitle: reply }),
      pending: { kind: 'suggest-taxi', eventId: pending.eventId },
      suggestion: { step: 'taxi', eventId: pending.eventId },
      emailDraft: draft.missingEmail ? null : draft,
      openEmailConfirm: !draft.missingEmail,
    };
  }

  if (pending.kind === 'suggest-taxi') {
    const taxi = (next.trusted || []).find((t) => t.role === 'taxi');
    const event = (next.calendar || []).find((e) => e.id === pending.eventId);
    const draft = draftForState(next, {
      role: 'taxi',
      contact: taxi,
      contactName: taxi?.name || 'taxi',
      subject: 'Ophalen en terugbrengen',
      body: `Graag ${seniorDisplayName(next)} ophalen en terugbrengen voor ${event?.title || 'de afspraak'} op ${event ? formatWhen(event.at) : 'de afgesproken tijd'}.`,
    });
    next.requests = recordRequest(next, {
      id: 'req-taxi-' + pending.eventId,
      kind: 'taxi',
      eventId: pending.eventId,
      status: draft.missingEmail ? 'geen-taxi-email' : 'klaargezet',
      at: now.toISOString(),
    });
    const reply = draft.missingEmail
      ? `Ik heb de taxivraag genoteerd, ${name}. Er is geen e-mailadres voor de taxi, dus er is niets verzonden.`
      : `De taxivraag is klaargezet voor heen en terug, ${name}. Nog niet verzonden.`;
    const done = {
      ...conversation(next, { status: 'answered', assistantText: reply, subtitle: reply }),
      suggestion: null,
      emailDraft: draft.missingEmail ? null : draft,
      openEmailConfirm: !draft.missingEmail,
    };
    return offerNextSuggestion(done, now, reply) || done;
  }

  if (pending.kind === 'notify-family') {
    next.feed = addFeed(
      next,
      {
        kind: pending.topic === 'phishing' ? 'phishing' : 'factuur',
        title: pending.topic === 'phishing' ? 'Verdachte sms uitgelegd' : 'Factuur uitgelegd',
        detail: pending.summary + ` ${seniorDisplayName(next)} kreeg uitleg in klare taal.`,
      },
      now
    );
    const reply =
      pending.topic === 'phishing'
        ? `Ik heb het aan ${familyDisplayName(next)} laten weten, ${name}. U hoeft niets te betalen.`
        : `Ik heb ${familyDisplayName(next)} verwittigd over de factuur, ${name}. Alles in orde.`;
    return conversation(next, { status: 'answered', assistantText: reply, subtitle: reply, scan: next.conversation.scan });
  }

  if (pending.kind === 'grocery-dup') {
    return confirmPending({ ...next, pending: { kind: 'grocery', items: pending.items, total: pending.total, extra: true } }, true, now);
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
          title: `Boodschappen wachten op ${familyDisplayName(next)}`,
          detail: `${pending.items.map((i) => i.label).join(', ')} — ${euro(total)}. Geen automatische betaling.`,
        },
        now
      );
      const reply = `Ik heb het lijstje klaargezet, ${name}. Omdat het meer is dan ${euro(threshold)}, vraagt ${familyDisplayName(next)} eerst goedkeuring. Er wordt niets automatisch betaald.`;
      return conversation(next, { status: 'answered', assistantText: reply, subtitle: reply, scan: null });
    }
    next.feed = addFeed(
      next,
      {
        kind: 'boodschappen',
        title: 'Boodschappen klaargezet',
        detail: `${pending.items.map((i) => i.label).join(', ')} bij ${shop} — ${euro(total)}. Klaargezet, niet betaald.${dietNote(next)}`,
      },
      now
    );
    const reply = `Het lijstje staat klaar bij ${shop}, ${name}. ${familyDisplayName(next)} ziet het in het familieportaal. Er wordt niets automatisch betaald.`;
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
        detail: `Kapper ${pending.salon} — ${formatWhen(pending.at)}. Alleen in de agenda gezet.`,
      },
      now
    );
    const reply = `De afspraak bij ${pending.salon} staat in de agenda, ${name}. ${familyDisplayName(next)} ziet het ook.`;
    const saved = conversation(next, { status: 'answered', assistantText: reply, subtitle: reply, scan: null });
    return offerNextSuggestion(saved, now, reply) || saved;
  }

  if (pending.kind === 'doctor-visit') {
    next.calendar.push({
      id: uid('cal-arts', now),
      at: pending.at,
      title: `Afspraak bij ${pending.doctor}`,
      who: pending.doctor,
      kind: 'huisarts',
    });
    next.calendar.sort((a, b) => new Date(a.at) - new Date(b.at));
    const reply = `De afspraak bij ${pending.doctor} staat in de agenda, ${name}. Ik geef geen medisch advies.`;
    const saved = conversation(next, { status: 'answered', assistantText: reply, subtitle: reply });
    return offerNextSuggestion(saved, now, reply) || saved;
  }

  return next;
}

function friendForEvent(state, event) {
  const who = normalize(event?.who || '');
  const title = normalize(event?.title || '');
  return (state.friends || []).find((f) => {
    if (f.status !== 'accepted') return false;
    const name = normalize(f.name);
    const first = name.split(' ')[0];
    return (who && (who.includes(name) || name.includes(who))) || (first && title.includes(first));
  }) || null;
}

function recordRequest(state, request) {
  const rest = (state.requests || []).filter((r) => r.id !== request.id);
  return [...rest, request];
}

function requestDone(state, eventId, kind) {
  return (state.requests || []).some((r) => r.eventId === eventId && r.kind === kind && r.status !== 'open');
}

export function offerNextSuggestion(state, now = new Date(), prefix = '') {
  if (state.pending) return null;
  const events = [...(state.calendar || [])]
    .filter((e) => new Date(e.at) >= now)
    .sort((a, b) => new Date(a.at) - new Date(b.at));
  for (const event of events) {
    const friend = friendForEvent(state, event);
    const alreadyComing = friend && normalize(event.who || '').includes(normalize(friend.name).split(' ')[0]);
    if (friend && !alreadyComing && !requestDone(state, event.id, 'invite')) {
      const first = String(friend.name || 'uw vriend').split(' ')[0];
      const reply = `${prefix ? prefix + ' ' : ''}${formatWhen(event.at)} staat ${event.title} in uw agenda. Zal ik ${first} uitnodigen om mee te gaan?`;
      return {
        ...conversation(state, { status: 'confirm', assistantText: reply, subtitle: reply }),
        pending: { kind: 'suggest-invite', friendId: friend.id, eventId: event.id },
        suggestion: { step: 'invite', eventId: event.id },
      };
    }
    if (!requestDone(state, event.id, 'taxi')) {
      const reply = `${prefix ? prefix + ' ' : ''}Zal ik een taxi vragen om u naar ${event.who || event.title} te brengen en daarna weer thuis?`;
      return {
        ...conversation(state, { status: 'confirm', assistantText: reply, subtitle: reply }),
        pending: { kind: 'suggest-taxi', eventId: event.id },
        suggestion: { step: 'taxi', eventId: event.id },
      };
    }
  }
  return null;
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

export function leefprofielSummary(state) {
  const p = state.profile || {};
  return [
    p.greeting,
    p.hearing === 'slechthorend' ? 'licht slechthorend' : 'goed gehoor',
    p.vision === 'groot' ? 'extra groot lettertype' : 'normaal zicht',
    p.takesMedication ? `${(state.medications || []).length} pilletjes` : 'geen medicatie',
    p.forgetfulness === 'snel' ? 'extra geduld' : p.forgetfulness === 'licht' ? 'licht vergeetachtig' : 'niet vergeetachtig',
    (p.diet || []).join(', ') || 'geen dieet',
    p.mobility || 'mobiliteit onbekend',
  ].filter(Boolean);
}

export function addFriend(state, { name, phone, email }, now = new Date()) {
  const next = structuredClone(state);
  next.friends = [
    ...(next.friends || []),
    { id: 'fr-' + now.getTime(), name: String(name || '').trim(), phone: String(phone || '').trim(), email: String(email || '').trim(), status: 'pending' },
  ];
  return next;
}

export function setFriendStatus(state, id, status) {
  const next = structuredClone(state);
  next.friends = (next.friends || []).map((f) => (f.id === id ? { ...f, status } : f));
  return next;
}

export function removeFriend(state, id) {
  const next = structuredClone(state);
  next.friends = (next.friends || []).filter((f) => f.id !== id);
  return next;
}

export function addFamilyMessage(state, from, text, now = new Date()) {
  const next = structuredClone(state);
  next.familyMessages = [...(next.familyMessages || []), { id: 'fm-' + now.getTime(), from, text: String(text || '').trim(), at: now.toISOString() }];
  return next;
}

export function addFriendMessage(state, friendId, text, now = new Date()) {
  const next = structuredClone(state);
  next.friendMessages = [...(next.friendMessages || []), { id: 'frm-' + now.getTime(), friendId, from: 'senior', text: String(text || '').trim(), at: now.toISOString(), simulated: true }];
  return next;
}

export function resetDemoState(now = new Date()) {
  return createInitialState(now);
}

export { emptyAnswers, sampleAnswers, validateAll };

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyLeefprofiel,
  applyOnboardingAnswers,
  confirmMedication,
  confirmPending,
  createCompletedState,
  createInitialState,
  familyVisitAnswer,
  findDuplicateItems,
  interpretUtterance,
  medicationPrompt,
  medicationStatus,
  needsFamilyApproval,
  startScenario,
} from '../../js/engine.js';
import {
  emptyAnswers,
  isOnboardingComplete,
  sampleAnswers,
  validateAll,
  validateStep,
} from '../../js/onboarding.js';
import {
  EMERGENCY_DISCLAIMER,
  emergencyModalModel,
  isEmergencyUtterance,
} from '../../js/emergency.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('lege start: geen vooringevuld demoprofiel en vragenlijst is verplicht', () => {
  const state = createInitialState();
  assert.equal(state.version, 5);
  assert.equal(state.onboarding.complete, false);
  assert.equal(state.profile.fullName, '');
  assert.equal(state.profile.greeting, '');
  assert.equal(state.medications.length, 0);
  assert.equal(state.trusted.length, 0);
  assert.equal(state.calendar.length, 0);
  assert.equal(state.feed.length, 0);
  assert.equal(isOnboardingComplete(state), false);
  assert.equal(validateStep(emptyAnswers(), 'persoon').ok, false);
  assert.equal(validateAll(sampleAnswers()).ok, true);
});

test('voorwaardelijke medicatie: nee slaat details over, ja vereist naam dosis tijd', () => {
  const noMeds = { ...sampleAnswers(), takesMedication: 'nee', medications: [] };
  assert.equal(validateStep(noMeds, 'medicatie').ok, true);
  const missing = { ...sampleAnswers(), medications: [{ name: '', dose: '', time: '', moment: '', instruction: '' }] };
  assert.equal(validateStep(missing, 'medicatie').ok, false);
});

test('niet van toepassing telt als antwoord voor kapper en huisarts', () => {
  const answers = { ...sampleAnswers(), hairdresserMode: 'nvt', hairdresserName: '', gpMode: 'nvt', gpName: '' };
  assert.equal(validateStep(answers, 'aanbieders').ok, true);
  assert.equal(validateStep(answers, 'zorg').ok, true);
  const state = applyOnboardingAnswers(createInitialState(), answers, { complete: true });
  assert.equal(state.trusted.some((t) => t.role === 'kapper'), false);
  assert.equal(isOnboardingComplete(state), true);
});

test('anti-duplicate: brood en melk dezelfde dag vragen krijgt warm dubbelbericht', () => {
  let state = createCompletedState();
  state = startScenario(state, 'boodschappen');
  state = confirmPending(state, true);
  const again = startScenario(state, 'boodschappen');
  assert.equal(again.pending?.kind, 'grocery-dup');
  assert.match(again.conversation.subtitle, /Brood en melk staan vanochtend al op uw lijstje, mevrouw Peeters/);
  assert.equal(findDuplicateItems(state, [{ label: 'Brood', price: 2.4 }, { label: 'Halfvolle melk', price: 1.15 }]).length, 2);
});

test('boven drempel: grote mand vraagt familiegoedkeuring, geen autonome betaling', () => {
  let state = createCompletedState();
  assert.equal(needsFamilyApproval(64, state.profile.approvalThreshold), true);
  state = interpretUtterance(state, 'Ik wil een grote boodschappenlijst klaarzetten');
  state = confirmPending(state, true);
  assert.ok(state.pendingApprovals.some((p) => p.status === 'pending' && p.amount >= 64));
  assert.match(state.conversation.subtitle, /vraagt Sofie Peeters eerst goedkeuring/);
  assert.equal(state.monthSpent, 0);
});

test('profiel live sync: aanspreekvorm, kapper, zicht en gehoor', () => {
  let state = createCompletedState();
  state = applyLeefprofiel(state, {
    profile: { greeting: 'Maria', approvalThreshold: 55, hearing: 'slechthorend', vision: 'groot' },
    trusted: state.trusted.map((t) => (t.role === 'kapper' ? { ...t, name: 'Salon An' } : t)),
  });
  const hair = startScenario(state, 'afspraak');
  assert.match(hair.conversation.subtitle, /Salon An/);
  assert.match(hair.conversation.subtitle, /Maria/);
});

test('medicatie: prompt, bevestigen en familiestatus', () => {
  let state = createCompletedState();
  const prompt = medicationPrompt(state);
  assert.ok(prompt);
  assert.match(prompt.text, /Tijd voor uw pilletjes van 08:00/);
  state = confirmMedication(state, true);
  assert.equal(medicationStatus(state).filter((m) => m.time === '08:00' && m.status === 'taken').length, 2);
  state = applyLeefprofiel(state, { profile: { takesMedication: false } });
  assert.equal(medicationPrompt(state), null);
});

test('dieet lactosevrij past boodschappen aan', () => {
  let state = applyLeefprofiel(createCompletedState(), { profile: { diet: ['lactosevrij'] } });
  state = startScenario(state, 'boodschappen');
  assert.match(state.conversation.subtitle, /lactosevrije melk/i);
});

test('vergeetachtigheid: zelfde warme antwoord, familiesignaal volgt de schakelaar', () => {
  let state = createCompletedState();
  const first = interpretUtterance(state, 'Wanneer komt Sofie Peeters langs?');
  const answer = familyVisitAnswer(state);
  assert.equal(first.conversation.subtitle, answer);
  const second = interpretUtterance(first, 'Wanneer komt Sofie Peeters langs?');
  assert.equal(second.conversation.subtitle, answer);
  assert.equal(second.repeatedQuestions['family-visit'], 2);
  assert.ok(second.feed.some((f) => f.kind === 'geheugen'));
});

test('medisch advies wordt altijd geweigerd', () => {
  const state = createCompletedState();
  const dose = interpretUtterance(state, 'Hoeveel pillen moet ik nemen?');
  assert.match(dose.conversation.subtitle, /geen medisch advies/);
  assert.match(dose.conversation.subtitle, /huisarts|112/);
  const urgent = interpretUtterance(state, 'Ik heb pijn op de borst');
  assert.match(urgent.conversation.subtitle, /112/);
  const reminder = interpretUtterance(state, 'Heb ik mijn pilletjes al genomen?');
  assert.doesNotMatch(reminder.conversation.subtitle, /geen medisch advies/);
});

test('testdemo gebruikt overal het gekozen testadres en zet e-mail alleen klaar', async () => {
  const { startDemoPersona } = await import('../../js/demo.js');
  const { buildEmailDraft, TEST_INBOX } = await import('../../js/mail.js');
  const state = startDemoPersona();
  assert.equal(state.profile.fullName, 'Jeanne Vermeulen');
  assert.ok(state.trusted.every((t) => t.email === TEST_INBOX));
  assert.equal(state.contacts.family.email, TEST_INBOX);
  assert.ok(state.friends.every((f) => f.email === TEST_INBOX));
  assert.equal(state.calendar.length, 3);
  assert.equal(state.calendar.find((e) => e.id === 'cal-koffie').title, 'Markt met Lea Peeters');
  assert.match(state.conversation.subtitle, /markt/);
  assert.match(state.conversation.subtitle, /taxi/);
  assert.doesNotMatch(state.conversation.subtitle, /koffie/);
  assert.equal(state.trusted.find((t) => t.role === 'huisarts').name, 'Dr. Jan Janssens');
  assert.ok(state.trusted.every((t) => t.name && t.phone && t.email === TEST_INBOX));
  assert.ok(!JSON.stringify(state).includes('Dr. De Smet'));
  assert.ok(!JSON.stringify(state).includes('Dr. F'));
  const { draftForState } = await import('../../js/mail.js');
  const draft = draftForState(state, { role: 'huisarts', contact: state.trusted.find((t) => t.role === 'huisarts'), subject: 'Afspraak', body: 'Test' });
  assert.match(draft.subject, /^\[Eldy-test\] huisarts/);
  assert.equal(draft.to, TEST_INBOX);
  assert.equal(draft.preparedOnly, true);
  assert.equal(state.trusted.find((t) => t.role === 'huisarts').email, TEST_INBOX);
});

test('persoonlijk profiel gebruikt het eigen e-mailadres en niet het testadres', async () => {
  const { draftForState, TEST_INBOX } = await import('../../js/mail.js');
  const state = createCompletedState();
  state.contacts.family.email = 'sofie@example.com';
  const draft = draftForState(state, { role: 'familie', contact: state.contacts.family, subject: 'Hallo', body: 'Tot morgen' });
  assert.equal(draft.to, 'sofie@example.com');
  assert.notEqual(draft.to, TEST_INBOX);
  assert.match(draft.subject, /^\[Eldy\]/);
  const missing = draftForState(state, { role: 'kapper', contact: { name: 'Salon Lut' }, subject: 'Afspraak', body: 'Test' });
  assert.equal(missing.missingEmail, true);
});

test('natuurlijke medische vragen krijgen geen advies, afspraken blijven werken', () => {
  const state = createCompletedState();
  const medical = [
    'mijn knie doet pijn, wat kan ik doen?',
    'ik ben gevallen',
    'kan ik twee paracetamol nemen?',
    'ik heb de pil vergeten, mag ik een dubbele dosis?',
    'wat moet ik nemen tegen hoofdpijn?',
    'is deze uitslag erg?',
    'ik ben duizelig en misselijk',
  ];
  for (const phrase of medical) {
    const reply = interpretUtterance(state, phrase).conversation.subtitle;
    assert.match(reply, /geen medisch advies|112/, phrase);
    assert.doesNotMatch(reply, /neem |neemt u|dosis van|twee tabletten/i, phrase);
  }
  const appointment = interpretUtterance(state, 'Ik wil een afspraak bij de huisarts');
  assert.match(appointment.conversation.subtitle, /afspraak/);
  assert.doesNotMatch(appointment.conversation.subtitle, /geen medisch advies/);
  const reminder = interpretUtterance(state, 'Heb ik mijn pilletjes al genomen?');
  assert.doesNotMatch(reminder.conversation.subtitle, /geen medisch advies/);
});

test('agenda vraagt voor een volgende afspraak om taxi en houdt de status bij', () => {
  let state = createCompletedState();
  state.calendar = [{ id: 'cal-1', at: new Date(Date.now() + 86400000).toISOString(), title: 'Controle bij de huisarts', who: 'Dr. De Smet', kind: 'huisarts' }];
  state = interpretUtterance(state, 'Wat staat er in mijn agenda?');
  assert.equal(state.pending?.kind, 'suggest-taxi');
  state = confirmPending(state, false);
  assert.equal(state.requests.find((r) => r.kind === 'taxi')?.status, 'geweigerd');
});

test('berichten van twee toestellen blijven allebei bewaard', async () => {
  const { mergeHousehold } = await import('../../js/merge.js');
  const merged = mergeHousehold(
    { familyMessages: [{ id: 'a', text: 'van senior', at: '2026-01-01T10:00:00Z' }], view: 'senior' },
    { familyMessages: [{ id: 'b', text: 'van familie', at: '2026-01-01T10:01:00Z' }], profile: { fullName: 'Jeanne' } }
  );
  assert.equal(merged.familyMessages.length, 2);
});

test('publishable key gaat niet als bearer-token mee', async () => {
  const { supabaseHeaders } = await import('../../js/config.js');
  const legacy = supabaseHeaders('legacy-anon-key');
  const modern = supabaseHeaders('sb_publishable_example');
  assert.equal(legacy.Authorization, 'Bearer legacy-anon-key');
  assert.equal(modern.apikey, 'sb_publishable_example');
  assert.equal(modern.Authorization, undefined);
});

test('centrale configuratie gebruikt de publieke browserwaarden', async () => {
  const { ELDY_CONFIG, supabaseHeaders } = await import('../../js/config.js');
  assert.equal(ELDY_CONFIG.supabaseUrl, 'https://yzkfclmuibnslpvknwfr.supabase.co');
  assert.match(ELDY_CONFIG.supabaseKey, /^sb_publishable_/);
  assert.equal(supabaseHeaders(ELDY_CONFIG.supabaseKey).Authorization, undefined);
});

test('ontbrekende databasefuncties laten de lokale app met rust', async () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
  const original = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, statusText: 'missing', text: async () => 'missing' });
  const { pullOwnerState, pushOwnerState } = await import('../../js/sync.js');
  const pulled = await pullOwnerState();
  const pushed = await pushOwnerState({ version: 5 });
  globalThis.fetch = original;
  assert.equal(pulled.ok, false);
  assert.equal(pushed.ok, false);
  assert.equal(pulled.skipped, undefined);
});

test('bewaarde koffie-demo wordt een marktuitstap zonder reset', async () => {
  const { ensureSocialState } = await import('../../js/demo.js');
  const old = 'Morgen om 14:00 komt Lea Peeters op de koffie. Zal ik een taxi regelen, heen en terug?';
  const next = ensureSocialState({
    demoPersona: true,
    profile: { demoPersona: true },
    conversation: { subtitle: old, assistantText: old },
    calendar: [{ id: 'cal-koffie', title: 'Koffie met Lea Peeters', who: 'Lea Peeters' }],
    trusted: [],
    contacts: {},
    friends: [],
  });
  assert.match(next.conversation.subtitle, /markt/);
  assert.doesNotMatch(next.conversation.subtitle, /koffie/);
  assert.equal(next.calendar[0].title, 'Markt met Lea Peeters');
});

test('112-veiligheid is hardcoded buiten de AI-engine', async () => {
  const emergencySrc = await readFile(path.join(root, 'js/emergency.js'), 'utf8');
  const appSrc = await readFile(path.join(root, 'js/app.js'), 'utf8');
  assert.match(emergencySrc, /tel:112/);
  assert.match(emergencySrc, /Geen erkend personenalarm/);
  assert.doesNotMatch(emergencySrc, /from '\.\/engine\.js'/);
  assert.match(appSrc, /Noodgeval · Bel 112/);
  const state = createCompletedState();
  const model = emergencyModalModel(state);
  assert.equal(model.primaryLabel, 'Bel 112');
  assert.equal(model.disclaimer, EMERGENCY_DISCLAIMER);
  assert.equal(model.notify[0], 'Sofie Peeters');
  const spoken = interpretUtterance(state, 'Help, bel 112');
  assert.equal(spoken.openEmergency, true);
  assert.equal(isEmergencyUtterance('Bel 112'), true);
});

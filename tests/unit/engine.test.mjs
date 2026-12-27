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
  assert.equal(state.version, 4);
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
  assert.equal(state.calendar.length, 2);
  const draft = buildEmailDraft({ role: 'huisarts', contactName: 'Dr. De Smet', subject: 'Afspraak', body: 'Test' });
  assert.match(draft.subject, /^\[Eldy-test\] huisarts/);
  assert.equal(draft.to, TEST_INBOX);
  assert.equal(draft.preparedOnly, true);
});

test('zonder supabase blijft sync uitgeschakeld', async () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
  const { syncConfigured, pushState, pullState } = await import('../../js/sync.js');
  assert.equal(syncConfigured(), false);
  assert.equal((await pushState({ version: 4 })).skipped, true);
  assert.equal((await pullState()).skipped, true);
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

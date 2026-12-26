import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyLeefprofiel,
  confirmMedication,
  confirmPending,
  createInitialState,
  findDuplicateItems,
  interpretUtterance,
  medicationPrompt,
  medicationStatus,
  needsFamilyApproval,
  sofieVisitAnswer,
  startScenario,
} from '../../js/engine.js';
import {
  EMERGENCY_DISCLAIMER,
  emergencyModalModel,
  isEmergencyUtterance,
} from '../../js/emergency.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('anti-duplicate: brood en melk dezelfde dag vragen krijgt warm dubbelbericht', () => {
  let state = createInitialState();
  state = startScenario(state, 'boodschappen');
  assert.equal(state.pending?.kind, 'grocery');
  state = confirmPending(state, true);
  const again = startScenario(state, 'boodschappen');
  assert.equal(again.pending?.kind, 'grocery-dup');
  assert.match(
    again.conversation.subtitle,
    /Brood en melk staan vanochtend al op uw lijstje, mevrouw Peeters — wilt u extra toevoegen of is dit genoeg\?/
  );
  const dups = findDuplicateItems(state, [
    { label: 'Brood', price: 2.4 },
    { label: 'Halfvolle melk', price: 1.15 },
  ]);
  assert.equal(dups.length, 2);
});

test('boven drempel: grote mand vraagt familiegoedkeuring, geen autonome betaling', () => {
  let state = createInitialState();
  assert.equal(state.profile.approvalThreshold, 40);
  assert.equal(needsFamilyApproval(64, 40), true);
  state = interpretUtterance(state, 'Ik wil een grote boodschappenlijst klaarzetten');
  state = confirmPending(state, true);
  assert.ok(state.pendingApprovals.some((p) => p.status === 'pending' && p.amount >= 64));
  assert.match(state.conversation.subtitle, /vraagt Sofie eerst goedkeuring/);
  assert.equal(state.monthSpent, 86.4);
});

test('Leefprofiel live sync: aanspreekvorm, kapper, zicht en gehoor', () => {
  let state = createInitialState();
  state = applyLeefprofiel(state, {
    profile: { greeting: 'Maria', approvalThreshold: 55, hearing: 'slechthorend', vision: 'groot' },
    trusted: state.trusted.map((t) => (t.role === 'kapper' ? { ...t, name: 'Salon An' } : t)),
  });
  assert.equal(state.profile.greeting, 'Maria');
  assert.equal(state.profile.vision, 'groot');
  assert.equal(state.calmSpeech, true);
  const hair = startScenario(state, 'afspraak');
  assert.match(hair.conversation.subtitle, /Salon An/);
  assert.match(hair.conversation.subtitle, /Maria/);
  const forgotten = interpretUtterance(state, 'Wanneer komt Sofie langs?');
  assert.match(forgotten.conversation.subtitle, /Maria/);
});

test('medicatie: prompt, bevestigen en familiestatus', () => {
  let state = createInitialState();
  assert.equal(state.profile.takesMedication, true);
  const prompt = medicationPrompt(state);
  assert.ok(prompt);
  assert.match(prompt.text, /Tijd voor uw pilletjes van 08:00/);
  assert.match(prompt.text, /Bloeddruk/);
  assert.equal(medicationStatus(state).filter((m) => m.time === '08:00' && m.status === 'pending').length, 2);

  state = confirmMedication(state, true);
  assert.equal(medicationStatus(state).filter((m) => m.time === '08:00' && m.status === 'taken').length, 2);
  assert.equal(medicationPrompt(state), null);
  assert.ok(state.feed.some((f) => f.kind === 'medicatie'));

  state = applyLeefprofiel(state, { profile: { takesMedication: false } });
  assert.equal(medicationPrompt(state), null);
  const spoken = interpretUtterance(state, 'Heb ik mijn pilletjes al genomen?');
  assert.match(spoken.conversation.subtitle, /geen pilletjes/);
});

test('dieet lactosevrij past boodschappen aan', () => {
  let state = applyLeefprofiel(createInitialState(), { profile: { diet: ['lactosevrij'] } });
  state = startScenario(state, 'boodschappen');
  assert.match(state.conversation.subtitle, /lactosevrije melk/i);
  assert.match(state.conversation.subtitle, /lactosevrij/);
});

test('vergeetachtigheid: zelfde warme antwoord, familiesignaal volgt de schakelaar', () => {
  let state = createInitialState();
  const first = interpretUtterance(state, 'Wanneer komt Sofie langs?');
  const answer = sofieVisitAnswer(state);
  assert.equal(first.conversation.subtitle, answer);
  const second = interpretUtterance(first, 'Wanneer komt Sofie langs?');
  assert.equal(second.conversation.subtitle, answer);
  assert.equal(second.repeatedQuestions['sofie-visit'], 2);
  assert.ok(second.feed.some((f) => f.kind === 'geheugen'));

  let quiet = applyLeefprofiel(createInitialState(), { profile: { familySignalRepeats: false } });
  quiet = interpretUtterance(quiet, 'Wanneer komt Sofie langs?');
  quiet = interpretUtterance(quiet, 'Wanneer komt Sofie langs?');
  assert.equal(quiet.repeatedQuestions['sofie-visit'], 2);
  assert.equal(quiet.feed.some((f) => f.kind === 'geheugen'), false);
});

test('112-veiligheid is hardcoded buiten de AI-engine', async () => {
  const engineSrc = await readFile(path.join(root, 'js/engine.js'), 'utf8');
  const emergencySrc = await readFile(path.join(root, 'js/emergency.js'), 'utf8');
  const appSrc = await readFile(path.join(root, 'js/app.js'), 'utf8');
  assert.match(emergencySrc, /tel:112/);
  assert.match(emergencySrc, /Geen erkend personenalarm/);
  assert.doesNotMatch(emergencySrc, /from '\.\/engine\.js'/);
  assert.match(appSrc, /Noodgeval · Bel 112/);
  assert.match(appSrc, /openEmergencyModal/);
  assert.match(engineSrc, /isEmergencyUtterance/);
  const state = createInitialState();
  const model = emergencyModalModel(state);
  assert.equal(model.primaryLabel, 'Bel 112');
  assert.equal(model.disclaimer, EMERGENCY_DISCLAIMER);
  const spoken = interpretUtterance(state, 'Help, bel 112');
  assert.equal(spoken.openEmergency, true);
});

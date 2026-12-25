import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyLeefprofiel,
  confirmPending,
  createInitialState,
  findDuplicateItems,
  interpretUtterance,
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
  assert.ok(state.groceries.some((g) => g.label === 'Brood'));
  assert.ok(state.groceries.some((g) => g.label === 'Halfvolle melk'));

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
  const threshold = state.profile.approvalThreshold;
  assert.equal(threshold, 40);
  assert.equal(needsFamilyApproval(64, threshold), true);
  assert.equal(needsFamilyApproval(7.05, threshold), false);
  assert.equal(needsFamilyApproval(10, threshold, true), true);

  state = interpretUtterance(state, 'Ik wil een grote boodschappenlijst klaarzetten');
  assert.equal(state.pending?.kind, 'grocery');
  assert.ok(state.pending.total > threshold);
  const before = state.pendingApprovals.filter((p) => p.status === 'pending').length;
  state = confirmPending(state, true);
  const pending = state.pendingApprovals.filter((p) => p.status === 'pending');
  assert.equal(pending.length, before + 1);
  assert.ok(pending.some((p) => p.amount === 64 || p.amount > threshold));
  assert.match(state.conversation.subtitle, /vraagt Sofie eerst goedkeuring/);
  assert.match(state.conversation.subtitle, /niets automatisch betaald/);
  assert.equal(state.monthSpent, 86.4);
});

test('Leefprofiel live sync: aanspreekvorm en kapper wijzigen antwoorden meteen', () => {
  let state = createInitialState();
  state = applyLeefprofiel(state, {
    profile: { greeting: 'Maria', approvalThreshold: 55 },
    trusted: state.trusted.map((t) => (t.role === 'kapper' ? { ...t, name: 'Salon An' } : t)),
  });
  assert.equal(state.profile.greeting, 'Maria');
  assert.equal(state.profile.approvalThreshold, 55);
  assert.equal(state.profile.linked, true);

  const hair = startScenario(state, 'afspraak');
  assert.match(hair.conversation.subtitle, /Salon An/);
  assert.match(hair.conversation.subtitle, /Maria/);

  const forgotten = interpretUtterance(state, 'Wanneer komt Sofie langs?');
  assert.match(forgotten.conversation.subtitle, /Maria/);
  assert.doesNotMatch(forgotten.conversation.subtitle, /mevrouw Peeters/);
});

test('vergeetachtigheid: zelfde warme antwoord, teller loopt discreet op', () => {
  let state = createInitialState();
  const first = interpretUtterance(state, 'Wanneer komt Sofie langs?');
  const answer = sofieVisitAnswer(state);
  assert.equal(first.conversation.subtitle, answer);
  assert.equal(first.repeatedQuestions['sofie-visit'], 1);
  assert.doesNotMatch(first.conversation.subtitle, /vroeg u net|al gevraagd|opnieuw/i);

  const second = interpretUtterance(first, 'Wanneer komt Sofie langs?');
  assert.equal(second.conversation.subtitle, answer);
  assert.equal(second.repeatedQuestions['sofie-visit'], 2);
  assert.ok(second.feed.some((f) => f.kind === 'geheugen' && /geen medische of dementiediagnose/i.test(f.detail)));

  const third = interpretUtterance(second, 'Wanneer komt Sofie langs aub?');
  assert.equal(third.conversation.subtitle, answer);
  assert.equal(third.repeatedQuestions['sofie-visit'], 3);
});

test('112-veiligheid is hardcoded buiten de AI-engine', async () => {
  const engineSrc = await readFile(path.join(root, 'js/engine.js'), 'utf8');
  const emergencySrc = await readFile(path.join(root, 'js/emergency.js'), 'utf8');
  const appSrc = await readFile(path.join(root, 'js/app.js'), 'utf8');

  assert.match(emergencySrc, /tel:112/);
  assert.match(emergencySrc, /Geen erkend personenalarm/);
  assert.doesNotMatch(emergencySrc, /from '\.\/engine\.js'/);
  assert.match(appSrc, /Noodgeval — Bel 112/);
  assert.match(appSrc, /openEmergencyModal/);
  assert.match(engineSrc, /isEmergencyUtterance/);

  assert.equal(isEmergencyUtterance('Bel 112'), true);
  const state = createInitialState();
  const model = emergencyModalModel(state);
  assert.equal(model.primaryLabel, 'Bel 112');
  assert.equal(model.telHref, 'tel:112');
  assert.equal(model.disclaimer, EMERGENCY_DISCLAIMER);
  assert.equal(model.outsideAi, true);
  assert.deepEqual(model.notify[0], 'Sofie Peeters');

  const spoken = interpretUtterance(state, 'Help, bel 112');
  assert.equal(spoken.openEmergency, true);
  assert.equal(spoken.pending, null);
  assert.match(spoken.conversation.subtitle, /Bel 112/);
});

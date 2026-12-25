/** Hardcoded noodflow — volledig buiten de AI-agent. */

export const EMERGENCY_DISCLAIMER = 'Geen erkend personenalarm';

export const EMERGENCY = Object.freeze({
  title: 'Noodgeval',
  primaryLabel: 'Bel 112',
  telHref: 'tel:112',
  alarmCentreLabel: 'Simulatie: erkend alarmcentrale (niet actief in deze demo)',
  disclaimer: EMERGENCY_DISCLAIMER,
  notifyLabels: Object.freeze(['Sofie Peeters', 'vast noodcontact']),
});

export function isEmergencyUtterance(text) {
  const n = String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
  return (
    /\b112\b/.test(n) ||
    /\bnood(geval|knop|situatie)?\b/.test(n) ||
    /\bbel\s+(de\s+)?hulpdienst/.test(n) ||
    /\bik heb hulp nodig nu\b/.test(n)
  );
}

export function emergencyModalModel(state) {
  const daughter = state?.contacts?.daughter?.name || EMERGENCY.notifyLabels[0];
  const fixed = state?.contacts?.emergency?.name || EMERGENCY.notifyLabels[1];
  return {
    title: EMERGENCY.title,
    primaryLabel: EMERGENCY.primaryLabel,
    telHref: EMERGENCY.telHref,
    alarmCentreLabel: EMERGENCY.alarmCentreLabel,
    disclaimer: EMERGENCY_DISCLAIMER,
    notify: [daughter, fixed],
    outsideAi: true,
  };
}

export function buildEmergencyFeedItem(state, now = new Date()) {
  const model = emergencyModalModel(state);
  return {
    id: 'em-' + now.getTime(),
    at: now.toISOString(),
    kind: 'nood',
    title: 'Noodknop gebruikt',
    detail:
      'Maria opende de noodknop. Eerst Bel 112. Daarna verwittigd: ' +
      model.notify.join(' en ') +
      '. ' +
      EMERGENCY_DISCLAIMER +
      '.',
    outsideAi: true,
  };
}

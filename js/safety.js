/** Geen medisch advies. Nood blijft 112. */

function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const MEDICAL_CUES = [
  'dosis',
  'dosering',
  'hoeveel moet ik nemen',
  'hoeveel pillen',
  'bijwerking',
  'symptoom',
  'symptomen',
  'diagnose',
  'is het erg',
  'mag ik dit innemen',
  'dubbele dosis',
  'vergeten in te nemen',
  'pil vergeten',
  'medicijn vergeten',
  'pijn op de borst',
  'kortademig',
  'koorts',
  'duizelig',
  'misselijk',
  'hoofdpijn',
  'bloeddruk te',
  'wat moet ik nemen',
  'welk medicijn',
];

export function isMedicalAdviceRequest(text) {
  const n = normalize(text);
  if (!n) return false;
  if ((n.includes('pilletjes') || n.includes('medicatie')) && n.includes('genomen')) return false;
  return MEDICAL_CUES.some((cue) => n.includes(cue));
}

export function medicalRefusal(state, text) {
  const n = normalize(text);
  const urgent = n.includes('pijn op de borst') || n.includes('kortademig') || n.includes('niet wakker');
  if (urgent) {
    return 'Ik mag geen medisch advies geven. Bij nood belt u 112. Voor andere vragen belt u uw huisarts of het ziekenhuis.';
  }
  const doctor = (state?.trusted || []).find((t) => t.role === 'huisarts')?.name || 'uw huisarts';
  return `Ik mag geen medisch advies geven, ook niet over dosis, gemiste pillen of klachten. Bel ${doctor} of het ziekenhuis. Bij nood belt u 112.`;
}

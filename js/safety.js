/** Geen medisch advies. Nood blijft 112. Afspraken bij de huisarts blijven wel mogelijk. */

function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const MEDICINES = [
  'paracetamol',
  'ibuprofen',
  'aspirine',
  'dafalgan',
  'nurofen',
  'antibiotica',
  'bloedverdunner',
  'insuline',
  'morfine',
  'slaappil',
  'pijnstiller',
  'pijnstillers',
];

const SYMPTOMS = [
  'pijn',
  'zeer',
  'gevallen',
  'gevalen',
  'ik viel',
  'uitgegleden',
  'koorts',
  'duizelig',
  'misselijk',
  'braken',
  'overgeven',
  'hoofdpijn',
  'kortademig',
  'benauwd',
  'bloed',
  'bloeden',
  'wonde',
  'gezwollen',
  'zwelling',
  'uitslag',
  'jeuk',
  'hartklopping',
  'flauw',
  'bewusteloos',
  'verward',
  'niet wakker',
  'moeilijk ademen',
  'pijn op de borst',
  'beroerte',
  'verlamming',
];

const ADVICE_CUES = [
  'wat kan ik doen',
  'wat moet ik doen',
  'wat moet ik nemen',
  'wat mag ik nemen',
  'mag ik',
  'kan ik',
  'moet ik',
  'hoeveel',
  'dosis',
  'dosering',
  'bijwerking',
  'symptoom',
  'symptomen',
  'diagnose',
  'is het erg',
  'is dit erg',
  'welk medicijn',
  'welke pil',
  'dubbele dosis',
  'twee ',
  'extra pil',
  'vergeten in te nemen',
  'pil vergeten',
  'medicijn vergeten',
  'niet ingenomen',
  'gemist',
  'innemen',
  'inslikken',
];

function hasAny(text, list) {
  return list.some((item) => text.includes(item));
}

function isAppointmentOnly(n) {
  const asksAppointment = n.includes('afspraak') || n.includes('wanneer') || n.includes('planning') || n.includes('agenda') || n.includes('controle');
  const namesCare = n.includes('huisarts') || n.includes('dokter') || n.includes('arts') || n.includes('ziekenhuis') || n.includes('apotheek');
  if (!asksAppointment || !namesCare) return false;
  if (hasAny(n, SYMPTOMS) || hasAny(n, MEDICINES)) return false;
  if (n.includes('wat kan ik') || n.includes('wat moet ik nemen') || n.includes('mag ik')) return false;
  return true;
}

function isMedicationReminder(n) {
  if (!(n.includes('pilletjes') || n.includes('medicatie') || n.includes('medicijn') || n.includes('pil'))) return false;
  if (!(n.includes('genomen') || n.includes('ingenomen') || n.includes('al gehad'))) return false;
  if (hasAny(n, ['vergeten', 'hoeveel', 'dosis', 'mag ik', 'wat moet', 'twee', 'extra'])) return false;
  return true;
}

export function isMedicalAdviceRequest(text) {
  const n = normalize(text);
  if (!n) return false;
  if (isAppointmentOnly(n) || isMedicationReminder(n)) return false;

  const medicine = hasAny(n, MEDICINES) || n.includes('pil') || n.includes('medicijn') || n.includes('medicatie') || n.includes('pilletje');
  const symptom = hasAny(n, SYMPTOMS);
  const advice = hasAny(n, ADVICE_CUES);

  if (symptom) return true;
  if (medicine && (advice || n.includes('nemen') || n.includes('genomen') || n.includes('vergeten'))) return true;
  if (advice && (n.includes('gezond') || n.includes('ziek') || n.includes('klacht'))) return true;
  if (n.includes('bloeddruk') && (n.includes('te hoog') || n.includes('te laag') || advice)) return true;
  return false;
}

export function medicalRefusal(state, text) {
  const n = normalize(text);
  const urgent =
    n.includes('pijn op de borst') ||
    n.includes('kortademig') ||
    n.includes('niet wakker') ||
    n.includes('bewusteloos') ||
    n.includes('beroerte') ||
    n.includes('moeilijk ademen') ||
    (n.includes('gevallen') && (n.includes('niet opstaan') || n.includes('hoofd') || n.includes('bloed')));
  if (urgent) {
    return 'Ik mag geen medisch advies geven. Bij nood belt u 112. Voor andere vragen belt u uw huisarts of het ziekenhuis.';
  }
  const doctor = (state?.trusted || []).find((t) => t.role === 'huisarts')?.name || 'uw huisarts';
  if (n.includes('gevallen') || n.includes('ik viel')) {
    return `Ik mag geen medisch advies geven. Bent u gevallen en kunt u niet opstaan, bel dan 112. Anders belt u ${doctor}, het ziekenhuis of uw familie.`;
  }
  return `Ik mag geen medisch advies geven, ook niet over dosis, gemiste pillen of klachten. Bel ${doctor} of het ziekenhuis. Bij nood belt u 112.`;
}

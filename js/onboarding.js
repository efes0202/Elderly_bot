/** Verplichte intakevragenlijst — antwoorden worden het leefprofiel. */

export const ONBOARDING_STEPS = [
  { id: 'persoon', title: 'Persoon' },
  { id: 'zintuigen', title: 'Stem & zintuigen' },
  { id: 'medicatie', title: 'Medicatie' },
  { id: 'geheugen', title: 'Geheugen' },
  { id: 'zorg', title: 'Huisarts & apotheek' },
  { id: 'familie', title: 'Familie' },
  { id: 'aanbieders', title: 'Vertrouwde personen' },
  { id: 'dagritme', title: 'Dagritme' },
  { id: 'grenzen', title: 'Budget & familie' },
  { id: 'overzicht', title: 'Overzicht' },
];

export function emptyAnswers() {
  return {
    fullName: '',
    greeting: '',
    age: '',
    address: '',
    city: '',
    tone: '',
    speechRate: '',
    hearing: '',
    vision: '',
    takesMedication: '',
    medications: [{ name: '', dose: '', time: '', moment: '', instruction: '' }],
    medReminderOn: '',
    notifyFamilyIfUnconfirmed: '',
    forgetfulness: '',
    antiDuplicate: '',
    dayOverviewRepeat: '',
    familySignalRepeats: '',
    gpMode: '',
    gpName: '',
    gpPhone: '',
    gpAddress: '',
    gpEmail: '',
    pharmacyMode: '',
    pharmacyName: '',
    pharmacyPhone: '',
    pharmacyAddress: '',
    pharmacyEmail: '',
    familyName: '',
    familyRelation: '',
    familyPhone: '',
    familyEmail: '',
    emergencyName: '',
    emergencyRelation: '',
    emergencyPhone: '',
    emergencyEmail: '',
    hairdresserMode: '',
    hairdresserName: '',
    hairdresserPhone: '',
    hairdresserAddress: '',
    hairdresserEmail: '',
    supermarketMode: '',
    supermarketName: '',
    supermarketPhone: '',
    supermarketAddress: '',
    supermarketEmail: '',
    favoriteProducts: '',
    handymanMode: '',
    handymanName: '',
    handymanPhone: '',
    neighborMode: '',
    neighborName: '',
    neighborPhone: '',
    wakeTime: '',
    napStart: '',
    napEnd: '',
    sleepTime: '',
    hobbies: '',
    dietChoice: '',
    diet: [],
    allergies: '',
    mobility: '',
    homeNotes: '',
    approvalThreshold: '',
    monthlyBudget: '',
    familySeesMeds: '',
    familySeesAgenda: '',
    familySeesSpending: '',
    familySeesMemory: '',
    approverName: '',
  };
}

export function sampleAnswers() {
  return {
    ...emptyAnswers(),
    fullName: 'Maria Peeters',
    greeting: 'mevrouw Peeters',
    age: '81',
    address: 'Gitschotellei 12, 2600 Berchem',
    city: 'Berchem, Antwerpen',
    tone: 'warm',
    speechRate: 'rustig',
    hearing: 'slechthorend',
    vision: 'normaal',
    takesMedication: 'ja',
    medications: [
      { name: 'Bloeddruk (Lisinopril)', dose: '1 tablet', time: '08:00', moment: 'bij ontbijt', instruction: 'met een glas water' },
      { name: 'Vitamine D', dose: '1 capsule', time: '08:00', moment: 'bij ontbijt', instruction: 'bij het ontbijt' },
      { name: 'Bloedverdunner', dose: '1 tablet', time: '20:00', moment: 'bij avondeten', instruction: 'met een glas water' },
    ],
    medReminderOn: 'ja',
    notifyFamilyIfUnconfirmed: 'ja',
    forgetfulness: 'licht',
    antiDuplicate: 'ja',
    dayOverviewRepeat: 'ja',
    familySignalRepeats: 'ja',
    gpMode: 'ja',
    gpName: 'Dr. De Smet',
    gpPhone: '03 000 00 02',
    gpAddress: 'Statiestraat 21, 2600 Berchem',
    pharmacyMode: 'ja',
    pharmacyName: 'Apotheek Groenplaats',
    pharmacyPhone: '03 000 00 03',
    pharmacyAddress: 'Groenplaats 4, 2000 Antwerpen',
    familyName: 'Sofie Peeters',
    familyRelation: 'dochter',
    familyPhone: '0470 00 00 01',
    emergencyName: 'Rita Vermeulen',
    emergencyRelation: 'buurvrouw',
    emergencyPhone: '0470 00 00 02',
    hairdresserMode: 'ja',
    hairdresserName: 'Salon Lut',
    hairdresserPhone: '03 000 00 01',
    hairdresserAddress: 'Driekoningenstraat 8, 2600 Berchem',
    supermarketMode: 'ja',
    supermarketName: 'Colruyt Collect&Go Berchem',
    supermarketPhone: '03 000 00 04',
    supermarketAddress: 'Fruithoflaan 15, 2600 Berchem',
    favoriteProducts: 'brood, halfvolle melk, aardbeien',
    handymanMode: 'nvt',
    neighborMode: 'ja',
    neighborName: 'Rita Vermeulen',
    neighborPhone: '0470 00 00 02',
    wakeTime: '07:30',
    napStart: '13:30',
    napEnd: '15:00',
    sleepTime: '22:00',
    hobbies: 'tuinieren en kruiswoordraadsels',
    dietChoice: 'ja',
    diet: ['zoutarm'],
    allergies: 'geen',
    mobility: 'rollator',
    homeNotes: 'Geef extra tijd om de deur open te doen.',
    approvalThreshold: '40',
    monthlyBudget: '250',
    familySeesMeds: 'ja',
    familySeesAgenda: 'ja',
    familySeesSpending: 'ja',
    familySeesMemory: 'ja',
    approverName: 'Sofie Peeters',
  };
}

function filled(v) {
  return String(v ?? '').trim().length > 0;
}

function yesNo(v) {
  return v === 'ja' || v === 'nee';
}

function providerOk(answers, modeKey, nameKey) {
  if (answers[modeKey] === 'nvt') return true;
  if (answers[modeKey] === 'ja') return filled(answers[nameKey]);
  return false;
}

export function validateStep(answers, stepId) {
  const a = answers || emptyAnswers();
  const errors = [];
  const need = (ok, msg) => { if (!ok) errors.push(msg); };

  if (stepId === 'persoon') {
    need(filled(a.fullName), 'Vul de volledige naam in.');
    need(filled(a.greeting), 'Vul in hoe we de persoon aanspreken.');
    need(filled(a.age) && Number(a.age) >= 50, 'Vul een leeftijd in.');
    need(filled(a.address), 'Vul het adres in.');
    need(filled(a.city), 'Vul de gemeente in.');
  }
  if (stepId === 'zintuigen') {
    need(a.tone === 'warm' || a.tone === 'kort', 'Kies een toon.');
    need(a.speechRate === 'rustig' || a.speechRate === 'normaal', 'Kies een spreektempo.');
    need(a.hearing === 'goed' || a.hearing === 'slechthorend', 'Kies het gehoor.');
    need(a.vision === 'normaal' || a.vision === 'groot', 'Kies het zicht.');
  }
  if (stepId === 'medicatie') {
    need(yesNo(a.takesMedication), 'Geef aan of de persoon medicatie neemt.');
    if (a.takesMedication === 'ja') {
      const meds = a.medications || [];
      need(meds.length > 0, 'Voeg minstens één medicament toe.');
      meds.forEach((m, i) => {
        need(filled(m.name), `Vul de naam van medicament ${i + 1} in.`);
        need(filled(m.dose), `Vul de dosis van medicament ${i + 1} in.`);
        need(filled(m.time), `Vul het tijdstip van medicament ${i + 1} in.`);
      });
      need(yesNo(a.medReminderOn), 'Kies of de AI moet herinneren.');
      need(yesNo(a.notifyFamilyIfUnconfirmed), 'Kies of familie verwittigd wordt.');
    }
  }
  if (stepId === 'geheugen') {
    need(['niet', 'licht', 'snel'].includes(a.forgetfulness), 'Kies de mate van vergeetachtigheid.');
    need(yesNo(a.antiDuplicate), 'Kies of anti-dubbelbeveiliging aan staat.');
    need(yesNo(a.dayOverviewRepeat), 'Kies of het dagoverzicht herhaald wordt.');
    need(yesNo(a.familySignalRepeats), 'Kies of familie een discreet signaal krijgt.');
  }
  if (stepId === 'zorg') {
    need(providerOk(a, 'gpMode', 'gpName'), 'Vul de huisarts in of kies niet van toepassing.');
    need(providerOk(a, 'pharmacyMode', 'pharmacyName'), 'Vul de apotheek in of kies niet van toepassing.');
  }
  if (stepId === 'familie') {
    need(filled(a.familyName), 'Vul een familielid in.');
    need(filled(a.familyRelation), 'Vul de relatie in.');
    need(filled(a.familyPhone), 'Vul het telefoonnummer van familie in.');
    need(filled(a.emergencyName), 'Vul een noodcontact in.');
    need(filled(a.emergencyRelation), 'Vul de relatie van het noodcontact in.');
    need(filled(a.emergencyPhone), 'Vul het telefoonnummer van het noodcontact in.');
  }
  if (stepId === 'aanbieders') {
    need(providerOk(a, 'hairdresserMode', 'hairdresserName'), 'Vul de kapper in of kies niet van toepassing.');
    need(providerOk(a, 'supermarketMode', 'supermarketName'), 'Vul de supermarkt in of kies niet van toepassing.');
    if (a.supermarketMode === 'ja') need(filled(a.favoriteProducts), 'Vul favoriete producten in.');
    need(providerOk(a, 'handymanMode', 'handymanName'), 'Vul de klusjesman in of kies niet van toepassing.');
    need(providerOk(a, 'neighborMode', 'neighborName'), 'Vul een buur of vriend in of kies niet van toepassing.');
  }
  if (stepId === 'dagritme') {
    need(filled(a.wakeTime), 'Vul de opstaantijd in.');
    need(filled(a.napStart) && filled(a.napEnd), 'Vul het middagdutje in, of dezelfde tijd als er geen dutje is.');
    need(filled(a.sleepTime), 'Vul de slaaptijd in.');
    need(filled(a.hobbies), 'Vul interesses of hobby’s in.');
    need(a.dietChoice === 'geen' || (a.dietChoice === 'ja' && (a.diet || []).length > 0), 'Kies het dieet, of geef aan dat er geen bijzonder dieet is.');
    need(filled(a.allergies), 'Vul allergieën in, of schrijf “geen”.');
    need(['te-voet', 'rollator', 'rolstoel', 'vervoer'].includes(a.mobility), 'Kies de mobiliteit.');
    need(filled(a.homeNotes), 'Vul huisnotities in, of schrijf “geen”.');
  }
  if (stepId === 'grenzen') {
    need(filled(a.approvalThreshold) && Number(a.approvalThreshold) >= 0, 'Vul de goedkeuringsdrempel in.');
    need(filled(a.monthlyBudget) && Number(a.monthlyBudget) >= 0, 'Vul het maandbudget in.');
    need(yesNo(a.familySeesMeds), 'Kies of familie medicatie mag zien.');
    need(yesNo(a.familySeesAgenda), 'Kies of familie de agenda mag zien.');
    need(yesNo(a.familySeesSpending), 'Kies of familie uitgaven mag zien.');
    need(yesNo(a.familySeesMemory), 'Kies of familie geheugensteun mag zien.');
    need(filled(a.approverName), 'Vul in wie mag goedkeuren.');
  }
  return { ok: errors.length === 0, errors };
}

export function validateAll(answers) {
  const errors = [];
  for (const step of ONBOARDING_STEPS) {
    if (step.id === 'overzicht') continue;
    errors.push(...validateStep(answers, step.id).errors);
  }
  return { ok: errors.length === 0, errors };
}

export function isOnboardingComplete(state) {
  return !!(state && (state.version === 3 || state.version === 4 || state.version === 5) && state.onboarding?.complete && validateAll(state.onboarding.answers).ok);
}

function providerEntry(answers, modeKey, role, nameKey, phoneKey, addressKey, emailKey) {
  if (answers[modeKey] !== 'ja') return null;
  return {
    id: 't-' + role,
    role,
    name: String(answers[nameKey] || '').trim(),
    phone: String(answers[phoneKey] || '').trim(),
    address: String(answers[addressKey] || '').trim(),
    email: String(answers[emailKey] || '').trim(),
  };
}

export function answersToProfilePatch(answers) {
  const a = { ...emptyAnswers(), ...answers };
  const trusted = [
    providerEntry(a, 'gpMode', 'huisarts', 'gpName', 'gpPhone', 'gpAddress', 'gpEmail'),
    providerEntry(a, 'pharmacyMode', 'apotheek', 'pharmacyName', 'pharmacyPhone', 'pharmacyAddress', 'pharmacyEmail'),
    providerEntry(a, 'hairdresserMode', 'kapper', 'hairdresserName', 'hairdresserPhone', 'hairdresserAddress', 'hairdresserEmail'),
    providerEntry(a, 'supermarketMode', 'supermarkt', 'supermarketName', 'supermarketPhone', 'supermarketAddress', 'supermarketEmail'),
    providerEntry(a, 'handymanMode', 'klusjesman', 'handymanName', 'handymanPhone', 'handymanAddress'),
    providerEntry(a, 'neighborMode', 'buur', 'neighborName', 'neighborPhone', 'neighborAddress'),
  ].filter(Boolean);

  const medications =
    a.takesMedication === 'ja'
      ? (a.medications || []).map((m, i) => ({
          id: m.id || 'med-' + (i + 1),
          name: String(m.name || '').trim(),
          dose: String(m.dose || '').trim(),
          time: String(m.time || '').trim(),
          moment: String(m.moment || '').trim(),
          instruction: String(m.instruction || '').trim(),
        }))
      : [];

  return {
    profile: {
      fullName: a.fullName.trim(),
      greeting: a.greeting.trim(),
      age: Number(a.age),
      address: a.address.trim(),
      city: a.city.trim(),
      tone: a.tone,
      speechRate: a.speechRate,
      hearing: a.hearing,
      vision: a.vision,
      takesMedication: a.takesMedication === 'ja',
      medReminderOn: a.takesMedication === 'ja' ? a.medReminderOn === 'ja' : false,
      notifyFamilyIfUnconfirmed: a.takesMedication === 'ja' ? a.notifyFamilyIfUnconfirmed === 'ja' : false,
      forgetfulness: a.forgetfulness,
      antiDuplicate: a.antiDuplicate === 'ja',
      dayOverviewRepeat: a.dayOverviewRepeat === 'ja',
      familySignalRepeats: a.familySignalRepeats === 'ja',
      wakeTime: a.wakeTime,
      napStart: a.napStart,
      napEnd: a.napEnd,
      sleepTime: a.sleepTime,
      hobbies: a.hobbies.trim(),
      diet: a.dietChoice === 'ja' ? [...(a.diet || [])] : [],
      allergies: a.allergies.trim(),
      mobility: a.mobility,
      homeNotes: a.homeNotes.trim(),
      favoriteProducts: a.favoriteProducts.trim(),
      approvalThreshold: Number(a.approvalThreshold),
      monthlyBudget: Number(a.monthlyBudget),
      familySeesMeds: a.familySeesMeds === 'ja',
      familySeesAgenda: a.familySeesAgenda === 'ja',
      familySeesSpending: a.familySeesSpending === 'ja',
      familySeesMemory: a.familySeesMemory === 'ja',
      digestRecipient: a.familyName.trim(),
      approver: a.approverName.trim(),
      medicationReminderTime: medications[0]?.time || '',
      linked: true,
    },
    medications,
    trusted,
    contacts: {
      family: {
        name: a.familyName.trim(),
        relation: a.familyRelation.trim(),
        phone: a.familyPhone.trim(),
        email: String(a.familyEmail || '').trim(),
      },
      daughter: {
        name: a.familyName.trim(),
        relation: a.familyRelation.trim(),
        phone: a.familyPhone.trim(),
        email: String(a.familyEmail || '').trim(),
      },
      emergency: {
        name: a.emergencyName.trim(),
        relation: a.emergencyRelation.trim(),
        phone: a.emergencyPhone.trim(),
        email: String(a.emergencyEmail || '').trim(),
      },
    },
    calmSpeech: a.speechRate === 'rustig' || a.hearing === 'slechthorend',
  };
}

export function profileToAnswers(state) {
  const p = state.profile || {};
  const byRole = (role) => (state.trusted || []).find((t) => t.role === role);
  const mode = (role) => (byRole(role) ? 'ja' : 'nvt');
  const fam = state.contacts?.family || state.contacts?.daughter || {};
  const em = state.contacts?.emergency || {};
  return {
    ...emptyAnswers(),
    fullName: p.fullName || '',
    greeting: p.greeting || '',
    age: p.age ? String(p.age) : '',
    address: p.address || '',
    city: p.city || '',
    tone: p.tone || '',
    speechRate: p.speechRate || '',
    hearing: p.hearing || '',
    vision: p.vision || '',
    takesMedication: p.takesMedication ? 'ja' : 'nee',
    medications: (state.medications || []).length
      ? state.medications.map((m) => ({ ...m }))
      : [{ name: '', dose: '', time: '', moment: '', instruction: '' }],
    medReminderOn: p.medReminderOn ? 'ja' : 'nee',
    notifyFamilyIfUnconfirmed: p.notifyFamilyIfUnconfirmed ? 'ja' : 'nee',
    forgetfulness: p.forgetfulness || '',
    antiDuplicate: p.antiDuplicate ? 'ja' : 'nee',
    dayOverviewRepeat: p.dayOverviewRepeat ? 'ja' : 'nee',
    familySignalRepeats: p.familySignalRepeats ? 'ja' : 'nee',
    gpMode: mode('huisarts'),
    gpName: byRole('huisarts')?.name || '',
    gpPhone: byRole('huisarts')?.phone || '',
    gpAddress: byRole('huisarts')?.address || '',
    gpEmail: byRole('huisarts')?.email || '',
    pharmacyMode: mode('apotheek'),
    pharmacyName: byRole('apotheek')?.name || '',
    pharmacyPhone: byRole('apotheek')?.phone || '',
    pharmacyAddress: byRole('apotheek')?.address || '',
    pharmacyEmail: byRole('apotheek')?.email || '',
    familyName: fam.name || '',
    familyRelation: fam.relation || '',
    familyPhone: fam.phone || '',
    familyEmail: fam.email || '',
    emergencyName: em.name || '',
    emergencyRelation: em.relation || '',
    emergencyPhone: em.phone || '',
    emergencyEmail: em.email || '',
    hairdresserMode: mode('kapper'),
    hairdresserName: byRole('kapper')?.name || '',
    hairdresserPhone: byRole('kapper')?.phone || '',
    hairdresserAddress: byRole('kapper')?.address || '',
    supermarketMode: mode('supermarkt'),
    supermarketName: byRole('supermarkt')?.name || '',
    supermarketPhone: byRole('supermarkt')?.phone || '',
    supermarketAddress: byRole('supermarkt')?.address || '',
    favoriteProducts: p.favoriteProducts || '',
    handymanMode: mode('klusjesman'),
    handymanName: byRole('klusjesman')?.name || '',
    handymanPhone: byRole('klusjesman')?.phone || '',
    neighborMode: mode('buur'),
    neighborName: byRole('buur')?.name || '',
    neighborPhone: byRole('buur')?.phone || '',
    wakeTime: p.wakeTime || '',
    napStart: p.napStart || '',
    napEnd: p.napEnd || '',
    sleepTime: p.sleepTime || '',
    hobbies: p.hobbies || '',
    dietChoice: (p.diet || []).length ? 'ja' : 'geen',
    diet: [...(p.diet || [])],
    allergies: p.allergies || '',
    mobility: p.mobility || '',
    homeNotes: p.homeNotes || '',
    approvalThreshold: p.approvalThreshold != null ? String(p.approvalThreshold) : '',
    monthlyBudget: p.monthlyBudget != null ? String(p.monthlyBudget) : '',
    familySeesMeds: p.familySeesMeds ? 'ja' : 'nee',
    familySeesAgenda: p.familySeesAgenda ? 'ja' : 'nee',
    familySeesSpending: p.familySeesSpending ? 'ja' : 'nee',
    familySeesMemory: p.familySeesMemory ? 'ja' : 'nee',
    approverName: p.approver || '',
  };
}

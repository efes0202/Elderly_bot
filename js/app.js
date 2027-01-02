import { loadState, saveState, clearState } from './state.js';
import {
  addFamilyMessage,
  addFriend,
  addFriendMessage,
  applyOnboardingAnswers,
  confirmMedication,
  confirmPending,
  dayOverviewText,
  euro,
  familyDisplayName,
  formatWhen,
  greetingName,
  interpretUtterance,
  medicationPrompt,
  medicationStatus,
  monthSummary,
  removeFriend,
  setApprovalDecision,
  setFriendStatus,
  startScenario,
  upsertCalendarEvent,
} from './engine.js';
import { startDemoPersona } from './demo.js';
import { draftForState, draftStatusText } from './mail.js';
import {
  emptyAnswers,
  isOnboardingComplete,
  ONBOARDING_STEPS,
  profileToAnswers,
  validateAll,
  validateStep,
} from './onboarding.js';
import { emergencyModalModel, buildEmergencyFeedItem, EMERGENCY_DISCLAIMER } from './emergency.js';
import { speakDutch, startListening, stopSpeaking, recognitionSupported } from './speech.js';
import { ensureSocialState } from './demo.js';
import { mergeHousehold } from './merge.js';
import {
  createAccessLink,
  guestAction,
  guestLink,
  listAccessLinks,
  loadGuest,
  pullOwnerState,
  revokeAccessLink,
  syncConfigured,
  syncOwner,
  syncStatusText,
} from './sync.js';

const app = document.getElementById('app');
const toastEl = document.getElementById('toast');
const modalRoot = document.getElementById('modalRoot');

let state = loadState();
let listening = false;
let speaking = false;
let recognizer = null;
let toastTimer = 0;
let stepErrors = [];
let undoState = null;
let seniorPanel = 'home';
let lastSync = null;
let syncTimer = 0;
let pollTimer = 0;
let accessLinks = [];
let guest = null;
let guestView = null;
let guestError = '';
let lastCreatedUrl = '';
let typeOpen = false;
let thinking = false;
let selectedPersonId = '';
let menuOpen = false;

function persist() {
  const result = saveState(state);
  if (!result.ok) toast('Opslaan in deze browser is niet gelukt. De antwoorden blijven alleen in dit venster.');
  scheduleSync();
  return result.ok;
}

function scheduleSync() {
  if (!syncConfigured() || guest) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(async () => {
    lastSync = await syncOwner(state);
    if (lastSync.ok && lastSync.state) {
      state = mergeHousehold(state, lastSync.state);
      saveState(state);
    }
    const status = document.getElementById('syncStatus');
    if (status) status.textContent = syncStatusText(lastSync);
  }, 400);
}

function userIsTyping() {
  const el = document.activeElement;
  return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA');
}

async function pollRemote() {
  if (!syncConfigured()) return;
  if (guest) {
    const loaded = await loadGuest(guest);
    if (!loaded.ok) {
      guestError = 'Deze link werkt niet meer. Vraag een nieuwe link.';
      guestView = null;
    } else {
      guestError = '';
      const before = JSON.stringify(guestView);
      guestView = loaded.data;
      if (before !== JSON.stringify(guestView) && !userIsTyping()) render();
    }
    return;
  }
  if (!isOnboardingComplete(state)) return;
  const pulled = await pullOwnerState();
  if (!pulled.ok) return;
  if (!pulled.state) {
    lastSync = await syncOwner(state);
    if (lastSync.ok && lastSync.state) {
      state = mergeHousehold(state, lastSync.state);
      saveState(state);
    }
    return;
  }
  const merged = mergeHousehold(state, pulled.state);
  const changed =
    JSON.stringify(merged.familyMessages) !== JSON.stringify(state.familyMessages) ||
    JSON.stringify(merged.friendMessages) !== JSON.stringify(state.friendMessages) ||
    JSON.stringify(merged.friends) !== JSON.stringify(state.friends) ||
    JSON.stringify(merged.pendingApprovals) !== JSON.stringify(state.pendingApprovals) ||
    JSON.stringify(merged.requests) !== JSON.stringify(state.requests);
  if (!changed) return;
  state = merged;
  saveState(state);
  if (!userIsTyping()) render();
}

function startPolling() {
  if (pollTimer || !syncConfigured()) return;
  pollTimer = setInterval(() => {
    if (document.visibilityState === 'visible') pollRemote();
  }, 8000);
}

function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
}

function gated() {
  return !isOnboardingComplete(state);
}

function setView(view) {
  if (gated()) return;
  menuOpen = false;
  seniorPanel = 'home';
  selectedPersonId = '';
  state = { ...state, view };
  persist();
  render();
}

function applyEngine(next, { speak = true } = {}) {
  undoState = structuredClone(state);
  const openEmergency = next.openEmergency;
  const openEmailConfirm = next.openEmailConfirm;
  delete next.openEmergency;
  delete next.openEmailConfirm;
  state = next;
  persist();
  render();
  if (openEmergency) {
    openEmergencyModal();
    return;
  }
  if (openEmailConfirm && state.emailDraft) {
    openEmailModal(state.emailDraft);
  }
  if (speak && state.conversation?.subtitle) speakReply(state.conversation.subtitle);
}

function speakReply(text) {
  stopSpeaking();
  speaking = true;
  renderSpeechChrome();
  const hearingSlow = state.profile?.hearing === 'slechthorend';
  speakDutch(text, {
    muted: state.muted,
    volume: state.volume,
    calm: state.calmSpeech || hearingSlow,
    rate: hearingSlow ? 0.72 : state.calmSpeech ? 0.82 : 1,
    onend: () => {
      speaking = false;
      renderSpeechChrome();
    },
  });
}

function paintEldyEyes(mode) {
  const left = document.querySelector('.eldy-eye.left');
  const right = document.querySelector('.eldy-eye.right');
  if (!left || !right) return;
  const setEye = (el, cx, cy, rx, ry, rot) => {
    el.setAttribute('cx', String(cx));
    el.setAttribute('cy', String(cy));
    el.setAttribute('rx', String(rx));
    el.setAttribute('ry', String(ry));
    el.setAttribute('transform', `rotate(${rot} ${cx} ${cy})`);
  };
  if (mode === 'listening') {
    setEye(left, 62, 78, 8.5, 14, -28);
    setEye(right, 96, 66, 8.5, 14, -28);
  } else if (mode === 'thinking') {
    setEye(left, 64, 82, 6.5, 6.5, -18);
    setEye(right, 96, 70, 6.5, 6.5, -18);
  } else if (mode === 'speaking') {
    setEye(left, 62, 80, 11, 7.5, -16);
    setEye(right, 96, 68, 11, 7.5, -16);
  } else {
    setEye(left, 64, 80, 7.5, 12, -30);
    setEye(right, 98, 68, 7.5, 12, -30);
  }
}

function renderSpeechChrome() {
  const btn = document.getElementById('speechBtn');
  const status = document.getElementById('speechStatus');
  if (!btn || !status) return;
  const mode = listening ? 'listening' : thinking ? 'thinking' : speaking ? 'speaking' : 'idle';
  btn.classList.toggle('listening', mode === 'listening');
  btn.classList.toggle('thinking', mode === 'thinking');
  btn.classList.toggle('speaking', mode === 'speaking');
  btn.setAttribute('aria-pressed', listening ? 'true' : 'false');
  paintEldyEyes(mode);
  if (mode === 'listening') {
    status.textContent = 'Eldy luistert. Tik nog eens om te stoppen.';
    btn.setAttribute('aria-label', 'Eldy luistert. Tik nog eens om te stoppen.');
  } else if (mode === 'thinking') {
    status.textContent = 'Eldy denkt even na…';
    btn.setAttribute('aria-label', 'Eldy denkt even na');
  } else if (mode === 'speaking') {
    status.textContent = 'Eldy spreekt rustig…';
    btn.setAttribute('aria-label', 'Eldy spreekt. Tik om te praten.');
  } else {
    status.textContent = 'Tik op Eldy om te praten';
    btn.setAttribute('aria-label', 'Tik op Eldy om te praten');
  }
}

function eldyFace() {
  return `<svg class="eldy-face" viewBox="0 0 160 160" aria-hidden="true">
    <path class="eldy-body" d="M22 70C18 38 42 12 78 14c22 1 34 16 52 14 20-2 30 22 26 46-4 28-22 52-50 62-26 10-58 4-76-16C16 104 24 86 22 70Z"/>
    <ellipse class="eldy-eye left" cx="64" cy="80" rx="7.5" ry="12" transform="rotate(-30 64 80)"/>
    <ellipse class="eldy-eye right" cx="98" cy="68" rx="7.5" ry="12" transform="rotate(-30 98 68)"/>
  </svg>`;
}

function sosBar() {
  return `<div class="sos-bar">
    <button type="button" class="sos-btn" id="sosBtn">
      <span class="sos-txt"><b>Noodgeval · Bel 112</b><span>${escapeHtml(EMERGENCY_DISCLAIMER)}</span></span>
    </button>
  </div>`;
}

function messagesStayNote() {
  if (syncConfigured()) {
    return 'Berichten worden gedeeld met gekoppelde toestellen. Een e-mail wordt alleen klaargezet, niet automatisch verzonden.';
  }
  return 'Berichten blijven in deze browser tot de gedeelde opslag bereikbaar is. Een e-mail wordt alleen klaargezet, niet automatisch verzonden.';
}

function onSpeechButton() {
  if (listening && recognizer) {
    try { recognizer.stop(); } catch { /* ignore */ }
    listening = false;
    renderSpeechChrome();
    return;
  }
  if (!recognitionSupported()) {
    toast('Microfoon is hier niet beschikbaar. Typ uw vraag hieronder.');
    document.getElementById('typeFallback')?.focus();
    return;
  }
  stopSpeaking();
  listening = true;
  thinking = false;
  let heard = false;
  renderSpeechChrome();
  recognizer = startListening({
    onresult: (said) => {
      heard = true;
      thinking = true;
      renderSpeechChrome();
      applyEngine(interpretUtterance(state, said));
      thinking = false;
      renderSpeechChrome();
    },
    onerror: (code) => {
      listening = false;
      const reason = String(code || '');
      if (reason === 'no-speech' || reason === 'aborted') toast('Ik hoorde niets. Druk opnieuw en zeg het gerust.');
      else if (reason === 'not-allowed' || reason === 'service-not-allowed') toast('De microfoon is niet toegestaan. Typ uw vraag hieronder.');
      else toast('Ik kon de microfoon niet gebruiken. Typ uw vraag hieronder.');
      document.getElementById('typeFallback')?.focus();
      renderSpeechChrome();
    },
    onend: () => {
      const silent = listening && !heard;
      listening = false;
      if (silent) toast('Ik hoorde niets. Druk opnieuw en zeg het gerust.');
      renderSpeechChrome();
    },
  });
}

function openEmergencyModal() {
  const model = emergencyModalModel(state);
  modalRoot.hidden = false;
  modalRoot.innerHTML = `
    <div class="modal-backdrop" data-close-em="1"></div>
    <div class="modal emergency-modal" role="dialog" aria-modal="true" aria-labelledby="emTitle">
      <p class="em-kicker">${escapeHtml(EMERGENCY_DISCLAIMER)}</p>
      <h2 id="emTitle">${escapeHtml(model.title)}</h2>
      <p class="em-lead">Blijf kalm. Bel eerst de hulpdiensten.</p>
      <a class="btn-112" id="bel112" href="${model.telHref}">${escapeHtml(model.primaryLabel)}</a>
      <button type="button" class="btn-soft" id="alarmCentre">${escapeHtml(model.alarmCentreLabel)}</button>
      <button type="button" class="btn-soft" id="notifyFamily">Verwittig ${escapeHtml(model.notify.join(' en '))}</button>
      <p class="em-disclaimer" id="emDisclaimer">${escapeHtml(EMERGENCY_DISCLAIMER)}</p>
      <button type="button" class="btn-text" data-close-em="1">Sluiten</button>
    </div>`;
}

function closeEmergencyModal() {
  modalRoot.hidden = true;
  modalRoot.innerHTML = '';
}

function notifyEmergency(kind) {
  const item = buildEmergencyFeedItem(state);
  if (kind === 'alarm') item.detail = 'Simulatie alarmcentrale gekozen. Eerst blijft Bel 112. ' + EMERGENCY_DISCLAIMER + '.';
  state = { ...state, lastEmergencyAt: new Date().toISOString(), feed: [item, ...(state.feed || [])] };
  persist();
  toast(kind === '112' ? 'Bel 112 — dit blijft de eerste stap.' : 'Familie is in deze demo verwittigd.');
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function answers() {
  return { ...emptyAnswers(), ...(state.onboarding?.answers || {}) };
}

function choice(name, value, current, label) {
  return `<label class="choice"><input type="radio" name="${name}" value="${value}" ${current === value ? 'checked' : ''}> <span>${label}</span></label>`;
}

function field(label, name, value, attrs = '') {
  return `<label>${label}<input name="${name}" value="${escapeHtml(value)}" ${attrs}></label>`;
}

function providerBlock(answersObj, modeKey, title, nameKey, phoneKey, addressKey, emailKey) {
  const mode = answersObj[modeKey];
  return `
    <div class="provider-block">
      <p class="field-label">${title}</p>
      <div class="choice-row">
        ${choice(modeKey, 'ja', mode, 'Ja, vaste persoon')}
        ${choice(modeKey, 'nvt', mode, 'Niet van toepassing')}
      </div>
      ${mode === 'ja' ? `
        <div class="form-grid">
          ${field('Naam', nameKey, answersObj[nameKey], 'placeholder="bv. naam van de praktijk of zaak"')}
          ${field('Telefoon', phoneKey, answersObj[phoneKey], 'placeholder="optioneel"')}
          ${field('Adres', addressKey, answersObj[addressKey], 'placeholder="optioneel"')}
          ${emailKey ? field('E-mail', emailKey, answersObj[emailKey], 'placeholder="optioneel" type="email"') : ''}
        </div>` : ''}
    </div>`;
}

function renderOnboarding() {
  const a = answers();
  const step = Math.max(0, Math.min(ONBOARDING_STEPS.length - 1, Number(state.onboarding?.step) || 0));
  const meta = ONBOARDING_STEPS[step];
  const editing = !!state.onboarding?.editing;
  return `
    <section class="onboard" data-view="onboarding">
      <div class="onboard-card">
        <p class="kicker">${editing ? 'Profiel aanpassen' : 'Eerst het profiel'}</p>
        <h1>${editing ? 'Profiel bijwerken' : step === 0 ? 'Welkom bij Eldy' : escapeHtml(meta.title)}</h1>
        ${step === 0 && !editing ? `<p class="lead">Beantwoord alle vragen voor een persoonlijk profiel. Voorbeelden in de velden zijn alleen hints.</p>
        <p class="privacy-note">Deze demo bewaart gegevens alleen in deze browser. Gebruik bij voorkeur fictieve gegevens.</p>
        <button type="button" class="btn-ok demo-start" id="startDemoPersona">Start testdemo met Jeanne Vermeulen</button>
        <p class="muted">De testdemo vult een fictief profiel in één klik. De volledige vragenlijst blijft verplicht voor een eigen profiel.</p>` : `<p class="privacy-note">Gegevens blijven alleen in deze browser.</p>`}
        <div class="progress-track" aria-hidden="true"><span style="width:${((step + 1) / ONBOARDING_STEPS.length) * 100}%"></span></div>
        <p class="progress-label">Stap ${step + 1} van ${ONBOARDING_STEPS.length} · ${escapeHtml(meta.title)}</p>
        ${stepErrors.length ? `<div class="form-errors" id="formErrors">${stepErrors.map((e) => `<p>${escapeHtml(e)}</p>`).join('')}</div>` : ''}
        <form id="onboardForm" class="setup-form">
          ${renderOnboardStep(meta.id, a)}
          <div class="wizard-nav">
            <button type="button" class="btn-soft" id="onboardBack" ${step === 0 ? 'disabled' : ''}>Vorige</button>
            ${meta.id === 'overzicht'
              ? `<button type="submit" class="btn-ok" id="onboardFinish">${editing ? 'Profiel bewaren' : 'Profiel bewaren en starten'}</button>`
              : `<button type="submit" class="btn-ok" id="onboardNext">Volgende</button>`}
          </div>
        </form>
      </div>
      ${sosBar()}
    </section>`;
}

function renderOnboardStep(id, a) {
  if (id === 'persoon') {
    return `<section class="surface">
      <h2>Persoon & aanspreking</h2>
      <div class="form-grid">
        ${field('Volledige naam', 'fullName', a.fullName, 'placeholder="bv. Maria Peeters" autocomplete="off"')}
        ${field('Aanspreekvorm', 'greeting', a.greeting, 'placeholder="bv. mevrouw Peeters"')}
        ${field('Leeftijd', 'age', a.age, 'type="number" min="50" max="110" placeholder="bv. 81"')}
        ${field('Gemeente', 'city', a.city, 'placeholder="bv. Berchem, Antwerpen"')}
        <label class="span2">Adres <input name="address" value="${escapeHtml(a.address)}" placeholder="straat en nummer"></label>
      </div>
    </section>`;
  }
  if (id === 'zintuigen') {
    return `<section class="surface">
      <h2>Taal, stem, gehoor en zicht</h2>
      <p class="field-label">Toon</p>
      <div class="choice-row">${choice('tone', 'warm', a.tone, 'Warm & sociaal')}${choice('tone', 'kort', a.tone, 'Kort & rustig')}</div>
      <p class="field-label">Spreektempo</p>
      <div class="choice-row">${choice('speechRate', 'rustig', a.speechRate, 'Rustig')}${choice('speechRate', 'normaal', a.speechRate, 'Normaal')}</div>
      <p class="field-label">Gehoor</p>
      <div class="choice-row">${choice('hearing', 'goed', a.hearing, 'Goed')}${choice('hearing', 'slechthorend', a.hearing, 'Licht slechthorend')}</div>
      <p class="field-label">Zicht</p>
      <div class="choice-row">${choice('vision', 'normaal', a.vision, 'Normaal')}${choice('vision', 'groot', a.vision, 'Extra groot lettertype')}</div>
    </section>`;
  }
  if (id === 'medicatie') {
    return `<section class="surface">
      <h2>Medicatie</h2>
      <p class="field-label">Neemt de persoon pilletjes of medicatie?</p>
      <div class="choice-row">${choice('takesMedication', 'ja', a.takesMedication, 'Ja')}${choice('takesMedication', 'nee', a.takesMedication, 'Nee')}</div>
      ${a.takesMedication === 'ja' ? `
        ${(a.medications || []).map((m, i) => `
          <div class="med-row">
            <label>Naam <input name="med-name-${i}" value="${escapeHtml(m.name)}" placeholder="bv. Bloeddruk"></label>
            <label>Dosis <input name="med-dose-${i}" value="${escapeHtml(m.dose)}" placeholder="bv. 1 tablet"></label>
            <label>Tijdstip <input name="med-time-${i}" type="time" value="${escapeHtml(m.time)}"></label>
            <label>Moment <input name="med-moment-${i}" value="${escapeHtml(m.moment)}" placeholder="bv. bij ontbijt"></label>
            <label class="span2">Instructie <input name="med-instruction-${i}" value="${escapeHtml(m.instruction)}" placeholder="bv. met een glas water"></label>
            <button type="button" class="btn-text" data-remove-med="${i}">Verwijderen</button>
          </div>`).join('')}
        <button type="button" class="btn-soft" id="addMed">Medicament toevoegen</button>
        <p class="field-label">AI-herinnering</p>
        <div class="choice-row">${choice('medReminderOn', 'ja', a.medReminderOn, 'Ja')}${choice('medReminderOn', 'nee', a.medReminderOn, 'Nee')}</div>
        <p class="field-label">Familie verwittigen als niet bevestigd na 60 min</p>
        <div class="choice-row">${choice('notifyFamilyIfUnconfirmed', 'ja', a.notifyFamilyIfUnconfirmed, 'Ja')}${choice('notifyFamilyIfUnconfirmed', 'nee', a.notifyFamilyIfUnconfirmed, 'Nee')}</div>
      ` : ''}
    </section>`;
  }
  if (id === 'geheugen') {
    return `<section class="surface">
      <h2>Geheugen & vergeetachtigheid</h2>
      <p class="field-label">Mate van vergeetachtigheid</p>
      <div class="choice-col">
        ${choice('forgetfulness', 'niet', a.forgetfulness, 'Niet vergeetachtig')}
        ${choice('forgetfulness', 'licht', a.forgetfulness, 'Licht vergeetachtig')}
        ${choice('forgetfulness', 'snel', a.forgetfulness, 'Snel vergeetachtig — extra geduld')}
      </div>
      <p class="field-label">Anti-dubbelbeveiliging</p>
      <div class="choice-row">${choice('antiDuplicate', 'ja', a.antiDuplicate, 'Ja')}${choice('antiDuplicate', 'nee', a.antiDuplicate, 'Nee')}</div>
      <p class="field-label">Zachte dagoverzicht-herhaling</p>
      <div class="choice-row">${choice('dayOverviewRepeat', 'ja', a.dayOverviewRepeat, 'Ja')}${choice('dayOverviewRepeat', 'nee', a.dayOverviewRepeat, 'Nee')}</div>
      <p class="field-label">Discreet familiesignaal bij herhaalde vragen</p>
      <div class="choice-row">${choice('familySignalRepeats', 'ja', a.familySignalRepeats, 'Ja')}${choice('familySignalRepeats', 'nee', a.familySignalRepeats, 'Nee')}</div>
      <p class="muted">Dit is dagelijkse geheugensteun, geen medische diagnose.</p>
    </section>`;
  }
  if (id === 'zorg') {
    return `<section class="surface">
      <h2>Huisarts & apotheek</h2>
      ${providerBlock(a, 'gpMode', 'Huisarts', 'gpName', 'gpPhone', 'gpAddress', 'gpEmail')}
      ${providerBlock(a, 'pharmacyMode', 'Apotheek', 'pharmacyName', 'pharmacyPhone', 'pharmacyAddress', 'pharmacyEmail')}
    </section>`;
  }
  if (id === 'familie') {
    return `<section class="surface">
      <h2>Familie & noodcontact</h2>
      <div class="form-grid">
        ${field('Familielid', 'familyName', a.familyName, 'placeholder="bv. naam van dochter of zoon"')}
        ${field('Relatie', 'familyRelation', a.familyRelation, 'placeholder="bv. dochter"')}
        ${field('Telefoon familie', 'familyPhone', a.familyPhone, 'placeholder="0470 00 00 00"')}
        ${field('E-mail familie', 'familyEmail', a.familyEmail, 'placeholder="optioneel" type="email"')}
        ${field('Noodcontact', 'emergencyName', a.emergencyName, 'placeholder="bv. buurvrouw"')}
        ${field('Relatie noodcontact', 'emergencyRelation', a.emergencyRelation, 'placeholder="bv. buur"')}
        ${field('Telefoon noodcontact', 'emergencyPhone', a.emergencyPhone, 'placeholder="0470 00 00 00"')}
        ${field('E-mail noodcontact', 'emergencyEmail', a.emergencyEmail, 'placeholder="optioneel" type="email"')}
      </div>
    </section>`;
  }
  if (id === 'aanbieders') {
    return `<section class="surface">
      <h2>Kapper, supermarkt en andere vertrouwde personen</h2>
      ${providerBlock(a, 'hairdresserMode', 'Kapper', 'hairdresserName', 'hairdresserPhone', 'hairdresserAddress', 'hairdresserEmail')}
      ${providerBlock(a, 'supermarketMode', 'Supermarkt', 'supermarketName', 'supermarketPhone', 'supermarketAddress', 'supermarketEmail')}
      ${a.supermarketMode === 'ja' ? field('Favoriete producten', 'favoriteProducts', a.favoriteProducts, 'placeholder="bv. brood, melk"') : ''}
      ${providerBlock(a, 'handymanMode', 'Klusjesman', 'handymanName', 'handymanPhone', 'handymanAddress')}
      ${providerBlock(a, 'neighborMode', 'Buur of vriend', 'neighborName', 'neighborPhone', 'neighborAddress')}
    </section>`;
  }
  if (id === 'dagritme') {
    return `<section class="surface">
      <h2>Dagritme, voeding, mobiliteit en interesses</h2>
      <div class="form-grid">
        ${field('Opstaantijd', 'wakeTime', a.wakeTime, 'type="time"')}
        ${field('Slaaptijd', 'sleepTime', a.sleepTime, 'type="time"')}
        ${field('Middagdutje van', 'napStart', a.napStart, 'type="time"')}
        ${field('Middagdutje tot', 'napEnd', a.napEnd, 'type="time"')}
        <label class="span2">Interesses / hobby’s <input name="hobbies" value="${escapeHtml(a.hobbies)}" placeholder="bv. tuinieren"></label>
      </div>
      <p class="field-label">Dieet</p>
      <div class="choice-row">${choice('dietChoice', 'geen', a.dietChoice, 'Geen bijzonder dieet')}${choice('dietChoice', 'ja', a.dietChoice, 'Wel een dieet')}</div>
      ${a.dietChoice === 'ja' ? `<div class="chip-row">${['zoutarm', 'lactosevrij', 'suikerarm'].map((d) => `<label class="pill-check"><input type="checkbox" name="diet" value="${d}" ${(a.diet || []).includes(d) ? 'checked' : ''}> ${d}</label>`).join('')}</div>` : ''}
      ${field('Allergieën', 'allergies', a.allergies, 'placeholder="geen, of bv. noten"')}
      <p class="field-label">Mobiliteit</p>
      <div class="choice-col">
        ${choice('mobility', 'te-voet', a.mobility, 'Zelfstandig te voet')}
        ${choice('mobility', 'rollator', a.mobility, 'Rollator')}
        ${choice('mobility', 'rolstoel', a.mobility, 'Rolstoel')}
        ${choice('mobility', 'vervoer', a.mobility, 'Vervoer nodig bij afspraken')}
      </div>
      ${field('Huisnotities', 'homeNotes', a.homeNotes, 'placeholder="geen, of bv. extra tijd aan de deur"')}
    </section>`;
  }
  if (id === 'grenzen') {
    return `<section class="surface">
      <h2>Budget, drempel en wat familie mag zien</h2>
      <div class="form-grid">
        ${field('Goedkeuringsdrempel (€)', 'approvalThreshold', a.approvalThreshold, 'type="number" min="0" placeholder="bv. 40"')}
        ${field('Maandbudget (€)', 'monthlyBudget', a.monthlyBudget, 'type="number" min="0" placeholder="bv. 250"')}
        ${field('Wie mag goedkeuren', 'approverName', a.approverName, 'placeholder="naam van het familielid"')}
      </div>
      <p class="field-label">Familie mag medicatie zien</p>
      <div class="choice-row">${choice('familySeesMeds', 'ja', a.familySeesMeds, 'Ja')}${choice('familySeesMeds', 'nee', a.familySeesMeds, 'Nee')}</div>
      <p class="field-label">Familie mag de agenda zien</p>
      <div class="choice-row">${choice('familySeesAgenda', 'ja', a.familySeesAgenda, 'Ja')}${choice('familySeesAgenda', 'nee', a.familySeesAgenda, 'Nee')}</div>
      <p class="field-label">Familie mag uitgaven zien</p>
      <div class="choice-row">${choice('familySeesSpending', 'ja', a.familySeesSpending, 'Ja')}${choice('familySeesSpending', 'nee', a.familySeesSpending, 'Nee')}</div>
      <p class="field-label">Familie mag geheugensteun zien</p>
      <div class="choice-row">${choice('familySeesMemory', 'ja', a.familySeesMemory, 'Ja')}${choice('familySeesMemory', 'nee', a.familySeesMemory, 'Nee')}</div>
    </section>`;
  }
  const check = validateAll(a);
  return `<section class="surface" id="reviewCard">
    <h2>Overzicht van het profiel</h2>
    <p class="muted">Controleer de antwoorden. Alles wordt in deze browser bewaard.</p>
    <dl class="review-list">
      <div><dt>Naam</dt><dd>${escapeHtml(a.fullName)} · ${escapeHtml(a.greeting)}</dd></div>
      <div><dt>Adres</dt><dd>${escapeHtml(a.address)}, ${escapeHtml(a.city)}</dd></div>
      <div><dt>Stem & zintuigen</dt><dd>${escapeHtml(a.tone)} · ${escapeHtml(a.speechRate)} · gehoor ${escapeHtml(a.hearing)} · zicht ${escapeHtml(a.vision)}</dd></div>
      <div><dt>Medicatie</dt><dd>${a.takesMedication === 'ja' ? escapeHtml((a.medications || []).map((m) => m.name).join(', ')) : 'Geen medicatie'}</dd></div>
      <div><dt>Geheugen</dt><dd>${escapeHtml(a.forgetfulness)}</dd></div>
      <div><dt>Huisarts</dt><dd>${a.gpMode === 'nvt' ? 'Niet van toepassing' : escapeHtml(a.gpName)}</dd></div>
      <div><dt>Apotheek</dt><dd>${a.pharmacyMode === 'nvt' ? 'Niet van toepassing' : escapeHtml(a.pharmacyName)}</dd></div>
      <div><dt>Familie</dt><dd>${escapeHtml(a.familyName)} (${escapeHtml(a.familyRelation)})</dd></div>
      <div><dt>Noodcontact</dt><dd>${escapeHtml(a.emergencyName)}</dd></div>
      <div><dt>Kapper</dt><dd>${a.hairdresserMode === 'nvt' ? 'Niet van toepassing' : escapeHtml(a.hairdresserName)}</dd></div>
      <div><dt>Supermarkt</dt><dd>${a.supermarketMode === 'nvt' ? 'Niet van toepassing' : escapeHtml(a.supermarketName)}</dd></div>
      <div><dt>Budget</dt><dd>drempel € ${escapeHtml(a.approvalThreshold)} · maand € ${escapeHtml(a.monthlyBudget)}</dd></div>
    </dl>
    ${check.ok ? '<p class="ok-note">Alle toepasselijke vragen zijn beantwoord.</p>' : `<div class="form-errors">${check.errors.map((e) => `<p>${escapeHtml(e)}</p>`).join('')}</div>`}
  </section>`;
}

function collectOnboardForm() {
  const form = document.getElementById('onboardForm');
  const a = answers();
  if (!form) return a;
  const fd = new FormData(form);
  const stepId = ONBOARDING_STEPS[state.onboarding?.step || 0]?.id;
  const take = (key) => (fd.has(key) ? String(fd.get(key) || '') : a[key]);
  const next = { ...a };
  for (const key of Object.keys(emptyAnswers())) {
    if (key === 'medications' || key === 'diet') continue;
    if (fd.has(key)) next[key] = String(fd.get(key) || '');
  }
  if (stepId === 'medicatie' && next.takesMedication === 'ja') {
    const count = Math.max(1, (a.medications || []).length);
    next.medications = Array.from({ length: count }, (_, i) => ({
      name: String(fd.get('med-name-' + i) || ''),
      dose: String(fd.get('med-dose-' + i) || ''),
      time: String(fd.get('med-time-' + i) || ''),
      moment: String(fd.get('med-moment-' + i) || ''),
      instruction: String(fd.get('med-instruction-' + i) || ''),
    }));
  }
  if (stepId === 'dagritme') next.diet = fd.getAll('diet').map(String);
  void take;
  return next;
}

function saveOnboardProgress(nextAnswers = collectOnboardForm()) {
  state = {
    ...state,
    onboarding: { ...(state.onboarding || {}), answers: nextAnswers, complete: false },
  };
  persist();
}

function demoPeople() {
  const roleLabel = {
    huisarts: 'huisarts',
    apotheek: 'apotheek',
    kapper: 'kapper',
    supermarkt: 'supermarkt',
    klusjesman: 'klusjesman',
    buur: 'buur',
    taxi: 'taxi',
    thuiszorg: 'thuiszorg',
  };
  const people = [];
  const family = state.contacts?.family;
  if (family?.name) people.push({ id: 'p-family', name: family.name, role: family.relation || 'familie', phone: family.phone || '', email: family.email || '' });
  const emergency = state.contacts?.emergency;
  if (emergency?.name && emergency.name !== family?.name) {
    people.push({ id: 'p-emergency', name: emergency.name, role: emergency.relation || 'noodcontact', phone: emergency.phone || '', email: emergency.email || '' });
  }
  for (const t of state.trusted || []) {
    if (people.some((p) => p.name === t.name)) continue;
    people.push({ id: t.id || ('p-' + t.role), name: t.name, role: roleLabel[t.role] || t.role, phone: t.phone || '', email: t.email || '', address: t.address || '' });
  }
  for (const f of state.friends || []) {
    people.push({ id: f.id, name: f.name, role: f.status === 'accepted' ? 'vriend' : 'vriend, nog niet aanvaard', phone: f.phone || '', email: f.email || '', friend: true });
  }
  return people;
}

function personActions(person, { compact = false } = {}) {
  if (!person.friend) return '';
  const friend = (state.friends || []).find((f) => f.id === person.id);
  if (!friend) return '';
  return `
    <div class="person-actions">
      ${friend.status === 'incoming' ? `<button type="button" class="btn-ok" data-accept-friend="${escapeHtml(friend.id)}">Aanvaarden</button>` : ''}
      ${friend.status === 'accepted' ? `${compact ? '' : `<button type="button" class="btn-soft" data-msg-friend="${escapeHtml(friend.id)}">Bericht</button>`}
      <button type="button" class="btn-soft" data-invite-friend="${escapeHtml(friend.id)}">Uitnodigen</button>
      ${syncConfigured() ? `<button type="button" class="btn-soft" data-friend-link="${escapeHtml(friend.id)}">Link maken</button>` : ''}` : ''}
      ${compact ? '' : `<button type="button" class="btn-text" data-remove-friend="${escapeHtml(friend.id)}">Verwijderen</button>`}
    </div>`;
}

function renderPeopleScreen() {
  const people = demoPeople();
  const selected = people.find((p) => p.id === selectedPersonId);
  const demo = !!(state.demoPersona || state.profile?.demoPersona);
  if (selected) {
    return `
      <section class="person-card" id="personProfile">
        <button type="button" class="btn-soft" id="personBack">Terug naar personen</button>
        <p class="kicker">${escapeHtml(selected.role)}</p>
        <h2>${escapeHtml(selected.name)}</h2>
        <dl class="review-list">
          <div><dt>Telefoon</dt><dd>${escapeHtml(selected.phone || 'geen nummer')}${demo ? ' · fictief' : ''}</dd></div>
          <div><dt>E-mail</dt><dd>${escapeHtml(selected.email || 'geen e-mail')}</dd></div>
          ${selected.address ? `<div><dt>Adres</dt><dd>${escapeHtml(selected.address)}</dd></div>` : ''}
        </dl>
        ${personActions(selected)}
        ${lastCreatedUrl ? `<p class="muted" id="lastLink">${escapeHtml(lastCreatedUrl)}</p>` : ''}
        ${demo ? '<p class="muted">Fictieve demogegevens.</p>' : ''}
      </section>`;
  }
  return `
    <section class="friends-panel" id="friendsPanel">
      <h1>Personen</h1>
      <p class="muted">${demo ? 'Tik op een naam voor het profiel. Fictieve demogegevens.' : 'Tik op een naam voor het profiel.'}</p>
      ${lastCreatedUrl ? `<p class="muted" id="lastLink">${escapeHtml(lastCreatedUrl)}</p>` : ''}
      <ul class="people-list" id="peopleList">
        ${people.map((p) => `
          <li class="person-item">
            <button type="button" class="person-row" data-person="${escapeHtml(p.id)}">
              <b>${escapeHtml(p.name)}</b>
              <span>${escapeHtml(p.role)}</span>
            </button>
            ${p.friend && (state.friends || []).find((f) => f.id === p.id)?.status === 'incoming' ? personActions(p, { compact: true }) : ''}
          </li>`).join('')}
      </ul>
      <form class="cal-form friend-add" id="addFriendForm">
        <label>Naam <input name="friendName" required placeholder="voornaam en familienaam"></label>
        <label>Telefoon <input name="friendPhone" placeholder="0470 00 00 00"></label>
        <label>E-mail <input name="friendEmail" type="email" placeholder="optioneel"></label>
        <button type="submit" class="btn-ok">Vriend toevoegen</button>
      </form>
    </section>`;
}

function renderFamilyThread(who) {
  const msgs = [...(state.familyMessages || [])].sort((a, b) => new Date(a.at) - new Date(b.at));
  return `
    <section class="surface family-thread" id="familyThread-${who}">
      <h2>Berichten met familie</h2>
      <ol class="timeline">
        ${msgs.length ? msgs.map((m) => `
          <li>
            <b>${m.from === 'family' ? escapeHtml(familyDisplayName(state)) : escapeHtml(state.profile.fullName || 'U')}</b>
            <span>${escapeHtml(m.text)}</span>
          </li>`).join('') : '<li class="muted">Nog geen berichten.</li>'}
      </ol>
    </section>`;
}

function openEmailModal(draft) {
  if (!draft) return;
  if (draft.missingEmail) {
    toast(draftStatusText(draft));
    return;
  }
  modalRoot.hidden = false;
  modalRoot.innerHTML = `
    <div class="modal-backdrop" data-close-mail="1"></div>
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="mailTitle">
      <h2 id="mailTitle">E-mail klaarzetten?</h2>
      <p class="em-lead">Klaargezet voor ${escapeHtml(draft.contactName || draft.role)}. Nog niet verzonden.</p>
      <p class="muted">Eldy verstuurt niets zelf. U bevestigt eerst. Daarna opent Gmail of uw mailprogramma.</p>
      <p><b>Aan</b> ${escapeHtml(draft.to)}<br><b>Onderwerp</b> ${escapeHtml(draft.subject)}</p>
      <button type="button" class="btn-ok" id="confirmMailOpen">Ja, open de e-mail</button>
      <button type="button" class="btn-soft" data-close-mail="1">Nee, nog niet</button>
    </div>`;
}

function openPreparedMail(draft) {
  const gmail = window.open(draft.gmailUrl, '_blank', 'noopener');
  if (!gmail) window.location.href = draft.mailtoUrl;
  toast('E-mail geopend. Nog niet verzonden door Eldy.');
}

function renderSeniorMessages() {
  return `
    <section class="senior-stage" data-view="senior">
      <div class="senior">
        <div class="home-row"><button type="button" class="btn-text" id="homeBtn">Terug naar start</button></div>
        <h1>Berichten</h1>
        ${renderFamilyThread('senior')}
        <button type="button" class="btn-ok" id="familyMsgBtn">Bericht aan familie</button>
      </div>
      ${sosBar()}
    </section>`;
}

function renderSeniorFriends() {
  return `
    <section class="senior-stage" data-view="senior">
      <div class="senior">
        <div class="home-row"><button type="button" class="btn-text" id="homeBtn">Terug naar start</button></div>
        ${renderPeopleScreen()}
      </div>
      ${sosBar()}
    </section>`;
}

function renderSeniorAgenda() {
  const cal = [...(state.calendar || [])].sort((a, b) => new Date(a.at) - new Date(b.at));
  const demo = !!(state.demoPersona || state.profile?.demoPersona);
  return `
    <section class="senior-stage" data-view="senior">
      <div class="senior">
        <div class="home-row"><button type="button" class="btn-text" id="homeBtn">Terug naar start</button></div>
        <h1>Afspraken</h1>
        ${demo ? '<p class="muted">Fictieve demo-agenda.</p>' : ''}
        <ul class="plain-list" id="seniorAgenda">
          ${cal.length ? cal.map((e) => `
            <li>
              <b>${escapeHtml(e.title)}</b>
              <span>${escapeHtml(formatWhen(e.at))}</span>
            </li>`).join('') : '<li class="muted">Nog geen afspraken.</li>'}
        </ul>
        <button type="button" class="btn-ok wide" data-scenario="afspraak">Afspraak bij de kapper</button>
      </div>
      ${sosBar()}
    </section>`;
}

function renderSenior() {
  if (seniorPanel === 'friends') return renderSeniorFriends();
  if (seniorPanel === 'messages') return renderSeniorMessages();
  if (seniorPanel === 'agenda') return renderSeniorAgenda();
  const c = state.conversation || {};
  const pending = !!state.pending;
  const greet = greetingName(state);
  const prompt = medicationPrompt(state);
  const showMed = !!prompt && !pending;
  const large = state.profile.vision === 'groot';
  const clearCaptions = state.profile.hearing === 'slechthorend';
  const demo = !!(state.demoPersona || state.profile?.demoPersona);
  return `
    <section class="senior-stage" data-view="senior">
      <div class="senior home-stage ${pending ? 'is-confirm' : ''} ${large ? 'type-xl' : ''} ${clearCaptions ? 'captions-clear' : ''}">
        <div class="greet">
          <h1 class="hello">Goeiedag, ${escapeHtml(greet)}</h1>
          ${demo ? '<p class="demo-note">Fictieve demo</p>' : ''}
        </div>
        <div class="speech-wrap">
          <button type="button" class="speech-btn eldy-mascot" id="speechBtn" aria-label="Tik op Eldy om te praten" aria-pressed="false">
            ${eldyFace()}
          </button>
          <p class="speech-status" id="speechStatus">Tik op Eldy om te praten</p>
        </div>
        <button type="button" class="btn-text type-toggle" id="showTypeBtn">Liever typen</button>
        ${typeOpen ? `<form class="type-fallback" id="typeForm">
          <input id="typeFallback" name="typed" placeholder="Typ hier uw vraag" autocomplete="off">
          <button type="submit" class="btn-ok">Zeg</button>
        </form>` : ''}
        <div class="subtitle-card ${c.status === 'idle' ? 'idle' : ''}" id="subtitleCard" aria-live="polite">
          <p class="subtitle" id="subtitle">${escapeHtml(c.subtitle || '')}</p>
        </div>
        ${c.scan ? `<article class="scan-card" id="scanCard"><p class="scan-kicker">${escapeHtml(c.scan.title)}</p><p>${escapeHtml(c.scan.body)}</p></article>` : ''}
        ${showMed ? `
          <div class="med-prompt" id="medPrompt">
            <p>${escapeHtml(prompt.text)}</p>
            <div class="confirm-btns">
              <button type="button" class="btn-ja" id="medTaken">Ja, genomen</button>
              <button type="button" class="btn-nee" id="medSnooze">Herinner over 15 min</button>
            </div>
          </div>` : ''}
        ${pending ? `
          <div class="confirm-row" id="confirmRow">
            <div class="confirm-btns">
              <button type="button" class="btn-ja" id="btnJa">Ja</button>
              <button type="button" class="btn-nee" id="btnNee">Nee</button>
            </div>
          </div>` : ''}
        <nav class="home-nav" aria-label="Verder in Eldy">
          <button type="button" class="nav-link" id="appointmentsBtn">Afspraken</button>
          <button type="button" class="nav-link" id="friendsBtn">Personen</button>
        </nav>
      </div>
      ${sosBar()}
    </section>`;
}

function renderFamily() {
  const sum = monthSummary(state);
  const pending = (state.pendingApprovals || []).filter((p) => p.status === 'pending');
  const feed = [...(state.feed || [])].sort((a, b) => new Date(b.at) - new Date(a.at));
  const cal = [...(state.calendar || [])].sort((a, b) => new Date(a.at) - new Date(b.at));
  const memCount = state.repeatedQuestions?.['family-visit'] || 0;
  const meds = medicationStatus(state);
  const fam = familyDisplayName(state);
  const p = state.profile;
  return `
    <section class="portal-stage" data-view="family">
    <div class="portal">
      <header class="portal-head">
        <div>
          <p class="kicker">Familie</p>
          <h1>Goeiedag, ${escapeHtml(fam)}</h1>
          <p class="lead">${escapeHtml(p.fullName)} · ${escapeHtml(p.city)}</p>
        </div>
      </header>
      <div class="portal-grid">
        <section class="surface span2" id="familyChat">
          <h2>Berichten met ${escapeHtml(p.fullName || 'de oudere')}</h2>
          <ol class="timeline">${(state.familyMessages || []).length ? [...state.familyMessages].sort((a, b) => new Date(a.at) - new Date(b.at)).map((m) => `<li><b>${m.from === 'family' ? escapeHtml(fam) : escapeHtml(p.fullName || 'Oudere')}</b><span>${escapeHtml(m.text)}</span></li>`).join('') : '<li class="muted">Nog geen berichten.</li>'}</ol>
          <form class="cal-form family-reply" id="familyReplyForm">
            <label class="span2">Bericht <input name="reply" required placeholder="Typ een bericht"></label>
            <div class="family-actions">
              <button type="submit" class="btn-ok">Versturen</button>
              <button type="button" class="btn-soft" id="familyEmailBtn">E-mail klaarzetten</button>
            </div>
          </form>
          <p class="muted">${escapeHtml(messagesStayNote())}</p>
        </section>
        <section class="surface" id="familyOverview">
          <h2>Budget en goedkeuring</h2>
          ${p.familySeesSpending ? `<p class="muted budget-line">Deze maand ${euro(sum.spent)} · nog open ${euro(sum.waiting)}<br>Budget ${euro(sum.budget)}</p>` : ''}
          <p class="muted">Drempel ${euro(p.approvalThreshold)}. Goedkeurder: ${escapeHtml(p.approver)}. Geen automatische betalingen.</p>
          ${pending.length ? pending.map((item) => `
            <article class="approval" data-approval="${escapeHtml(item.id)}">
              <div>
                <h3>${escapeHtml(item.title)}</h3>
                <p>${escapeHtml(item.reason)} · <b>${euro(item.amount)}</b></p>
              </div>
              <div class="approval-btns">
                <button type="button" class="btn-ok" data-approve="${escapeHtml(item.id)}">Goedkeuren</button>
                <button type="button" class="btn-no" data-reject="${escapeHtml(item.id)}">Weigeren</button>
              </div>
            </article>`).join('') : '<p class="empty">Niets wacht op goedkeuring.</p>'}
        </section>
        ${p.familySeesMeds ? `
        <section class="surface" id="medToday">
          <h2>Medicatie vandaag</h2>
          ${p.takesMedication ? `
            <ul class="med-list">
              ${meds.map((m) => `
                <li>
                  <div>
                    <b>${escapeHtml(m.name)}</b>
                    <span>${escapeHtml(m.dose)} · ${escapeHtml(m.time)} ${escapeHtml(m.moment)}</span>
                  </div>
                  <em class="med-status ${m.status}">${m.status === 'taken' ? 'Genomen' : 'Nog in te nemen'}</em>
                </li>`).join('')}
            </ul>` : '<p class="muted">Geen medicatie in het leefprofiel.</p>'}
        </section>` : ''}
        <section class="surface span2">
          <h2>Vandaag</h2>
          ${memCount >= 2 && p.familySignalRepeats && p.familySeesMemory ? `<p class="memory-note">Dagelijkse geheugensteun: de vraag over ${escapeHtml(fam)} werd ${memCount} keer gesteld. Geen diagnose.</p>` : ''}
          <ol class="timeline" id="activityFeed">
            ${feed.length ? feed.map((f) => `
              <li class="k-${escapeHtml(f.kind)}">
                <time>${escapeHtml(formatWhen(f.at, { weekday: 'short' }))}</time>
                <b>${escapeHtml(f.title)}</b>
                <span>${escapeHtml(f.detail)}</span>
              </li>`).join('') : '<li class="muted">Nog geen activiteit.</li>'}
          </ol>
        </section>
        <section class="surface span2" id="accessPanel">
          <h2>Toegang voor familie en vrienden</h2>
          <p class="muted">Een familielink toont een eenvoudig familiescherm. Een vriendenlink toont geen medische of privéégegevens. U kunt een link altijd intrekken.</p>
          ${syncConfigured() ? `
            <div class="approval-btns">
              <button type="button" class="btn-ok" id="makeFamilyLink">Familielink maken</button>
            </div>
            ${lastCreatedUrl ? `<p class="muted" id="lastLink">${escapeHtml(lastCreatedUrl)}</p>` : ''}
            <ul class="friend-list" id="accessList">
              ${accessLinks.length ? accessLinks.map((link) => `
                <li>
                  <div><b>${escapeHtml(link.label || link.role)}</b><span>${link.revoked ? 'ingetrokken' : 'actief'}</span></div>
                  ${link.revoked ? '' : `<button type="button" class="btn-no" data-revoke-link="${escapeHtml(link.id)}">Intrekken</button>`}
                </li>`).join('') : '<li class="muted">Nog geen links.</li>'}
            </ul>` : '<p class="muted">Links werken zodra de gedeelde opslag is ingesteld. Tot dan blijft alles in deze browser.</p>'}
        </section>
        ${p.familySeesAgenda ? `
        <section class="surface span2">
          <h2>Gedeelde agenda</h2>
          <ul class="cal-list" id="calendarList">
            ${cal.length ? cal.map((e) => `
              <li>
                <div>
                  <b>${escapeHtml(e.title)}</b>
                  <span>${escapeHtml(formatWhen(e.at))}</span>
                </div>
                <button type="button" class="btn-text" data-edit-cal="${escapeHtml(e.id)}">Aanpassen</button>
              </li>`).join('') : '<li class="muted">Nog geen afspraken.</li>'}
          </ul>
          <form class="cal-form" id="calForm">
            <label>Titel <input name="title" required placeholder="Bezoek"></label>
            <label>Wanneer <input name="at" type="datetime-local" required></label>
            <label>Wie <input name="who" placeholder="${escapeHtml(fam)}"></label>
            <button type="submit" class="btn-ok">Toevoegen</button>
          </form>
        </section>` : ''}
      </div>
    </div>
      ${sosBar()}
    </section>`;
}

function renderProfile() {
  const a = state.onboarding?.complete ? profileToAnswers(state) : answers();
  const p = state.profile;
  return `
    <section class="portal-stage" data-view="setup">
    <div class="portal setup">
      <header class="portal-head">
        <div>
          <p class="kicker">Profiel</p>
          <h1>Leefprofiel</h1>
          <p class="lead">Alle antwoorden uit de vragenlijst. Aanpassen werkt meteen door in de demo.</p>
        </div>
      </header>
      <p class="privacy-note" id="syncStatus">${escapeHtml(syncStatusText(lastSync))}</p>
        <section class="profile-block" id="profileOverview">
        <h2>Opgeslagen antwoorden</h2>
        <dl class="review-list">
          <div><dt>Persoon</dt><dd>${escapeHtml(p.fullName)} · ${escapeHtml(p.greeting)} · ${escapeHtml(p.age)} jaar</dd></div>
          <div><dt>Adres</dt><dd>${escapeHtml(p.address)}, ${escapeHtml(p.city)}</dd></div>
          <div><dt>Stem & zintuigen</dt><dd>${escapeHtml(p.tone)} · ${escapeHtml(p.speechRate)} · ${escapeHtml(p.hearing)} · ${escapeHtml(p.vision)}</dd></div>
          <div><dt>Medicatie</dt><dd>${p.takesMedication ? escapeHtml((state.medications || []).map((m) => `${m.name} (${m.dose}, ${m.time})`).join('; ')) : 'Geen medicatie'}</dd></div>
          <div><dt>Geheugen</dt><dd>${escapeHtml(p.forgetfulness)}</dd></div>
          <div><dt>Huisarts</dt><dd>${escapeHtml((state.trusted.find((t) => t.role === 'huisarts') || {}).name || 'Niet van toepassing')}</dd></div>
          <div><dt>Apotheek</dt><dd>${escapeHtml((state.trusted.find((t) => t.role === 'apotheek') || {}).name || 'Niet van toepassing')}</dd></div>
          <div><dt>Familie</dt><dd>${escapeHtml(state.contacts.family?.name || '')} · ${escapeHtml(state.contacts.family?.phone || '')}</dd></div>
          <div><dt>Noodcontact</dt><dd>${escapeHtml(state.contacts.emergency?.name || '')}</dd></div>
          <div><dt>Kapper</dt><dd>${escapeHtml((state.trusted.find((t) => t.role === 'kapper') || {}).name || 'Niet van toepassing')}</dd></div>
          <div><dt>Supermarkt</dt><dd>${escapeHtml((state.trusted.find((t) => t.role === 'supermarkt') || {}).name || 'Niet van toepassing')}</dd></div>
          <div><dt>Dagritme</dt><dd>op ${escapeHtml(p.wakeTime)} · slaap ${escapeHtml(p.sleepTime)} · ${escapeHtml(p.mobility)}</dd></div>
          <div><dt>Dieet</dt><dd>${(p.diet || []).length ? escapeHtml(p.diet.join(', ')) : 'Geen bijzonder dieet'} · allergieën: ${escapeHtml(p.allergies)}</dd></div>
          <div><dt>Budget</dt><dd>drempel ${euro(p.approvalThreshold)} · maand ${euro(p.monthlyBudget)} · goedkeurder ${escapeHtml(p.approver)}</dd></div>
        </dl>
        <button type="button" class="btn-ok" id="editProfile">Profiel aanpassen</button>
      </section>
      <p class="sr-only">${escapeHtml(a.fullName)}</p>
    </div>
      ${sosBar()}
    </section>`;
}

function renderGuest() {
  document.body.dataset.view = 'guest';
  if (guestError) {
    app.innerHTML = `<section class="portal guest"><h1>Link niet geldig</h1><p class="lead">${escapeHtml(guestError)}</p><a class="btn-112" href="tel:112">Noodgeval · Bel 112</a></section>`;
    return;
  }
  if (!guestView) {
    app.innerHTML = `<section class="portal guest"><h1>Eldy</h1><p class="lead">Even geduld…</p></section>`;
    return;
  }
  if (guest.role === 'family') {
    const msgs = guestView.familyMessages || [];
    const pending = (guestView.pendingApprovals || []).filter((p) => p.status === 'pending');
    app.innerHTML = `
      <header class="topbar"><div class="brand">Eldy</div><span class="demo-pill">Familie</span></header>
      <section class="portal guest" data-view="guest-family">
        <h1>Goeiedag, ${escapeHtml(guestView.familyName || 'familie')}</h1>
        <p class="lead">${escapeHtml(guestView.seniorName || '')}${guestView.city ? ' · ' + escapeHtml(guestView.city) : ''}</p>
        <section class="surface">
          <h2>Berichten</h2>
          <ol class="timeline">${msgs.length ? msgs.map((m) => `<li><b>${m.from === 'family' ? 'U' : escapeHtml(guestView.seniorName || 'Oudere')}</b><span>${escapeHtml(m.text)}</span></li>`).join('') : '<li class="muted">Nog geen berichten.</li>'}</ol>
          <form id="guestFamilyForm" class="setup-form">
            <label>Antwoord <input name="reply" required placeholder="Typ een kort antwoord"></label>
            <button class="btn-ok" type="submit">Versturen</button>
          </form>
        </section>
        <section class="surface">
          <h2>Goedkeuren</h2>
          ${pending.length ? pending.map((item) => `<article class="approval"><p><b>${escapeHtml(item.title)}</b></p><div class="approval-btns"><button class="btn-ok" data-guest-approve="${escapeHtml(item.id)}">Goedkeuren</button><button class="btn-no" data-guest-reject="${escapeHtml(item.id)}">Weigeren</button></div></article>`).join('') : '<p class="muted">Niets wacht op goedkeuring.</p>'}
        </section>
        ${guestView.familySeesMeds ? `<section class="surface"><h2>Medicatie vandaag</h2><ul class="med-list">${(guestView.medications || []).map((m) => `<li><b>${escapeHtml(m.name)}</b><span>${escapeHtml(m.time || '')}</span></li>`).join('')}</ul></section>` : ''}
        ${guestView.familySeesAgenda ? `<section class="surface"><h2>Agenda</h2><ul class="cal-list">${[...(guestView.calendar || [])].sort((a, b) => new Date(a.at) - new Date(b.at)).map((e) => `<li><b>${escapeHtml(e.title)}</b><span>${escapeHtml(formatWhen(e.at))}</span></li>`).join('')}</ul></section>` : ''}
        <a class="btn-112" href="tel:112">Noodgeval · Bel 112</a>
        <p class="muted">${escapeHtml(EMERGENCY_DISCLAIMER)}</p>
      </section>`;
  } else {
    const friend = guestView.friend;
    app.innerHTML = `
      <header class="topbar"><div class="brand">Eldy</div><span class="demo-pill">Vriend</span></header>
      <section class="portal guest" data-view="guest-friend">
        <h1>${escapeHtml(friend?.name || 'Welkom')}</h1>
        <p class="lead">${escapeHtml(guestView.seniorName || '')} nodigt u uit als vriend. U ziet geen medische of privéégegevens.</p>
        ${friend && friend.status !== 'accepted' ? '<button type="button" class="btn-ok" id="guestAccept">Vriendschap aanvaarden</button>' : '<p class="ok-note">U bent verbonden.</p>'}
        <section class="surface">
          <h2>Uitnodigingen</h2>
          ${(guestView.invites || []).length ? guestView.invites.map((inv) => `<article class="approval"><p>${escapeHtml(inv.status || 'open')}</p><div class="approval-btns"><button class="btn-ok" data-invite-yes="${escapeHtml(inv.id)}">Ja, ik kom</button><button class="btn-no" data-invite-no="${escapeHtml(inv.id)}">Nee</button></div></article>`).join('') : '<p class="muted">Geen open uitnodiging.</p>'}
        </section>
        <section class="surface">
          <h2>Berichten</h2>
          <ol class="timeline">${(guestView.messages || []).map((m) => `<li><b>${m.from === 'friend' ? 'U' : escapeHtml(guestView.seniorName || '')}</b><span>${escapeHtml(m.text)}</span></li>`).join('') || '<li class="muted">Nog geen berichten.</li>'}</ol>
          <form id="guestFriendForm" class="setup-form">
            <label>Bericht <input name="reply" required placeholder="Typ een kort bericht"></label>
            <button class="btn-ok" type="submit">Versturen</button>
          </form>
        </section>
        <a class="btn-112" href="tel:112">Noodgeval · Bel 112</a>
        <p class="muted">${escapeHtml(EMERGENCY_DISCLAIMER)}</p>
      </section>`;
  }
  bindGuest();
}

function bindGuest() {
  document.getElementById('guestFamilyForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = String(new FormData(e.target).get('reply') || '').trim();
    if (!text) return;
    await guestAction(guest, 'message', { text });
    await pollRemote();
    render();
  });
  document.getElementById('guestFriendForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = String(new FormData(e.target).get('reply') || '').trim();
    if (!text) return;
    await guestAction(guest, 'message', { text });
    await pollRemote();
    render();
  });
  document.getElementById('guestAccept')?.addEventListener('click', async () => {
    await guestAction(guest, 'accept');
    await pollRemote();
    render();
  });
  app.querySelectorAll('[data-guest-approve]').forEach((btn) => btn.addEventListener('click', async () => {
    await guestAction(guest, 'decide', { id: btn.dataset.guestApprove, decision: 'approved' });
    await pollRemote();
    render();
  }));
  app.querySelectorAll('[data-guest-reject]').forEach((btn) => btn.addEventListener('click', async () => {
    await guestAction(guest, 'decide', { id: btn.dataset.guestReject, decision: 'rejected' });
    await pollRemote();
    render();
  }));
  app.querySelectorAll('[data-invite-yes]').forEach((btn) => btn.addEventListener('click', async () => {
    await guestAction(guest, 'respond', { id: btn.dataset.inviteYes, answer: 'accepted' });
    await pollRemote();
    render();
  }));
  app.querySelectorAll('[data-invite-no]').forEach((btn) => btn.addEventListener('click', async () => {
    await guestAction(guest, 'respond', { id: btn.dataset.inviteNo, answer: 'declined' });
    await pollRemote();
    render();
  }));
}

function render() {
  if (guest) {
    renderGuest();
    return;
  }
  const complete = isOnboardingComplete(state);
  const view = complete ? state.view || 'senior' : 'onboarding';
  document.body.dataset.view = view;
  document.body.classList.toggle('type-xl', complete && state.profile?.vision === 'groot');
  let main = '';
  if (!complete) main = renderOnboarding();
  else if (view === 'family') main = renderFamily();
  else if (view === 'setup') main = renderProfile();
  else main = renderSenior();
  if (view !== 'senior') seniorPanel = 'home';

  app.innerHTML = `
    <header class="topbar">
      <div class="brand">Eldy</div>
      <button type="button" class="menu-btn" id="menuBtn" aria-expanded="${menuOpen ? 'true' : 'false'}" aria-controls="appMenu">Menu</button>
    </header>
    <div class="app-menu" id="appMenu" ${menuOpen ? '' : 'hidden'}>
      ${complete && view === 'senior' ? `
      <p class="menu-kicker">Voor u</p>
      <button type="button" class="menu-item" id="menuHomeBtn">Start</button>
      <button type="button" class="menu-item" id="appointmentsMenuBtn">Afspraken</button>
      <button type="button" class="menu-item" id="friendsMenuBtn">Personen</button>
      <button type="button" class="menu-item" id="messagesBtn">Berichten met familie</button>
      <button type="button" class="menu-item" data-scenario="boodschappen">Boodschappen</button>
      <button type="button" class="menu-item" data-scenario="brief">Brief laten uitleggen</button>
      <button type="button" class="menu-item" data-scenario="vergeten">Wanneer komt ${escapeHtml((familyDisplayName(state).split(' ')[0] || 'familie'))}?</button>
      ${state.profile.takesMedication ? '<button type="button" class="menu-item" data-scenario="pilletjes">Pilletjes</button>' : ''}
      <button type="button" class="menu-item" id="repeatBtn">Antwoord herhalen</button>
      <button type="button" class="menu-item" id="muteBtn">${state.muted ? 'Geluid aanzetten' : 'Geluid uitzetten'}</button>
      <button type="button" class="menu-item" id="calmBtn">${state.calmSpeech ? 'Gewoon tempo' : 'Rustig tempo'}</button>
      <button type="button" class="menu-item" id="undoBtn" ${undoState ? '' : 'disabled'}>Vorige stap terug</button>
      ${state.profile.dayOverviewRepeat ? `<p class="day-recap">${escapeHtml(dayOverviewText(state))}</p>` : ''}
      ` : ''}
      ${complete ? `
      <p class="menu-kicker">Weergave</p>
      <div class="menu-views" role="tablist" aria-label="Rol kiezen">
        <button type="button" class="viewbtn" data-view="senior" aria-pressed="${view === 'senior'}">Voor de oudere</button>
        <button type="button" class="viewbtn" data-view="family" aria-pressed="${view === 'family'}">Voor familie</button>
        <button type="button" class="viewbtn" data-view="setup" aria-pressed="${view === 'setup'}">Profiel</button>
      </div>` : `<p class="muted">Eerst het profiel invullen.</p>`}
      ${state.demoPersona || state.profile?.demoPersona ? '<p class="demo-note">Voorbeeld. Alle gegevens zijn fictief.</p>' : ''}
      <button type="button" class="btn-text" id="resetBtn">Demo resetten</button>
    </div>
    ${main}
  `;
  bind();
  renderSpeechChrome();
  const focusCard = document.getElementById('medPrompt') || document.getElementById('confirmRow');
  if (focusCard && document.body.dataset.view === 'senior') focusCard.scrollIntoView({ block: 'nearest' });
}

function openResetConfirm() {
  modalRoot.hidden = false;
  modalRoot.innerHTML = `
    <div class="modal-backdrop" data-close-reset="1"></div>
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="resetTitle">
      <h2 id="resetTitle">Demo resetten?</h2>
      <p class="em-lead">Alle antwoorden in deze browser worden gewist. U begint opnieuw met een lege vragenlijst.</p>
      <button type="button" class="btn-ok" id="confirmReset">Ja, resetten</button>
      <button type="button" class="btn-soft" data-close-reset="1">Annuleren</button>
    </div>`;
}

function bind() {
  document.getElementById('menuBtn')?.addEventListener('click', () => {
    menuOpen = !menuOpen;
    render();
  });
  app.querySelectorAll('.viewbtn').forEach((btn) => btn.addEventListener('click', () => setView(btn.dataset.view)));
  document.getElementById('resetBtn')?.addEventListener('click', () => {
    menuOpen = false;
    openResetConfirm();
  });

  document.getElementById('speechBtn')?.addEventListener('click', onSpeechButton);
  document.getElementById('muteBtn')?.addEventListener('click', () => {
    state = { ...state, muted: !state.muted };
    if (state.muted) stopSpeaking();
    persist();
    render();
  });
  document.getElementById('calmBtn')?.addEventListener('click', () => {
    state = { ...state, calmSpeech: !state.calmSpeech, profile: { ...state.profile, speechRate: !state.calmSpeech ? 'rustig' : 'normaal' } };
    persist();
    render();
  });
  document.getElementById('btnJa')?.addEventListener('click', () => applyEngine(confirmPending(state, true)));
  document.getElementById('btnNee')?.addEventListener('click', () => applyEngine(confirmPending(state, false)));
  document.getElementById('medTaken')?.addEventListener('click', () => applyEngine(confirmMedication(state, true)));
  document.getElementById('medSnooze')?.addEventListener('click', () => applyEngine(confirmMedication(state, false)));
  app.querySelectorAll('[data-scenario]').forEach((btn) => {
    btn.addEventListener('click', () => {
      menuOpen = false;
      seniorPanel = 'home';
      applyEngine(startScenario(state, btn.dataset.scenario));
    });
  });
  document.getElementById('sosBtn')?.addEventListener('click', () => openEmergencyModal());
  document.getElementById('startDemoPersona')?.addEventListener('click', () => {
    state = startDemoPersona();
    persist();
    render();
    speakReply(state.conversation.subtitle);
  });
  document.getElementById('repeatBtn')?.addEventListener('click', () => {
    if (state.conversation?.subtitle) speakReply(state.conversation.subtitle);
  });
  document.getElementById('typeForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const typed = String(new FormData(e.target).get('typed') || '').trim();
    if (typed) {
      thinking = true;
      renderSpeechChrome();
      applyEngine(interpretUtterance(state, typed));
      thinking = false;
      renderSpeechChrome();
    }
  });
  document.getElementById('familyMsgBtn')?.addEventListener('click', () => {
    const text = prompt('Welk bericht wilt u aan familie sturen?');
    if (!text) return;
    applyEngine(interpretUtterance(state, 'bericht aan familie: ' + text));
  });
  document.getElementById('showTypeBtn')?.addEventListener('click', () => {
    typeOpen = true;
    render();
    document.getElementById('typeFallback')?.focus();
  });
  const openPanel = (panel) => {
    menuOpen = false;
    seniorPanel = panel;
    selectedPersonId = '';
    render();
  };
  document.getElementById('appointmentsBtn')?.addEventListener('click', () => openPanel('agenda'));
  document.getElementById('appointmentsMenuBtn')?.addEventListener('click', () => openPanel('agenda'));
  document.getElementById('friendsBtn')?.addEventListener('click', () => openPanel('friends'));
  document.getElementById('friendsMenuBtn')?.addEventListener('click', () => openPanel('friends'));
  document.getElementById('messagesBtn')?.addEventListener('click', () => openPanel('messages'));
  document.getElementById('menuHomeBtn')?.addEventListener('click', () => openPanel('home'));
  document.getElementById('homeBtn')?.addEventListener('click', () => {
    seniorPanel = 'home';
    selectedPersonId = '';
    render();
  });
  document.getElementById('personBack')?.addEventListener('click', () => {
    selectedPersonId = '';
    render();
  });
  app.querySelectorAll('[data-person]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedPersonId = btn.dataset.person;
      render();
    });
  });
  document.getElementById('undoBtn')?.addEventListener('click', () => {
    if (!undoState) return;
    state = undoState;
    undoState = null;
    persist();
    render();
    toast('Vorige stap teruggezet.');
  });
  document.getElementById('familyReplyForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const reply = String(new FormData(e.target).get('reply') || '').trim();
    if (!reply) return;
    state = addFamilyMessage(state, 'family', reply);
    persist();
    render();
  });
  document.getElementById('familyEmailBtn')?.addEventListener('click', () => {
    const draft = draftForState(state, {
      role: 'familie',
      contact: state.contacts?.family,
      contactName: familyDisplayName(state),
      subject: 'Bericht van familie',
      body: 'Bericht vanuit het familieportaal van Eldy.',
    });
    state = { ...state, emailDraft: draft };
    persist();
    openEmailModal(draft);
  });
  document.getElementById('addFriendForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const name = String(fd.get('friendName') || '').trim();
    const phone = String(fd.get('friendPhone') || '').trim();
    const email = String(fd.get('friendEmail') || '').trim();
    if (!name || (!phone && !email)) {
      toast('Vul een naam en een telefoonnummer of e-mail in.');
      return;
    }
    state = addFriend(state, { name, phone, email });
    persist();
    render();
  });
  app.querySelectorAll('[data-accept-friend]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state = setFriendStatus(state, btn.dataset.acceptFriend, 'accepted');
      persist();
      render();
    });
  });
  app.querySelectorAll('[data-remove-friend]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state = removeFriend(state, btn.dataset.removeFriend);
      persist();
      render();
    });
  });
  app.querySelectorAll('[data-msg-friend]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const text = prompt('Bericht aan deze vriend. Dit blijft in de demo, tenzij u later een e-mail klaarzet.');
      if (!text) return;
      state = addFriendMessage(state, btn.dataset.msgFriend, text);
      persist();
      render();
      toast('Bericht bewaard in de demo. Niet verzonden.');
    });
  });
  app.querySelectorAll('[data-invite-friend]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const friend = (state.friends || []).find((f) => f.id === btn.dataset.inviteFriend);
      const draft = draftForState(state, {
        role: 'vriend',
        contact: friend,
        contactName: friend?.name || 'vriend',
        subject: 'Uitnodiging',
        body: `${state.profile.fullName} nodigt u uit.`,
      });
      state = { ...state, emailDraft: draft };
      persist();
      openEmailModal(draft);
    });
  });

  app.querySelectorAll('[data-approve]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state = setApprovalDecision(state, btn.dataset.approve, 'approve');
      persist();
      render();
      toast('Goedgekeurd. Er is niets automatisch betaald.');
    });
  });
  app.querySelectorAll('[data-reject]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state = setApprovalDecision(state, btn.dataset.reject, 'reject');
      persist();
      render();
    });
  });
  app.querySelectorAll('[data-edit-cal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ev = state.calendar.find((e) => e.id === btn.dataset.editCal);
      if (!ev) return;
      const title = prompt('Nieuwe titel', ev.title);
      if (!title) return;
      state = upsertCalendarEvent(state, { ...ev, title });
      persist();
      render();
    });
  });
  document.getElementById('calForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const local = String(fd.get('at') || '');
    state = upsertCalendarEvent(state, {
      title: String(fd.get('title') || '').trim(),
      who: String(fd.get('who') || '').trim(),
      at: local ? new Date(local).toISOString() : new Date().toISOString(),
      kind: 'bezoek',
    });
    persist();
    render();
  });

  const form = document.getElementById('onboardForm');
  form?.addEventListener('input', () => saveOnboardProgress());
  form?.addEventListener('change', () => {
    const nextAnswers = collectOnboardForm();
    saveOnboardProgress(nextAnswers);
    const stepId = ONBOARDING_STEPS[state.onboarding?.step || 0]?.id;
    if (['medicatie', 'aanbieders', 'dagritme', 'zorg'].includes(stepId)) render();
  });
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const nextAnswers = collectOnboardForm();
    const step = Number(state.onboarding?.step) || 0;
    const stepId = ONBOARDING_STEPS[step].id;
    if (stepId !== 'overzicht') {
      const check = validateStep(nextAnswers, stepId);
      if (!check.ok) {
        stepErrors = check.errors;
        saveOnboardProgress(nextAnswers);
        render();
        return;
      }
      stepErrors = [];
      state = { ...state, onboarding: { ...state.onboarding, answers: nextAnswers, step: step + 1, complete: false } };
      persist();
      render();
      return;
    }
    const check = validateAll(nextAnswers);
    if (!check.ok) {
      stepErrors = check.errors;
      saveOnboardProgress(nextAnswers);
      render();
      return;
    }
    stepErrors = [];
    state = applyOnboardingAnswers(state, nextAnswers, { complete: true });
    persist();
    render();
    toast('Profiel bewaard in deze browser.');
  });
  document.getElementById('onboardBack')?.addEventListener('click', () => {
    const nextAnswers = collectOnboardForm();
    stepErrors = [];
    state = {
      ...state,
      onboarding: { ...state.onboarding, answers: nextAnswers, step: Math.max(0, (state.onboarding?.step || 0) - 1), complete: false },
    };
    persist();
    render();
  });
  document.getElementById('addMed')?.addEventListener('click', () => {
    const nextAnswers = collectOnboardForm();
    nextAnswers.medications = [...(nextAnswers.medications || []), { name: '', dose: '', time: '', moment: '', instruction: '' }];
    saveOnboardProgress(nextAnswers);
    render();
  });
  app.querySelectorAll('[data-remove-med]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextAnswers = collectOnboardForm();
      nextAnswers.medications = (nextAnswers.medications || []).filter((_, i) => i !== Number(btn.dataset.removeMed));
      if (!nextAnswers.medications.length) nextAnswers.medications = [{ name: '', dose: '', time: '', moment: '', instruction: '' }];
      saveOnboardProgress(nextAnswers);
      render();
    });
  });
  document.getElementById('makeFamilyLink')?.addEventListener('click', async () => {
    const created = await createAccessLink('family', '', 'Familie');
    if (!created.ok) {
      toast('De familielink kon niet worden gemaakt.');
      return;
    }
    lastCreatedUrl = created.url;
    await refreshLinks();
    toast('Familielink gemaakt. Deel die alleen met familie.');
    try { await navigator.clipboard.writeText(created.url); } catch { /* clipboard kan ontbreken */ }
    render();
  });
  app.querySelectorAll('[data-friend-link]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const friend = (state.friends || []).find((f) => f.id === btn.dataset.friendLink);
      const created = await createAccessLink('friend', friend?.id, friend?.name || 'Vriend');
      if (!created.ok) {
        toast('De vriendenlink kon niet worden gemaakt.');
        return;
      }
      lastCreatedUrl = created.url;
      toast('Vriendenlink gemaakt. Die toont geen privéégegevens.');
      render();
      try { await navigator.clipboard.writeText(created.url); } catch { /* clipboard kan ontbreken */ }
    });
  });
  app.querySelectorAll('[data-revoke-link]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await revokeAccessLink(btn.dataset.revokeLink);
      await refreshLinks();
      render();
      toast('Link ingetrokken.');
    });
  });
  document.getElementById('editProfile')?.addEventListener('click', () => {
    state = {
      ...state,
      view: 'onboarding',
      onboarding: {
        complete: false,
        editing: true,
        step: 0,
        answers: profileToAnswers(state),
      },
    };
    persist();
    render();
  });
}

modalRoot.addEventListener('click', (e) => {
  const t = e.target;
  if (!(t instanceof Element)) return;
  if (t.closest('[data-close-em]') || t.closest('[data-close-reset]') || t.closest('[data-close-mail]')) closeEmergencyModal();
  if (t.closest('#confirmMailOpen') && state.emailDraft) {
    closeEmergencyModal();
    openPreparedMail(state.emailDraft);
  }
  if (t.closest('#bel112')) notifyEmergency('112');
  if (t.closest('#alarmCentre')) notifyEmergency('alarm');
  if (t.closest('#notifyFamily')) notifyEmergency('family');
  if (t.closest('#confirmReset')) {
    stopSpeaking();
    state = clearState();
    persist();
    closeEmergencyModal();
    stepErrors = [];
    render();
    toast('Demo is teruggezet.');
  }
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

async function refreshLinks() {
  if (!syncConfigured()) return;
  const listed = await listAccessLinks();
  if (listed.ok && Array.isArray(listed.data)) accessLinks = listed.data;
}

async function boot() {
  guest = guestLink();
  if (guest) {
    if (!syncConfigured()) guestError = 'Deze uitnodiging kan nu niet worden geopend.';
    render();
    if (syncConfigured()) await pollRemote();
    render();
    startPolling();
    return;
  }
  render();
  startPolling();
  if (syncConfigured() && isOnboardingComplete(state)) {
    lastSync = await syncOwner(state);
    if (lastSync.ok && lastSync.state) {
      state = ensureSocialState(mergeHousehold(state, lastSync.state));
      saveState(state);
      if (!userIsTyping()) render();
    }
    await refreshLinks();
  }
}

boot();

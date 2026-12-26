import { loadState, saveState, clearState } from './state.js';
import {
  applyLeefprofiel,
  confirmMedication,
  confirmPending,
  dayOverviewText,
  euro,
  formatWhen,
  greetingName,
  interpretUtterance,
  leefprofielSummary,
  medicationPrompt,
  medicationStatus,
  monthSummary,
  setApprovalDecision,
  SETUP_STEPS,
  startScenario,
  upsertCalendarEvent,
} from './engine.js';
import { emergencyModalModel, buildEmergencyFeedItem, EMERGENCY_DISCLAIMER } from './emergency.js';
import { speakDutch, startListening, stopSpeaking, recognitionSupported } from './speech.js';

const app = document.getElementById('app');
const toastEl = document.getElementById('toast');
const modalRoot = document.getElementById('modalRoot');

let state = loadState();
let listening = false;
let speaking = false;
let recognizer = null;
let toastTimer = 0;

function persist() {
  saveState(state);
}

function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400);
}

function setView(view) {
  state = { ...state, view };
  persist();
  render();
}

function applyEngine(next, { speak = true } = {}) {
  const openEmergency = next.openEmergency;
  delete next.openEmergency;
  state = next;
  persist();
  render();
  if (openEmergency) {
    openEmergencyModal();
    return;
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

function renderSpeechChrome() {
  const btn = document.getElementById('speechBtn');
  const status = document.getElementById('speechStatus');
  if (!btn || !status) return;
  btn.classList.toggle('listening', listening);
  btn.classList.toggle('speaking', speaking && !listening);
  if (listening) status.textContent = 'Ik luister…';
  else if (speaking) status.textContent = 'Ik spreek rustig…';
  else status.textContent = 'Druk en zeg wat ik voor u kan doen';
}

function onSpeechButton() {
  if (listening && recognizer) {
    try { recognizer.stop(); } catch { /* ignore */ }
    listening = false;
    renderSpeechChrome();
    return;
  }
  if (!recognitionSupported()) {
    toast('Microfoon is hier niet beschikbaar. Kies een voorbeeld.');
    const reply = `U mag ook op een voorbeeld drukken, ${greetingName(state)}.`;
    state = { ...state, conversation: { ...state.conversation, status: 'idle', assistantText: reply, subtitle: reply } };
    persist();
    render();
    speakReply(reply);
    return;
  }
  listening = true;
  renderSpeechChrome();
  recognizer = startListening({
    onresult: (said) => applyEngine(interpretUtterance(state, said)),
    onerror: () => {
      listening = false;
      toast('Ik kon de microfoon niet gebruiken. Kies een voorbeeld.');
      renderSpeechChrome();
    },
    onend: () => {
      listening = false;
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

function roleLabel(role) {
  return ({ kapper: 'Kapper', huisarts: 'Huisarts', apotheek: 'Apotheek', supermarkt: 'Supermarkt', klusjesman: 'Klusjesman', buur: 'Buur / vriend' }[role] || role);
}

function checked(v) {
  return v ? 'checked' : '';
}

function renderSenior() {
  const c = state.conversation || {};
  const pending = !!state.pending;
  const greet = greetingName(state);
  const prompt = medicationPrompt(state);
  const showMed = !!prompt && !pending;
  const large = state.profile.vision === 'groot';
  const clearCaptions = state.profile.hearing === 'slechthorend';
  return `
    <section class="senior-stage" data-view="senior">
      <div class="senior ${pending ? 'is-confirm' : ''} ${large ? 'type-xl' : ''} ${clearCaptions ? 'captions-clear' : ''}">
        <div class="greet">
          <h1 class="hello">Goeiedag, ${escapeHtml(greet)}</h1>
          <p class="ask">${state.profile.tone === 'kort' ? 'Ik luister.' : 'Ik help u rustig, één vraag tegelijk.'}</p>
        </div>

        <div class="speech-wrap">
          <button type="button" class="speech-btn" id="speechBtn" aria-label="Druk en zeg wat ik voor u kan doen">
            <span class="orb-ring" aria-hidden="true"></span>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/></svg>
          </button>
          <p class="speech-status" id="speechStatus">Druk en zeg wat ik voor u kan doen</p>
        </div>

        <div class="audio-row">
          <button type="button" class="pill" id="muteBtn" aria-pressed="${state.muted ? 'true' : 'false'}">${state.muted ? 'Geluid uit' : 'Geluid aan'}</button>
          <button type="button" class="pill" id="calmBtn" aria-pressed="${state.calmSpeech ? 'true' : 'false'}">Rustig tempo</button>
        </div>

        ${state.profile.dayOverviewRepeat ? `<p class="day-recap">${escapeHtml(dayOverviewText(state))}</p>` : ''}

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

        <div class="quick">
          <button type="button" class="quick-pill" data-scenario="brief">Brief</button>
          <button type="button" class="quick-pill" data-scenario="boodschappen">Boodschappen</button>
          <button type="button" class="quick-pill" data-scenario="afspraak">Afspraken</button>
          <button type="button" class="quick-pill" data-scenario="pilletjes">Pilletjes</button>
          <button type="button" class="quick-pill" data-scenario="vergeten">Sofie?</button>
        </div>
      </div>
      <div class="sos-bar">
        <button type="button" class="sos-btn" id="sosBtn">
          <span class="sos-txt"><b>Noodgeval · Bel 112</b><span>${escapeHtml(EMERGENCY_DISCLAIMER)}</span></span>
        </button>
      </div>
    </section>`;
}

function renderFamily() {
  const sum = monthSummary(state);
  const pending = (state.pendingApprovals || []).filter((p) => p.status === 'pending');
  const feed = [...(state.feed || [])].sort((a, b) => new Date(b.at) - new Date(a.at));
  const cal = [...(state.calendar || [])].sort((a, b) => new Date(a.at) - new Date(b.at));
  const memCount = state.repeatedQuestions?.['sofie-visit'] || 0;
  const meds = medicationStatus(state);
  return `
    <section class="portal" data-view="family">
      <header class="portal-head">
        <div>
          <p class="kicker">Familie</p>
          <h1>Goeiedag, Sofie</h1>
          <p class="lead">${escapeHtml(state.profile.fullName)} · ${escapeHtml(state.profile.city)}</p>
        </div>
        <div class="status-pill" id="linkStatusFamily">AI-agent gekoppeld aan leefprofiel</div>
      </header>

      <div class="stats">
        <article><span>Deze maand</span><b>${euro(sum.spent)}</b></article>
        <article><span>Wacht op goedkeuring</span><b>${euro(sum.waiting)}</b></article>
        <article><span>Maandbudget</span><b>${euro(sum.budget)}</b></article>
      </div>

      <div class="portal-grid">
        <section class="surface">
          <h2>Goedkeuren</h2>
          <p class="muted">Drempel ${euro(state.profile.approvalThreshold)}. Geen automatische betalingen.</p>
          ${pending.length ? pending.map((p) => `
            <article class="approval" data-approval="${escapeHtml(p.id)}">
              <div>
                <h3>${escapeHtml(p.title)}</h3>
                <p>${escapeHtml(p.reason)} · <b>${euro(p.amount)}</b></p>
              </div>
              <div class="approval-btns">
                <button type="button" class="btn-ok" data-approve="${escapeHtml(p.id)}">Goedkeuren</button>
                <button type="button" class="btn-no" data-reject="${escapeHtml(p.id)}">Weigeren</button>
              </div>
            </article>`).join('') : '<p class="empty">Niets wacht op goedkeuring.</p>'}
        </section>

        <section class="surface" id="medToday">
          <h2>Medicatie vandaag</h2>
          ${state.profile.takesMedication ? `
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
        </section>

        <section class="surface span2">
          <h2>Vandaag</h2>
          ${memCount >= 2 && state.profile.familySignalRepeats ? `<p class="memory-note">Dagelijkse geheugensteun: de vraag over Sofie werd ${memCount} keer gesteld. Geen diagnose.</p>` : ''}
          <ol class="timeline" id="activityFeed">
            ${feed.map((f) => `
              <li class="k-${escapeHtml(f.kind)}">
                <time>${escapeHtml(formatWhen(f.at, { weekday: 'short' }))}</time>
                <b>${escapeHtml(f.title)}</b>
                <span>${escapeHtml(f.detail)}</span>
              </li>`).join('')}
          </ol>
        </section>

        <section class="surface span2">
          <h2>Gedeelde agenda</h2>
          <ul class="cal-list" id="calendarList">
            ${cal.map((e) => `
              <li>
                <div>
                  <b>${escapeHtml(e.title)}</b>
                  <span>${escapeHtml(formatWhen(e.at))}</span>
                </div>
                <button type="button" class="btn-text" data-edit-cal="${escapeHtml(e.id)}">Aanpassen</button>
              </li>`).join('')}
          </ul>
          <form class="cal-form" id="calForm">
            <label>Titel <input name="title" required placeholder="Sofie komt langs"></label>
            <label>Wanneer <input name="at" type="datetime-local" required></label>
            <label>Wie <input name="who" placeholder="Sofie Peeters"></label>
            <button type="submit" class="btn-ok">Toevoegen</button>
          </form>
        </section>
      </div>
    </section>`;
}

function renderSetup() {
  const p = state.profile;
  const step = Number(state.setupStep) || 1;
  const diet = p.diet || [];
  return `
    <section class="portal setup" data-view="setup">
      <header class="portal-head">
        <div>
          <p class="kicker">Setup aan huis</p>
          <h1>Leefprofiel</h1>
          <p class="lead">White-glove intake. Wat u hier bewaart, stuurt de spraakassistent en het familieportaal meteen.</p>
        </div>
        <div class="status-pill" id="linkStatus">${p.linked ? 'AI-agent gekoppeld aan leefprofiel' : 'Nog niet gekoppeld'}</div>
      </header>

      <div class="wizard-progress" aria-label="Voortgang">
        ${SETUP_STEPS.map((s) => `
          <button type="button" class="step-pill ${s.id === step ? 'on' : ''} ${s.id < step ? 'done' : ''}" data-step="${s.id}">
            <i>${s.id}</i><span>${escapeHtml(s.title)}</span>
          </button>`).join('')}
      </div>
      <p class="progress-label">Stap ${step} van 6 · ${escapeHtml(SETUP_STEPS[step - 1].title)}</p>

      <form id="setupForm" class="setup-form">
        <section class="surface step-panel ${step === 1 ? 'on' : ''}" data-panel="1" id="setup-step-1">
          <h2>Stap 1 · Persoon & zintuigen</h2>
          <div class="form-grid">
            <label>Volledige naam <input name="fullName" value="${escapeHtml(p.fullName)}"></label>
            <label>Aanspreekvorm <input name="greeting" value="${escapeHtml(p.greeting)}"></label>
            <label>Leeftijd <input name="age" type="number" min="60" max="110" value="${escapeHtml(p.age)}"></label>
            <label>Gemeente <input name="city" value="${escapeHtml(p.city)}"></label>
            <label class="span2">Adres <input name="address" value="${escapeHtml(p.address)}"></label>
            <label>Taal / toon
              <select name="tone">
                <option value="warm" ${p.tone === 'warm' ? 'selected' : ''}>Warm & sociaal</option>
                <option value="kort" ${p.tone === 'kort' ? 'selected' : ''}>Kort & rustig</option>
              </select>
            </label>
            <label>Gehoor
              <select name="hearing" id="hearingSelect">
                <option value="goed" ${p.hearing === 'goed' ? 'selected' : ''}>Goed</option>
                <option value="slechthorend" ${p.hearing === 'slechthorend' ? 'selected' : ''}>Licht slechthorend</option>
              </select>
            </label>
            <label>Zicht
              <select name="vision" id="visionSelect">
                <option value="normaal" ${p.vision === 'normaal' ? 'selected' : ''}>Normaal</option>
                <option value="groot" ${p.vision === 'groot' ? 'selected' : ''}>Extra groot lettertype</option>
              </select>
            </label>
          </div>
        </section>

        <section class="surface step-panel ${step === 2 ? 'on' : ''}" data-panel="2" id="setup-step-2">
          <h2>Stap 2 · Pilletjes & medicatie</h2>
          <label class="toggle-row"><input type="checkbox" name="takesMedication" ${checked(p.takesMedication)}> Neemt de persoon pilletjes / medicatie?</label>
          <div id="medEditor" class="${p.takesMedication ? '' : 'is-off'}">
            ${(state.medications || []).map((m, i) => `
              <div class="med-row" data-med="${i}">
                <label>Naam <input name="med-name-${i}" value="${escapeHtml(m.name)}"></label>
                <label>Dosis <input name="med-dose-${i}" value="${escapeHtml(m.dose)}"></label>
                <label>Tijdstip <input name="med-time-${i}" type="time" value="${escapeHtml(m.time)}"></label>
                <label>Moment <input name="med-moment-${i}" value="${escapeHtml(m.moment)}"></label>
                <label class="span2">Instructie <input name="med-instruction-${i}" value="${escapeHtml(m.instruction)}"></label>
                <button type="button" class="btn-text" data-remove-med="${i}">Verwijderen</button>
              </div>`).join('')}
            <button type="button" class="btn-soft" id="addMed">Pilletje toevoegen</button>
          </div>
          <label class="toggle-row"><input type="checkbox" name="medReminderOn" ${checked(p.medReminderOn)}> AI-herinnering</label>
          <label class="toggle-row"><input type="checkbox" name="notifyFamilyIfUnconfirmed" ${checked(p.notifyFamilyIfUnconfirmed)}> Familie verwittigen als niet bevestigd na 60 min</label>
        </section>

        <section class="surface step-panel ${step === 3 ? 'on' : ''}" data-panel="3" id="setup-step-3">
          <h2>Stap 3 · Geheugen & vergeetachtigheid</h2>
          <label>Mate van vergeetachtigheid
            <select name="forgetfulness" id="forgetSelect">
              <option value="niet" ${p.forgetfulness === 'niet' ? 'selected' : ''}>Niet vergeetachtig</option>
              <option value="licht" ${p.forgetfulness === 'licht' ? 'selected' : ''}>Licht vergeetachtig</option>
              <option value="snel" ${p.forgetfulness === 'snel' ? 'selected' : ''}>Snel vergeetachtig — extra geduld & herhaling</option>
            </select>
          </label>
          <label class="toggle-row"><input type="checkbox" name="antiDuplicate" ${checked(p.antiDuplicate)}> Anti-dubbelbeveiliging</label>
          <label class="toggle-row"><input type="checkbox" name="dayOverviewRepeat" ${checked(p.dayOverviewRepeat)}> Zachte dagoverzicht-herhaling</label>
          <label class="toggle-row"><input type="checkbox" name="familySignalRepeats" ${checked(p.familySignalRepeats)}> Discreet familiesignaal bij herhaalde vragen</label>
          <p class="muted">Dit is dagelijkse geheugensteun, geen medische diagnose.</p>
        </section>

        <section class="surface step-panel ${step === 4 ? 'on' : ''}" data-panel="4" id="setup-step-4">
          <h2>Stap 4 · Dagritme, voeding & mobiliteit</h2>
          <div class="form-grid">
            <label>Opstaantijd <input name="wakeTime" type="time" value="${escapeHtml(p.wakeTime)}"></label>
            <label>Slaaptijd <input name="sleepTime" type="time" value="${escapeHtml(p.sleepTime)}"></label>
            <label>Middagdutje van <input name="napStart" type="time" value="${escapeHtml(p.napStart)}"></label>
            <label>tot <input name="napEnd" type="time" value="${escapeHtml(p.napEnd)}"></label>
            <label class="span2">Interesses / hobby’s <input name="hobbies" value="${escapeHtml(p.hobbies)}"></label>
            <label class="span2">Allergieën <input name="allergies" value="${escapeHtml(p.allergies)}" placeholder="bv. noten"></label>
          </div>
          <p class="field-label">Dieet</p>
          <div class="chip-row">
            ${['zoutarm', 'lactosevrij', 'suikerarm'].map((d) => `
              <label class="pill-check"><input type="checkbox" name="diet" value="${d}" ${diet.includes(d) ? 'checked' : ''}> ${d}</label>`).join('')}
          </div>
          <label>Mobiliteit
            <select name="mobility">
              <option value="te-voet" ${p.mobility === 'te-voet' ? 'selected' : ''}>Zelfstandig te voet</option>
              <option value="rollator" ${p.mobility === 'rollator' ? 'selected' : ''}>Rollator</option>
              <option value="rolstoel" ${p.mobility === 'rolstoel' ? 'selected' : ''}>Rolstoel</option>
              <option value="vervoer" ${p.mobility === 'vervoer' ? 'selected' : ''}>Vervoer nodig bij afspraken</option>
            </select>
          </label>
          <label>Huisnotities <input name="homeNotes" value="${escapeHtml(p.homeNotes)}"></label>
        </section>

        <section class="surface step-panel ${step === 5 ? 'on' : ''}" data-panel="5" id="setup-step-5">
          <h2>Stap 5 · Vaste adressen & vertrouwde personen</h2>
          <div id="trustedList">
            ${state.trusted.map((t, i) => `
              <div class="trusted-row" data-trusted="${i}">
                <label>Rol
                  <select name="role-${i}">
                    ${['kapper', 'huisarts', 'apotheek', 'supermarkt', 'klusjesman', 'buur'].map((r) => `<option value="${r}" ${t.role === r ? 'selected' : ''}>${roleLabel(r)}</option>`).join('')}
                  </select>
                </label>
                <label>Naam <input name="name-${i}" value="${escapeHtml(t.name)}"></label>
                <label>Adres <input name="address-${i}" value="${escapeHtml(t.address)}"></label>
                <label>Telefoon <input name="phone-${i}" value="${escapeHtml(t.phone)}"></label>
              </div>`).join('')}
          </div>
          <label>Favoriete producten <input name="favoriteProducts" value="${escapeHtml(p.favoriteProducts)}"></label>
          <button type="button" class="btn-soft" id="addTrusted">Persoon toevoegen</button>
        </section>

        <section class="surface step-panel ${step === 6 ? 'on' : ''}" data-panel="6" id="setup-step-6">
          <h2>Stap 6 · Familie, noodcontacten & AI-grenzen</h2>
          <div class="form-grid">
            <label>Familiecontact <input name="daughterName" value="${escapeHtml(state.contacts.daughter.name)}"></label>
            <label>Telefoon <input name="daughterPhone" value="${escapeHtml(state.contacts.daughter.phone)}"></label>
            <label>Dagoverzicht naar <input name="digestRecipient" value="${escapeHtml(p.digestRecipient)}"></label>
            <label>Mag goedkeuren <input name="approver" value="${escapeHtml(p.approver)}"></label>
            <label>Noodcontact <input name="emName" value="${escapeHtml(state.contacts.emergency.name)}"></label>
            <label>Telefoon noodcontact <input name="emPhone" value="${escapeHtml(state.contacts.emergency.phone)}"></label>
            <label>Goedkeuringsdrempel (€) <input name="approvalThreshold" type="number" min="0" value="${escapeHtml(p.approvalThreshold)}"></label>
            <label>Maandbudget (€) <input name="monthlyBudget" type="number" min="0" value="${escapeHtml(p.monthlyBudget)}"></label>
          </div>
          <div class="summary-card" id="profileSummary">
            <b>AI-agent gekoppeld aan leefprofiel</b>
            <p>${escapeHtml(leefprofielSummary(state).join(' · '))}</p>
          </div>
        </section>

        <div class="wizard-nav">
          <button type="button" class="btn-soft" id="prevStep" ${step === 1 ? 'disabled' : ''}>Vorige</button>
          <button type="submit" class="btn-ok" id="saveSetup">Bewaren</button>
          <button type="button" class="btn-soft" id="nextStep" ${step === 6 ? 'disabled' : ''}>Volgende</button>
        </div>
      </form>
    </section>`;
}

function render() {
  const view = state.view || 'senior';
  document.body.dataset.view = view;
  document.body.classList.toggle('type-xl', state.profile?.vision === 'groot');
  let main = '';
  if (view === 'family') main = renderFamily();
  else if (view === 'setup') main = renderSetup();
  else main = renderSenior();

  app.innerHTML = `
    <header class="topbar">
      <div class="brand">Elderly Bot</div>
      <div class="segmented" role="tablist" aria-label="Rol kiezen">
        <button type="button" class="viewbtn" data-view="senior" aria-pressed="${view === 'senior'}">Oudere</button>
        <button type="button" class="viewbtn" data-view="family" aria-pressed="${view === 'family'}">Familie</button>
        <button type="button" class="viewbtn" data-view="setup" aria-pressed="${view === 'setup'}">Setup</button>
      </div>
      <div class="top-actions">
        <span class="demo-pill" title="Demo / Simulatie (geen echte AI-tokens)">Demo</span>
        <span class="sr-only">Demo / Simulatie (geen echte AI-tokens)</span>
        <button type="button" class="icon-btn" id="resetBtn" aria-label="Reset demo" title="Reset demo">↺</button>
      </div>
    </header>
    ${main}
  `;
  bind();
  renderSpeechChrome();
}

function collectSetup(fd) {
  const trusted = state.trusted.map((t, i) => ({
    ...t,
    role: String(fd.get('role-' + i) || t.role),
    name: String(fd.get('name-' + i) || t.name),
    address: String(fd.get('address-' + i) || t.address),
    phone: String(fd.get('phone-' + i) || t.phone),
  }));
  const medications = (state.medications || []).map((m, i) => ({
    ...m,
    name: String(fd.get('med-name-' + i) || m.name),
    dose: String(fd.get('med-dose-' + i) || m.dose),
    time: String(fd.get('med-time-' + i) || m.time),
    moment: String(fd.get('med-moment-' + i) || m.moment),
    instruction: String(fd.get('med-instruction-' + i) || m.instruction),
  }));
  return {
    profile: {
      fullName: String(fd.get('fullName') || state.profile.fullName),
      greeting: String(fd.get('greeting') || state.profile.greeting),
      age: Number(fd.get('age') || state.profile.age),
      city: String(fd.get('city') || state.profile.city),
      address: String(fd.get('address') || state.profile.address),
      tone: String(fd.get('tone') || state.profile.tone),
      hearing: String(fd.get('hearing') || state.profile.hearing),
      vision: String(fd.get('vision') || state.profile.vision),
      takesMedication: fd.get('takesMedication') === 'on',
      medReminderOn: fd.get('medReminderOn') === 'on',
      notifyFamilyIfUnconfirmed: fd.get('notifyFamilyIfUnconfirmed') === 'on',
      forgetfulness: String(fd.get('forgetfulness') || state.profile.forgetfulness),
      antiDuplicate: fd.get('antiDuplicate') === 'on',
      dayOverviewRepeat: fd.get('dayOverviewRepeat') === 'on',
      familySignalRepeats: fd.get('familySignalRepeats') === 'on',
      wakeTime: String(fd.get('wakeTime') || state.profile.wakeTime),
      sleepTime: String(fd.get('sleepTime') || state.profile.sleepTime),
      napStart: String(fd.get('napStart') || state.profile.napStart),
      napEnd: String(fd.get('napEnd') || state.profile.napEnd),
      hobbies: String(fd.get('hobbies') || state.profile.hobbies),
      allergies: String(fd.get('allergies') || ''),
      diet: fd.getAll('diet').map(String),
      mobility: String(fd.get('mobility') || state.profile.mobility),
      homeNotes: String(fd.get('homeNotes') || state.profile.homeNotes),
      favoriteProducts: String(fd.get('favoriteProducts') || state.profile.favoriteProducts),
      digestRecipient: String(fd.get('digestRecipient') || state.profile.digestRecipient),
      approver: String(fd.get('approver') || state.profile.approver),
      approvalThreshold: Number(fd.get('approvalThreshold') || state.profile.approvalThreshold),
      monthlyBudget: Number(fd.get('monthlyBudget') || state.profile.monthlyBudget),
      linked: true,
    },
    trusted,
    medications,
    contacts: {
      daughter: { ...state.contacts.daughter, name: String(fd.get('daughterName') || state.contacts.daughter.name), phone: String(fd.get('daughterPhone') || state.contacts.daughter.phone) },
      emergency: { ...state.contacts.emergency, name: String(fd.get('emName') || state.contacts.emergency.name), phone: String(fd.get('emPhone') || state.contacts.emergency.phone) },
    },
  };
}

function saveSetupFromForm() {
  const form = document.getElementById('setupForm');
  if (!form) return;
  const fd = new FormData(form);
  state = applyLeefprofiel(state, collectSetup(fd));
  persist();
}

function bind() {
  app.querySelectorAll('.viewbtn').forEach((btn) => btn.addEventListener('click', () => setView(btn.dataset.view)));
  document.getElementById('resetBtn')?.addEventListener('click', () => {
    stopSpeaking();
    state = clearState();
    persist();
    closeEmergencyModal();
    render();
    toast('Demo is teruggezet.');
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
    btn.addEventListener('click', () => applyEngine(startScenario(state, btn.dataset.scenario)));
  });
  document.getElementById('sosBtn')?.addEventListener('click', () => openEmergencyModal());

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
    });
    persist();
    render();
  });

  app.querySelectorAll('[data-step]').forEach((btn) => {
    btn.addEventListener('click', () => {
      saveSetupFromForm();
      state = { ...state, setupStep: Number(btn.dataset.step) };
      persist();
      render();
      document.getElementById('setup-step-' + state.setupStep)?.scrollIntoView({ block: 'start' });
    });
  });
  document.getElementById('prevStep')?.addEventListener('click', () => {
    saveSetupFromForm();
    state = { ...state, setupStep: Math.max(1, (state.setupStep || 1) - 1) };
    persist();
    render();
  });
  document.getElementById('nextStep')?.addEventListener('click', () => {
    saveSetupFromForm();
    state = { ...state, setupStep: Math.min(6, (state.setupStep || 1) + 1) };
    persist();
    render();
  });
  document.getElementById('addTrusted')?.addEventListener('click', () => {
    saveSetupFromForm();
    state = { ...state, trusted: [...state.trusted, { id: 't-' + Date.now(), role: 'buur', name: '', address: '', phone: '' }] };
    persist();
    render();
  });
  document.getElementById('addMed')?.addEventListener('click', () => {
    saveSetupFromForm();
    state = {
      ...state,
      medications: [...(state.medications || []), { id: 'med-' + Date.now(), name: '', dose: '1', time: '08:00', moment: 'bij ontbijt', instruction: '' }],
    };
    persist();
    render();
  });
  app.querySelectorAll('[data-remove-med]').forEach((btn) => {
    btn.addEventListener('click', () => {
      saveSetupFromForm();
      const idx = Number(btn.dataset.removeMed);
      state = { ...state, medications: state.medications.filter((_, i) => i !== idx) };
      persist();
      render();
    });
  });
  document.getElementById('setupForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    saveSetupFromForm();
    render();
    toast('Leefprofiel bewaard. Alles is meteen gekoppeld.');
  });
}

modalRoot.addEventListener('click', (e) => {
  const t = e.target;
  if (!(t instanceof Element)) return;
  if (t.closest('[data-close-em]')) closeEmergencyModal();
  if (t.closest('#bel112')) notifyEmergency('112');
  if (t.closest('#alarmCentre')) notifyEmergency('alarm');
  if (t.closest('#notifyFamily')) notifyEmergency('family');
});

render();

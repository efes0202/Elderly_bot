import { loadState, saveState, clearState } from './state.js';
import {
  applyLeefprofiel,
  confirmPending,
  euro,
  formatWhen,
  greetingName,
  interpretUtterance,
  monthSummary,
  setApprovalDecision,
  startScenario,
  upsertCalendarEvent,
} from './engine.js';
import { emergencyModalModel, buildEmergencyFeedItem, EMERGENCY_DISCLAIMER } from './emergency.js';
import { speakDutch, startListening, stopSpeaking, recognitionSupported, speechSupported } from './speech.js';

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
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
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
  if (speak && state.conversation?.subtitle) {
    speakReply(state.conversation.subtitle);
  }
}

function speakReply(text) {
  stopSpeaking();
  speaking = true;
  renderSpeechChrome();
  speakDutch(text, {
    muted: state.muted,
    volume: state.volume,
    calm: state.calmSpeech,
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
  else status.textContent = 'Druk en zeg wat ik voor u kan regelen';
}

function handleUtterance(text) {
  applyEngine(interpretUtterance(state, text));
}

function onSpeechButton() {
  if (listening && recognizer) {
    try { recognizer.stop(); } catch { /* ignore */ }
    listening = false;
    renderSpeechChrome();
    return;
  }
  if (!recognitionSupported()) {
    toast('Microfoon is hier niet beschikbaar. Kies gerust een voorbeeld hieronder.');
    const reply = `U mag ook op een voorbeeld drukken, ${greetingName(state)}. Dan doe ik alsof ik u hoorde.`;
    state = {
      ...state,
      conversation: { ...state.conversation, status: 'idle', assistantText: reply, subtitle: reply },
    };
    persist();
    render();
    speakReply(reply);
    return;
  }
  listening = true;
  renderSpeechChrome();
  recognizer = startListening({
    onresult: (said) => handleUtterance(said),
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
      <p class="em-lead">Blijf kalm. Bel eerst de hulpdiensten. Deze demo is geen erkend personenalarm.</p>
      <a class="btn-112" id="bel112" href="${model.telHref}">${escapeHtml(model.primaryLabel)}</a>
      <button type="button" class="btn-alarm" id="alarmCentre">${escapeHtml(model.alarmCentreLabel)}</button>
      <button type="button" class="btn-notify" id="notifyFamily">Verwittig ${escapeHtml(model.notify.join(' en '))}</button>
      <p class="em-disclaimer" id="emDisclaimer">${escapeHtml(EMERGENCY_DISCLAIMER)}</p>
      <button type="button" class="btn-close-em" data-close-em="1">Sluiten</button>
    </div>`;
}

function closeEmergencyModal() {
  modalRoot.hidden = true;
  modalRoot.innerHTML = '';
}

function notifyEmergency(kind) {
  const item = buildEmergencyFeedItem(state);
  if (kind === 'alarm') {
    item.detail = 'Simulatie alarmcentrale gekozen. Eerst blijft Bel 112. ' + EMERGENCY_DISCLAIMER + '.';
  }
  state = {
    ...state,
    lastEmergencyAt: new Date().toISOString(),
    feed: [item, ...(state.feed || [])],
  };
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
  return (
    {
      kapper: 'Kapper',
      huisarts: 'Huisarts',
      apotheek: 'Apotheek',
      supermarkt: 'Supermarkt',
      klusjesman: 'Klusjesman',
    }[role] || role
  );
}

function renderSenior() {
  const c = state.conversation || {};
  const pending = !!state.pending;
  const greet = greetingName(state);
  return `
    <section class="senior-stage" data-view="senior">
      <div class="senior ${pending ? 'is-confirm' : ''} ${c.status === 'answered' || c.status === 'speaking' ? 'has-reply' : ''}">
        <header class="s-top">
          <div class="s-brand"><span class="logo-dot"></span> Elderly Bot</div>
          <div class="avatar" aria-hidden="true">MP</div>
        </header>
        <div class="greet">
          <h1 class="hello">Goeiedag, ${escapeHtml(greet)}</h1>
          <p class="ask">Ik help u rustig, één vraag tegelijk.</p>
        </div>

        <div class="speech-wrap">
          <button type="button" class="speech-btn" id="speechBtn" aria-label="Druk en zeg wat ik voor u kan regelen">
            <span class="speech-rings" aria-hidden="true"></span>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/></svg>
          </button>
          <p class="speech-status" id="speechStatus">Druk en zeg wat ik voor u kan regelen</p>
        </div>

        <div class="audio-row">
          <button type="button" class="chip" id="muteBtn" aria-pressed="${state.muted ? 'true' : 'false'}">${state.muted ? 'Geluid uit' : 'Geluid aan'}</button>
          <label class="vol">Volume
            <input id="volume" type="range" min="0" max="1" step="0.05" value="${state.volume}">
          </label>
          <button type="button" class="chip" id="calmBtn" aria-pressed="${state.calmSpeech ? 'true' : 'false'}">Rustig spreektempo</button>
        </div>
        <p class="speech-hint">${speechSupported() ? 'Antwoorden worden voorgelezen én groot op het scherm gezet.' : 'Voorlezen is hier niet beschikbaar. Lees het grote onderschrift.'}</p>

        <div class="subtitle-card" id="subtitleCard" aria-live="polite">
          <p class="subtitle-kicker">Onderschrift</p>
          <p class="subtitle" id="subtitle">${escapeHtml(c.subtitle || '')}</p>
        </div>

        ${c.scan ? `
          <article class="scan-card ${c.scan.kind === 'sms' ? 'scan-sms' : 'scan-invoice'}" id="scanCard">
            <p class="scan-kicker">${escapeHtml(c.scan.title)}</p>
            <p class="scan-body">${escapeHtml(c.scan.body)}</p>
          </article>` : ''}

        ${pending ? `
          <div class="confirm-row" id="confirmRow">
            <p class="confirm-q">Mag ik dit doen?</p>
            <div class="confirm-btns">
              <button type="button" class="btn-ja" id="btnJa">Ja</button>
              <button type="button" class="btn-nee" id="btnNee">Nee</button>
            </div>
          </div>` : ''}

        <div class="quick">
          <p class="quick-label">Voorbeelden voor deze demo</p>
          <div class="quick-grid">
            <button type="button" class="quick-btn" data-scenario="brief">Brief / factuur</button>
            <button type="button" class="quick-btn" data-scenario="boodschappen">Boodschappen</button>
            <button type="button" class="quick-btn" data-scenario="afspraak">Afspraken</button>
            <button type="button" class="quick-btn warm" data-scenario="vergeten">Wanneer komt Sofie langs?</button>
          </div>
        </div>
      </div>
      <div class="sos-bar">
        <button type="button" class="sos-btn" id="sosBtn">
          <span class="sos-ico" aria-hidden="true">☎</span>
          <span class="sos-txt"><b>Noodgeval — Bel 112</b><span>${escapeHtml(EMERGENCY_DISCLAIMER)}</span></span>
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
  return `
    <section class="portal" data-view="family">
      <header class="portal-head">
        <div>
          <p class="kicker">Familieportaal</p>
          <h1>Goeiedag, Sofie</h1>
          <p class="lead">Dagelijkse check-in van ${escapeHtml(state.profile.fullName)} in ${escapeHtml(state.profile.city)}.</p>
        </div>
        <div class="status-pill ok">AI-agent gekoppeld aan leefprofiel</div>
      </header>

      <div class="stats">
        <article><span>Deze maand</span><b>${euro(sum.spent)}</b></article>
        <article><span>Wacht op goedkeuring</span><b>${euro(sum.waiting)}</b></article>
        <article><span>Maandbudget</span><b>${euro(sum.budget)}</b></article>
      </div>
      <p class="pay-note">Geen automatische betalingen door de AI in v1 — alleen klaarzetten en goedkeuren.</p>

      <div class="portal-grid">
        <section class="card">
          <h2>1-klik goedkeuring</h2>
          <p class="muted">Drempel nu: ${euro(state.profile.approvalThreshold)}. Nieuwe aanbieders vragen altijd goedkeuring.</p>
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

        <section class="card">
          <h2>Dagelijkse check-in & activiteiten</h2>
          ${memCount >= 2 ? `<p class="memory-note">Dagelijkse geheugensteun: de vraag over Sofie werd ${memCount} keer gesteld. Geen diagnose.</p>` : ''}
          <ol class="feed" id="activityFeed">
            ${feed.map((f) => `
              <li class="feed-item k-${escapeHtml(f.kind)}">
                <time>${escapeHtml(formatWhen(f.at, { weekday: 'short' }))}</time>
                <b>${escapeHtml(f.title)}</b>
                <span>${escapeHtml(f.detail)}</span>
              </li>`).join('')}
          </ol>
        </section>

        <section class="card span2">
          <h2>Gedeelde agenda & herinneringen</h2>
          <ul class="cal-list" id="calendarList">
            ${cal.map((e) => `
              <li>
                <div>
                  <b>${escapeHtml(e.title)}</b>
                  <span>${escapeHtml(formatWhen(e.at))} · ${escapeHtml(e.who || '')}</span>
                </div>
                <button type="button" class="chip" data-edit-cal="${escapeHtml(e.id)}">Aanpassen</button>
              </li>`).join('')}
          </ul>
          <form class="cal-form" id="calForm">
            <label>Titel <input name="title" required placeholder="Sofie komt langs"></label>
            <label>Wanneer <input name="at" type="datetime-local" required></label>
            <label>Wie <input name="who" placeholder="Sofie Peeters"></label>
            <button type="submit" class="btn-ok">Toevoegen aan agenda</button>
          </form>
        </section>
      </div>
    </section>`;
}

function renderSetup() {
  const p = state.profile;
  return `
    <section class="portal setup" data-view="setup">
      <header class="portal-head">
        <div>
          <p class="kicker">Setup aan huis</p>
          <h1>Leefprofiel & koppeling</h1>
          <p class="lead">Eenmalige begeleiding aan huis door een specialist of student, of setup door familie op afstand.</p>
        </div>
        <div class="status-pill ${p.linked ? 'ok' : ''}" id="linkStatus">${p.linked ? 'AI-agent gekoppeld aan leefprofiel' : 'Nog niet gekoppeld'}</div>
      </header>

      <form id="setupForm" class="setup-form">
        <section class="card">
          <h2>Persoonlijke gegevens & aanspreekvorm</h2>
          <div class="form-grid">
            <label>Volledige naam <input name="fullName" value="${escapeHtml(p.fullName)}"></label>
            <label>Aanspreekvorm <input name="greeting" value="${escapeHtml(p.greeting)}"></label>
            <label>Leeftijd <input name="age" type="number" min="60" max="110" value="${escapeHtml(p.age)}"></label>
            <label>Gemeente <input name="city" value="${escapeHtml(p.city)}"></label>
            <label class="span2">Adres <input name="address" value="${escapeHtml(p.address)}"></label>
          </div>
        </section>

        <section class="card">
          <h2>Vaste vertrouwde personen & adressen</h2>
          <div id="trustedList">
            ${state.trusted.map((t, i) => `
              <div class="trusted-row" data-trusted="${i}">
                <label>Rol
                  <select name="role-${i}">
                    ${['kapper', 'huisarts', 'apotheek', 'supermarkt', 'klusjesman'].map((r) => `<option value="${r}" ${t.role === r ? 'selected' : ''}>${roleLabel(r)}</option>`).join('')}
                  </select>
                </label>
                <label>Naam <input name="name-${i}" value="${escapeHtml(t.name)}"></label>
                <label>Adres <input name="address-${i}" value="${escapeHtml(t.address)}"></label>
                <label>Telefoon <input name="phone-${i}" value="${escapeHtml(t.phone)}"></label>
              </div>`).join('')}
          </div>
          <button type="button" class="chip" id="addTrusted">Vertrouwde persoon toevoegen</button>
        </section>

        <section class="card">
          <h2>Familiecontacten & noodcontact</h2>
          <div class="form-grid">
            <label>Dochter <input name="daughterName" value="${escapeHtml(state.contacts.daughter.name)}"></label>
            <label>Telefoon dochter <input name="daughterPhone" value="${escapeHtml(state.contacts.daughter.phone)}"></label>
            <label>Vast noodcontact <input name="emName" value="${escapeHtml(state.contacts.emergency.name)}"></label>
            <label>Telefoon noodcontact <input name="emPhone" value="${escapeHtml(state.contacts.emergency.phone)}"></label>
          </div>
        </section>

        <section class="card">
          <h2>AI-regels & grenzen</h2>
          <div class="form-grid">
            <label>Goedkeuringsdrempel (€) <input name="approvalThreshold" type="number" min="0" step="1" value="${escapeHtml(p.approvalThreshold)}"></label>
            <label>Maandbudget (€) <input name="monthlyBudget" type="number" min="0" step="1" value="${escapeHtml(p.monthlyBudget)}"></label>
            <label>Spreektempo
              <select name="speechRate">
                <option value="rustig" ${p.speechRate === 'rustig' ? 'selected' : ''}>Rustig</option>
                <option value="normaal" ${p.speechRate === 'normaal' ? 'selected' : ''}>Normaal</option>
              </select>
            </label>
            <label>Medicatieherinnering <input name="medicationReminderTime" type="time" value="${escapeHtml(p.medicationReminderTime)}"></label>
            <label>Afspraakherinnering <input name="appointmentReminderTime" type="time" value="${escapeHtml(p.appointmentReminderTime)}"></label>
          </div>
        </section>

        <button type="submit" class="btn-save" id="saveSetup">Leefprofiel bewaren</button>
      </form>
    </section>`;
}

function render() {
  const view = state.view || 'senior';
  document.body.dataset.view = view;
  let main = '';
  if (view === 'family') main = renderFamily();
  else if (view === 'setup') main = renderSetup();
  else main = renderSenior();

  app.innerHTML = `
    <div class="demobar">
      <div class="demobar-brand"><span class="logo-dot"></span> Elderly Bot <span class="vtag">DEMO</span></div>
      <div class="segmented" role="tablist" aria-label="Rol kiezen">
        <button type="button" class="viewbtn" data-view="senior" aria-pressed="${view === 'senior'}">Oudere (Spraak-assistent)</button>
        <button type="button" class="viewbtn" data-view="family" aria-pressed="${view === 'family'}">Familieportaal</button>
        <button type="button" class="viewbtn" data-view="setup" aria-pressed="${view === 'setup'}">Setup aan huis (Leefprofiel)</button>
      </div>
      <button type="button" class="resetbtn" id="resetBtn">Reset demo</button>
    </div>
    <div class="fictionbar">Demo / Simulatie (geen echte AI-tokens) · Fictieve gegevens uit Antwerpen · ${escapeHtml(EMERGENCY_DISCLAIMER)}</div>
    ${main}
  `;
  bind();
  renderSpeechChrome();
}

function bind() {
  app.querySelectorAll('.viewbtn').forEach((btn) => {
    btn.addEventListener('click', () => setView(btn.dataset.view));
  });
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
  document.getElementById('volume')?.addEventListener('input', (e) => {
    state = { ...state, volume: Number(e.target.value) };
    persist();
  });
  document.getElementById('calmBtn')?.addEventListener('click', () => {
    const calm = !state.calmSpeech;
    state = {
      ...state,
      calmSpeech: calm,
      profile: { ...state.profile, speechRate: calm ? 'rustig' : 'normaal' },
    };
    persist();
    render();
  });
  document.getElementById('btnJa')?.addEventListener('click', () => applyEngine(confirmPending(state, true)));
  document.getElementById('btnNee')?.addEventListener('click', () => applyEngine(confirmPending(state, false)));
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
      toast('Geweigerd.');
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
    const at = local ? new Date(local).toISOString() : new Date().toISOString();
    state = upsertCalendarEvent(state, {
      title: String(fd.get('title') || '').trim(),
      who: String(fd.get('who') || '').trim(),
      at,
    });
    persist();
    render();
    toast('Agenda bijgewerkt. Maria krijgt dit antwoord voortaan.');
  });

  document.getElementById('addTrusted')?.addEventListener('click', () => {
    state = {
      ...state,
      trusted: [...state.trusted, { id: 't-' + Date.now(), role: 'klusjesman', name: '', address: '', phone: '' }],
    };
    persist();
    render();
  });

  document.getElementById('setupForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const trusted = state.trusted.map((t, i) => ({
      ...t,
      role: String(fd.get('role-' + i) || t.role),
      name: String(fd.get('name-' + i) || t.name),
      address: String(fd.get('address-' + i) || t.address),
      phone: String(fd.get('phone-' + i) || t.phone),
    }));
    const speechRate = String(fd.get('speechRate') || 'rustig');
    state = applyLeefprofiel(state, {
      profile: {
        fullName: String(fd.get('fullName') || ''),
        greeting: String(fd.get('greeting') || ''),
        age: Number(fd.get('age') || 81),
        city: String(fd.get('city') || ''),
        address: String(fd.get('address') || ''),
        approvalThreshold: Number(fd.get('approvalThreshold') || 40),
        monthlyBudget: Number(fd.get('monthlyBudget') || 250),
        speechRate,
        medicationReminderTime: String(fd.get('medicationReminderTime') || '08:00'),
        appointmentReminderTime: String(fd.get('appointmentReminderTime') || '09:00'),
        linked: true,
      },
      trusted,
      contacts: {
        daughter: { ...state.contacts.daughter, name: String(fd.get('daughterName') || ''), phone: String(fd.get('daughterPhone') || '') },
        emergency: { ...state.contacts.emergency, name: String(fd.get('emName') || ''), phone: String(fd.get('emPhone') || '') },
      },
      calmSpeech: speechRate === 'rustig',
    });
    persist();
    render();
    toast('Leefprofiel bewaard. De spraakassistent gebruikt dit meteen.');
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

if (speechSupported()) {
  window.speechSynthesis.addEventListener('voiceschanged', () => {});
}

render();

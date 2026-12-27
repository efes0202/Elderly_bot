/** Web Speech helpers — altijd optioneel; ondertitels blijven de bron van waarheid. */

export function speechSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function recognitionSupported() {
  return typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
}

function pickDutchVoice() {
  if (!speechSupported()) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  return (
    voices.find((v) => /nl-BE/i.test(v.lang)) ||
    voices.find((v) => /^nl/i.test(v.lang)) ||
    null
  );
}

export function stopSpeaking() {
  try {
    if (speechSupported()) window.speechSynthesis.cancel();
  } catch {
    /* ignore */
  }
}

export function speakDutch(text, { muted, volume, calm, rate, onend } = {}) {
  if (muted || !speechSupported() || !text) {
    if (onend) onend();
    return false;
  }
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'nl-BE';
    u.rate = typeof rate === 'number' ? rate : calm ? 0.82 : 1;
    u.pitch = 1;
    u.volume = Math.max(0, Math.min(1, volume ?? 0.9));
    const voice = pickDutchVoice();
    if (voice) u.voice = voice;
    u.onend = () => onend && onend();
    u.onerror = () => onend && onend();
    window.speechSynthesis.speak(u);
    return true;
  } catch {
    if (onend) onend();
    return false;
  }
}

export function startListening({ onresult, onerror, onend } = {}) {
  const Ctor = recognitionSupported();
  if (!Ctor) {
    if (onerror) onerror(new Error('geen-spraakherkenning'));
    return null;
  }
  try {
    const rec = new Ctor();
    rec.lang = 'nl-BE';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const said = ev.results?.[0]?.[0]?.transcript || '';
      if (onresult) onresult(said);
    };
    rec.onerror = (ev) => onerror && onerror(ev?.error || ev);
    rec.onend = () => onend && onend();
    rec.start();
    return rec;
  } catch (err) {
    if (onerror) onerror(err);
    return null;
  }
}

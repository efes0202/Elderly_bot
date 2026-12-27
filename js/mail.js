/** E-mail wordt alleen klaargezet. De app verstuurt zelf niets. */

export const TEST_INBOX = 'enio.finizola@gmail.com';

export function isDemoPersona(state) {
  return !!(state?.demoPersona || state?.profile?.demoPersona);
}

export function emailForContact(state, contact) {
  const own = String(contact?.email || '').trim();
  if (own) return own;
  if (isDemoPersona(state)) return TEST_INBOX;
  return '';
}

export function buildEmailDraft({ role, contactName, subject, body, to, demo = false }) {
  const recipient = String(to || '').trim();
  if (!recipient) {
    return {
      to: '',
      role: String(role || 'contact').trim(),
      contactName: contactName || '',
      subject: '',
      body: String(body || '').trim(),
      gmailUrl: '',
      mailtoUrl: '',
      preparedOnly: true,
      missingEmail: true,
    };
  }
  const safeRole = String(role || 'contact').trim();
  const prefix = demo ? '[Eldy-test]' : '[Eldy]';
  const safeSubject = `${prefix} ${safeRole}${contactName ? ' · ' + contactName : ''}${subject ? ' — ' + subject : ''}`;
  const safeBody = String(body || '').trim();
  const params = new URLSearchParams({
    view: 'cm',
    fs: '1',
    to: recipient,
    su: safeSubject,
    body: safeBody,
  });
  return {
    to: recipient,
    role: safeRole,
    contactName: contactName || '',
    subject: safeSubject,
    body: safeBody,
    gmailUrl: `https://mail.google.com/mail/?view=cm&${params.toString()}`,
    mailtoUrl: `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent(safeSubject)}&body=${encodeURIComponent(safeBody)}`,
    preparedOnly: true,
    missingEmail: false,
  };
}

export function draftForState(state, { role, contact, contactName, subject, body }) {
  return buildEmailDraft({
    role,
    contactName: contactName || contact?.name || '',
    subject,
    body,
    to: emailForContact(state, contact),
    demo: isDemoPersona(state),
  });
}

export function draftStatusText(draft) {
  if (draft?.missingEmail) return `Er is geen e-mailadres voor ${draft.contactName || draft.role}. Er is niets klaargezet.`;
  return `E-mail klaargezet voor ${draft.contactName || draft.role}. Nog niet verzonden. Onderwerp: ${draft.subject}`;
}

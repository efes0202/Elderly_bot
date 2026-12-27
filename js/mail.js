/** E-mail wordt alleen klaargezet. De app verstuurt zelf niets. */

export const TEST_INBOX = 'enio.finizola@gmail.com';

export function buildEmailDraft({ role, contactName, subject, body, to = TEST_INBOX }) {
  const safeRole = String(role || 'contact').trim();
  const safeSubject = `[Eldy-test] ${safeRole}${contactName ? ' · ' + contactName : ''}${subject ? ' — ' + subject : ''}`;
  const safeBody = String(body || '').trim();
  const params = new URLSearchParams({
    view: 'cm',
    fs: '1',
    to,
    su: safeSubject,
    body: safeBody,
  });
  return {
    to,
    role: safeRole,
    contactName: contactName || '',
    subject: safeSubject,
    body: safeBody,
    gmailUrl: `https://mail.google.com/mail/?view=cm&${params.toString()}`,
    mailtoUrl: `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(safeSubject)}&body=${encodeURIComponent(safeBody)}`,
    preparedOnly: true,
  };
}

export function draftStatusText(draft) {
  return `E-mail klaargezet voor ${draft.contactName || draft.role}. Nog niet verzonden. Onderwerp: ${draft.subject}`;
}

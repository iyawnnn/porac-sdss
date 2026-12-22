import type { CitizenNotice } from './citizen-notices';

// The rejection notice is the one notice carrying staff-authored text: the
// required rejection reason (docs/security.md). It lives apart from
// citizen-notices.ts, whose builders are guarded against carrying any staff
// text (citizen-notices.spec.ts). Built and parsed here so the citizen
// report page can show the reason the citizen was already sent, read from
// their own notification, never from the audit metadata.
const REJECTED_MESSAGE_PREFIX = 'Your report was not accepted: ';

export function rejectedNotice(reason: string): CitizenNotice {
  return {
    type: 'ticket_rejected',
    title: 'Report not accepted',
    message: `${REJECTED_MESSAGE_PREFIX}${reason}`,
  };
}

// The reason back out of a rejectedNotice message. Null for any other shape,
// so the page falls back to its generic copy rather than guessing.
export function rejectionReasonFromMessage(message: string): string | null {
  if (!message.startsWith(REJECTED_MESSAGE_PREFIX)) return null;
  return message.slice(REJECTED_MESSAGE_PREFIX.length).trim() || null;
}

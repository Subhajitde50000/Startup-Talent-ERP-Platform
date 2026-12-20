/**
 * Display labels for the Step 8b/8c/8d enums.
 *
 * The API returns lower-case machine values (`requested`, `no_show`, …);
 * the UI has always shown sentence case. Keeping the mapping here means the
 * mentor pages and the shared startup mentor-app cannot drift apart, and a
 * new enum member shows up as a readable fallback rather than blank.
 */

export const MENTORSHIP_STATUS_LABEL = {
  requested: 'Requested',
  active: 'Active',
  paused: 'Paused',
  completed: 'Completed',
  declined: 'Declined',
  cancelled: 'Cancelled',
};

export const SESSION_STATUS_LABEL = {
  scheduled: 'Scheduled',
  confirmed: 'Confirmed',
  completed: 'Completed',
  cancelled: 'Cancelled',
  no_show: 'No-show',
};

export const STAGE_LABEL = {
  idea: 'Idea',
  prototype: 'Prototype',
  early_revenue: 'Early revenue',
  growth: 'Growth',
  mature: 'Mature',
};

/**
 * A UTC instant -> IST wall clock, the zone the product displays in.
 * Returns null for a missing/invalid value so callers render an honest
 * "not scheduled" instead of "Invalid Date".
 */
export function formatInstant(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return (
    d.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }) +
    ' · ' +
    d.toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: 'numeric',
      minute: '2-digit',
    })
  );
}

/** Date only, e.g. `11 Oct 2026`. */
export function formatDate(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/** `3000.00` + `INR` -> `₹3,000`. Null stays null (unknown, never ₹0). */
export function formatMoney(amount, currency = 'INR') {
  if (amount === null || amount === undefined || amount === '') return null;
  const value = Number(amount);
  if (Number.isNaN(value)) return null;
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return `${currency} ${value}`;
  }
}

/**
 * Resolve how a user joins a mentoring session.
 * @param {any} session
 * @returns {{ error: string, variant: 'warn' } | { internalPath: string } | { externalUrl: string }}
 */
export function getSessionJoinDestination(session) {
  if (!session) {
    return { error: 'Session details are unavailable.', variant: 'warn' };
  }
  if (session.status === 'completed') {
    return { error: 'Session completed. Review the summary below.', variant: 'warn' };
  }
  if (session.status !== 'confirmed') {
    return { error: 'This session must be confirmed before joining.', variant: 'warn' };
  }
  if (!session.can_join) {
    return { error: 'Join opens 10 minutes before the session.', variant: 'warn' };
  }
  if (session.meeting_url) {
    return { externalUrl: session.meeting_url };
  }
  if (session.room_name) {
    return { internalPath: `/room/${encodeURIComponent(session.room_name)}` };
  }
  return { error: 'No meeting room is available for this session.', variant: 'warn' };
}

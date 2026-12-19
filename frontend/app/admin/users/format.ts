export const NO_BILLING = 'Available with billing';

export const shortId = (id: unknown) => (id ? String(id).slice(0, 8).toUpperCase() : '—');
export const fmtCount = (n: unknown) => (typeof n === 'number' ? n.toLocaleString('en-IN') : '—');
export const fmtDateTime = (value: string | null | undefined) =>
  value
    ? new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })
    : '—';
export const fmtDate = (value: string | null | undefined) =>
  value ? new Date(value).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium' }) : '—';
export const roleLabel = (r: string) => (r === 'jobseeker' ? 'job seeker' : r);
export const label = (value: unknown) => (value ? String(value).replace(/_/g, ' ') : '—');

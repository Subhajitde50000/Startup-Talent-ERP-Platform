export const TYPE_LABEL: Record<string, string> = {
  identity: 'Identity',
  company: 'Company / Entity',
  founder: 'Founder',
  investor: 'Accredited Investor',
  kyc: 'Full KYC',
  mentor: 'Mentor Credentials',
  dpiit: 'DPIIT Recognition',
};

export const CATEGORY_LABEL: Record<string, string> = {
  startup: 'Startup',
  mentor: 'Mentor',
  investor: 'Investor',
  employer: 'Employer',
};

export const CHECK_LABEL: Record<string, string> = {
  id_document: 'Government ID Document',
  name_match: 'Name Matches the Account',
  sanctions_screen: 'Global Sanctions & AML Watchlist',
  address_proof: 'Proof of Address',
  pan_check: 'PAN Status Check',
  founder_role_proof: 'Proof of Founder Role',
  credentials_proof: 'Professional Credentials',
  professional_reference: 'Professional Reference',
  accreditation_proof: 'Accredited Investor Proof',
  source_of_funds: 'Source of Funds',
  registry_record: 'Corporate Registry Record (MCA / RoC)',
  tax_registration: 'Tax Registration (PAN / GSTIN)',
  authorised_signatory: 'Authorised Signatory',
  domain_email: 'Company Domain & Business Email',
  dpiit_certificate: 'DPIIT Recognition Certificate',
};

export const RISK_LABEL: Record<string, string> = {
  low: 'Low Risk',
  medium: 'Medium Risk',
  high: 'High Risk',
  critical: 'Critical Risk',
};

export const typeLabel = (t: string | null | undefined) =>
  (t && TYPE_LABEL[t]) || (t ? String(t).replace(/_/g, ' ') : '—');
export const checkLabel = (c: string | null | undefined) =>
  (c && CHECK_LABEL[c]) || (c ? String(c).replace(/_/g, ' ') : '—');
export const roleTypeLabel = (item: any) =>
  item?.category ? CATEGORY_LABEL[item.category] || item.category : item?.subject_kind === 'organization' ? 'Organization' : 'User';

export const caseId = (id: unknown) => (id ? `VER-${String(id).slice(0, 8).toUpperCase()}` : '—');

export const resultChip = (result: string) =>
  (({ passed: 'verified', failed: 'failed', pending: 'pending', skipped: 'unknown' }) as Record<string, string>)[result] || 'unknown';

export const statusChip = (status: string) =>
  (({ pending: 'pending', verified: 'verified', rejected: 'failed', expired: 'expired', revoked: 'blocked' }) as Record<string, string>)[status] ||
  'unknown';

export function checksSummary(item: any) {
  if (!item || !item.checks_total) return '—';
  const parts = [`${item.checks_passed}/${item.checks_total} passed`];
  if (item.checks_failed) parts.push(`${item.checks_failed} failed`);
  if (item.checks_pending) parts.push(`${item.checks_pending} open`);
  return parts.join(' • ');
}

function hoursText(ms: number) {
  const h = Math.floor(Math.abs(ms) / 3_600_000);
  const m = Math.floor((Math.abs(ms) % 3_600_000) / 60_000);
  if (h >= 48) return `${Math.floor(h / 24)}d ${h % 24}h`;
  return h ? `${h}h ${m}m` : `${m}m`;
}

export function slaText(item: any, now = Date.now()) {
  if (!item || item.status !== 'pending' || !item.sla_due_at) return { text: '—', breached: false };
  const diff = new Date(item.sla_due_at).getTime() - now;
  if (item.sla_breached || diff < 0) return { text: `Breached (overdue by ${hoursText(diff)})`, breached: true };
  return { text: `${hoursText(diff)} remaining`, breached: false };
}

export function expiresIn(value: string | null | undefined, now = Date.now()) {
  if (!value) return '—';
  const days = Math.ceil((new Date(value).getTime() - now) / 86_400_000);
  if (days <= 0) return 'Today';
  return days === 1 ? '1 day' : `${days} days`;
}

export function fmtBytes(n: unknown) {
  if (typeof n !== 'number') return null;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

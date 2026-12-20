/**
 * Labels and form helpers for content items (Step 15p): templates,
 * announcements and rubrics from /admin/content. Shared by /admin/templates*
 * and /admin/content. The old demo templates now live in the dev seed
 * (backend/scripts/seed_dev.py, seed_step15p).
 */

const CONTENT_TYPES = [
  { value: 'template', label: 'Template', prefix: 'TPL' },
  { value: 'announcement', label: 'System Announcement', prefix: 'ANN' },
  { value: 'rubric', label: 'AI Evaluation Rubric', prefix: 'RUB' },
];

export const TEMPLATE_CATEGORIES = [
  { value: 'offer_letters', label: 'Offer Letters' },
  { value: 'employment_contracts', label: 'Employment Contracts' },
  { value: 'consulting_advisory', label: 'Consulting & Advisory' },
  { value: 'internship_trainee', label: 'Internship & Trainee' },
  { value: 'confidentiality_nda', label: 'Confidentiality & NDA' },
  { value: 'contractor_freelance', label: 'Contractor & Freelance' },
];

const TEMPLATE_STATUSES = [
  { value: 'draft', label: 'Draft' },
  { value: 'under_review', label: 'Under Review' },
  { value: 'published', label: 'Published' },
  { value: 'archived', label: 'Archived' },
];

const TEMPLATE_AUDIENCES = [
  { value: 'startup', label: 'Startups' },
  { value: 'employer', label: 'Employers' },
  { value: 'investor', label: 'Investors' },
  { value: 'jobseeker', label: 'Job Seekers' },
  { value: 'mentor', label: 'Mentors' },
];

const find = (list, v) => list.find((x) => x.value === v)?.label;
export const contentTypeLabel = (t) => find(CONTENT_TYPES, t) ?? t;
export const categoryLabel = (c) => (c ? find(TEMPLATE_CATEGORIES, c) ?? c : '—');
export const contentStatusLabel = (s) => find(TEMPLATE_STATUSES, s) ?? s;
export function audiencesLabel(list) {
  if (!list?.length) return '—';
  if (list.length === TEMPLATE_AUDIENCES.length) return 'All Roles';
  return list.map((a) => find(TEMPLATE_AUDIENCES, a) ?? a).join(' & ');
}

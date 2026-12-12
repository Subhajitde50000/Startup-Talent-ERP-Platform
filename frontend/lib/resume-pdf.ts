import { jsPDF } from 'jspdf';
import type { PublicResumeRead, ResumeRead } from '@/lib/api/client';

export type PrintableResume = Pick<
  ResumeRead | PublicResumeRead,
  | 'title'
  | 'target_role'
  | 'full_name'
  | 'email'
  | 'phone'
  | 'location'
  | 'linkedin_url'
  | 'github_url'
  | 'website_url'
  | 'summary'
  | 'experiences'
  | 'education'
  | 'skills'
> & { id?: string };

export interface ResumeContactFallback {
  display_name?: string | null;
  full_name?: string | null;
  email?: string | null;
  phone?: string | null;
  location?: string | null;
  linkedin_url?: string | null;
  github_url?: string | null;
  website_url?: string | null;
  portfolio_url?: string | null;
}

function safeFileName(title?: string | null, fullName?: string | null): string {
  const base = (title || fullName || 'resume')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return `${base || 'resume'}.pdf`;
}

function formatDateRange(
  start?: string | null,
  end?: string | null,
  isCurrent?: boolean
): string {
  const s = (start || '').trim();
  const e = isCurrent ? 'Present' : (end || '').trim();
  if (s && e) return `${s} – ${e}`;
  return s || e || '';
}

function formatYearRange(
  start?: string | number | null,
  end?: string | number | null
): string {
  const s = start != null ? String(start).trim() : '';
  const e = end != null ? String(end).trim() : '';
  if (s && e) return `${s} – ${e}`;
  return s || e || '';
}

export function resolveResumeContact(
  resume: PrintableResume,
  fallback?: ResumeContactFallback
) {
  return {
    fullName: resume.full_name || fallback?.full_name || fallback?.display_name || resume.title || 'Candidate',
    email: resume.email || fallback?.email || '',
    phone: resume.phone || fallback?.phone || '',
    location: resume.location || fallback?.location || '',
    linkedin: resume.linkedin_url || fallback?.linkedin_url || '',
    github: resume.github_url || fallback?.github_url || '',
    website: resume.website_url || fallback?.website_url || fallback?.portfolio_url || '',
  };
}

export function buildResumePdfDoc(
  resume: PrintableResume,
  fallbackContact?: ResumeContactFallback
): jsPDF {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const contentWidth = pageWidth - margin * 2;
  let y = margin;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - margin) {
      doc.addPage();
      y = margin;
    }
  };

  const drawSectionHeader = (label: string) => {
    ensureSpace(32);
    y += 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(31, 61, 51);
    doc.text(label.toUpperCase(), margin, y);
    y += 4;
    doc.setDrawColor(210, 214, 220);
    doc.setLineWidth(0.75);
    doc.line(margin, y, pageWidth - margin, y);
    y += 14;
  };

  const contact = resolveResumeContact(resume, fallbackContact);

  // Header: Name & Target Role
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(17, 24, 39);
  doc.text(contact.fullName, margin, y);
  y += 18;

  if (resume.target_role) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    doc.setTextColor(75, 85, 99);
    doc.text(resume.target_role, margin, y);
    y += 15;
  }

  const contactParts = [
    contact.email,
    contact.phone,
    contact.location,
    contact.linkedin,
    contact.github,
    contact.website,
  ].filter(Boolean);

  if (contactParts.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(75, 85, 99);
    const contactLines = doc.splitTextToSize(contactParts.join('  |  '), contentWidth) as string[];
    doc.text(contactLines, margin, y);
    y += contactLines.length * 12;
  }

  y += 4;
  doc.setDrawColor(31, 61, 51);
  doc.setLineWidth(1);
  doc.line(margin, y, pageWidth - margin, y);
  y += 12;

  // Professional Summary
  if (resume.summary && resume.summary.trim()) {
    drawSectionHeader('Professional Summary');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(31, 41, 55);
    const lines = doc.splitTextToSize(resume.summary.trim(), contentWidth) as string[];
    for (const line of lines) {
      ensureSpace(14);
      doc.text(line, margin, y);
      y += 14;
    }
    y += 4;
  }

  // Work Experience
  const experiences = Array.isArray(resume.experiences) ? resume.experiences : [];
  if (experiences.length > 0) {
    drawSectionHeader('Work Experience');
    for (const exp of experiences) {
      ensureSpace(36);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(17, 24, 39);
      const titleLine = [exp.job_title, exp.company].filter(Boolean).join(' — ');
      doc.text(titleLine || 'Role', margin, y);

      const dateRange = formatDateRange(exp.start_date, exp.end_date, exp.is_current);
      const rightMeta = [dateRange, exp.location].filter(Boolean).join(' · ');
      if (rightMeta) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(107, 114, 128);
        doc.text(rightMeta, pageWidth - margin, y, { align: 'right' });
      }
      y += 14;

      const bullets = Array.isArray(exp.bullets) ? exp.bullets.filter((b) => b && b.trim()) : [];
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(31, 41, 55);
      for (const bullet of bullets) {
        const wrapped = doc.splitTextToSize(bullet.trim(), contentWidth - 14) as string[];
        wrapped.forEach((line, idx) => {
          ensureSpace(14);
          if (idx === 0) {
            doc.text('•', margin + 2, y);
          }
          doc.text(line, margin + 14, y);
          y += 13.5;
        });
      }
      y += 6;
    }
  }

  // Education
  const education = Array.isArray(resume.education) ? resume.education : [];
  if (education.length > 0) {
    drawSectionHeader('Education');
    for (const edu of education) {
      ensureSpace(28);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(17, 24, 39);
      const degreeParts = [edu.degree, edu.field_of_study].filter(Boolean).join(', ');
      doc.text(degreeParts || 'Degree', margin, y);

      const yearRange = formatYearRange(edu.start_year, edu.end_year);
      if (yearRange) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(107, 114, 128);
        doc.text(yearRange, pageWidth - margin, y, { align: 'right' });
      }
      y += 13;

      const instParts = [edu.institution, edu.grade ? `Grade: ${edu.grade}` : ''].filter(Boolean);
      if (instParts.length > 0) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(75, 85, 99);
        doc.text(instParts.join(' · '), margin, y);
        y += 14;
      }
      y += 4;
    }
  }

  // Skills
  const skills = Array.isArray(resume.skills)
    ? resume.skills.map((s) => (typeof s === 'string' ? s : s.name)).filter(Boolean)
    : [];
  if (skills.length > 0) {
    drawSectionHeader('Skills');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(31, 41, 55);
    const lines = doc.splitTextToSize(skills.join(' · '), contentWidth) as string[];
    for (const line of lines) {
      ensureSpace(14);
      doc.text(line, margin, y);
      y += 14;
    }
  }

  return doc;
}

export function buildResumePdfFile(
  resume: PrintableResume,
  fallbackContact?: ResumeContactFallback
): File {
  const doc = buildResumePdfDoc(resume, fallbackContact);
  const blob = doc.output('blob');
  const contact = resolveResumeContact(resume, fallbackContact);
  return new File([blob], safeFileName(resume.title, contact.fullName), {
    type: 'application/pdf',
  });
}

export function downloadResumePdf(
  resume: PrintableResume,
  fallbackContact?: ResumeContactFallback
): void {
  const doc = buildResumePdfDoc(resume, fallbackContact);
  const contact = resolveResumeContact(resume, fallbackContact);
  doc.save(safeFileName(resume.title, contact.fullName));
}

import {
  ApiError,
  apiRequest,
  getAccessToken,
  getRefreshToken,
  setTokens,
} from '@/lib/api/client';

const API_BASE =
  (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_URL) ||
  'http://127.0.0.1:8000/api/v1';

export type ResumeMode = 'candidate' | 'tailored';
export type ResumeSort =
  | 'updated_at_desc'
  | 'updated_at_asc'
  | 'created_at_desc'
  | 'title_asc';

export interface ContactInfo {
  full_name: string;
  headline?: string | null;
  email?: string | null;
  phone?: string | null;
  location?: string | null;
  website?: string | null;
  linkedin?: string | null;
  github?: string | null;
}

export interface ExperienceItem {
  company: string;
  position: string;
  start_date?: string | number | null;
  end_date?: string | number | null;
  location?: string | null;
  summary?: string | null;
  highlights: string[];
}

export interface EducationItem {
  institution: string;
  degree?: string | null;
  area?: string | null;
  start_date?: string | number | null;
  end_date?: string | number | null;
  location?: string | null;
  grade?: string | null;
  highlights: string[];
}

export interface ProjectItem {
  name: string;
  role?: string | null;
  start_date?: string | number | null;
  end_date?: string | number | null;
  url?: string | null;
  summary?: string | null;
  highlights: string[];
  tech_stack: string[];
}

export interface SkillGroup {
  category: string;
  items: string[];
}

export interface CertificationItem {
  name: string;
  issuer?: string | null;
  date?: string | number | null;
  url?: string | null;
}

export interface LanguageItem {
  name: string;
  proficiency?: string | null;
}

export interface IndiaFields {
  date_of_birth?: string | null;
  notice_period?: string | null;
  current_ctc?: string | null;
  expected_ctc?: string | null;
  declaration?: string | null;
  permanent_address?: string | null;
  include_photo?: boolean;
  photo_path?: string | null;
}

export interface EngineResumeContent {
  mode: ResumeMode;
  target_role?: string | null;
  target_company?: string | null;
  job_description?: string | null;
  contact: ContactInfo;
  summary?: string | null;
  experience: ExperienceItem[];
  education: EducationItem[];
  projects: ProjectItem[];
  skills: SkillGroup[];
  certifications: CertificationItem[];
  languages: LanguageItem[];
  india: IndiaFields;
}

export interface AtsIssue {
  code: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
  section?: string | null;
}

export interface AtsReport {
  score: number;
  issues: AtsIssue[];
  keyword_match_ratio?: number | null;
  matched_keywords: string[];
  missing_keywords: string[];
  pdf_text_extractable: boolean;
  page_count: number;
  ai_suggestions: string[];
}

export interface TemplateInfo {
  name: string;
  display_name: string;
  description: string;
  page_size: string;
  ats_safe: boolean;
  region: string;
}

export interface ResumeSummary {
  id: string;
  title: string;
  mode: ResumeMode;
  template: string;
  target_role?: string | null;
  target_company?: string | null;
  is_default: boolean;
  share_token?: string | null;
  ats_score?: number | null;
  created_at: string;
  updated_at: string;
}

export interface ResumeRead extends ResumeSummary {
  user_id: string;
  job_description?: string | null;
  content: EngineResumeContent;
  ats_report?: AtsReport | null;
}

export interface ResumePage {
  items: ResumeSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface ResumeCreateInput {
  title: string;
  mode?: ResumeMode;
  template?: string;
  target_role?: string | null;
  target_company?: string | null;
  job_description?: string | null;
  is_default?: boolean;
  content: EngineResumeContent;
}

export interface ResumeUpdateInput {
  title?: string;
  mode?: ResumeMode;
  template?: string;
  target_role?: string | null;
  target_company?: string | null;
  job_description?: string | null;
  is_default?: boolean;
  content?: EngineResumeContent;
}

export interface ProfilePrefillRead {
  content: EngineResumeContent;
  missing_fields: string[];
}

export interface PublicResumeRead {
  id: string;
  title: string;
  mode: ResumeMode;
  template: string;
  target_role?: string | null;
  target_company?: string | null;
  content: EngineResumeContent;
  updated_at: string;
}

export interface ResumeShareRead {
  share_token: string;
  share_path: string;
}

async function fetchPdfWithRefresh(
  path: string,
  signal?: AbortSignal
): Promise<Blob> {
  const doFetch = async (token: string | null) => {
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    return fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers,
      signal,
    });
  };

  let res = await doFetch(getAccessToken());
  if (res.status === 401 && getRefreshToken()) {
    const refreshRes = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: getRefreshToken() }),
      signal,
    });
    if (refreshRes.ok) {
      const tokens = (await refreshRes.json()) as {
        access_token: string;
        refresh_token: string;
      };
      setTokens(tokens);
      res = await doFetch(tokens.access_token);
    }
  }

  if (!res.ok) {
    let message = `PDF render failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.error?.message) message = body.error.message;
    } catch {
      // ignore non-JSON error body
    }
    throw new ApiError(res.status, { code: 'PDF_RENDER_ERROR', message });
  }
  return res.blob();
}

export const resumesApi = {
  templates: (signal?: AbortSignal) =>
    apiRequest<{ items: TemplateInfo[] }>('/resumes/templates', {
      method: 'GET',
      signal,
    }),

  profilePrefill: (signal?: AbortSignal) =>
    apiRequest<ProfilePrefillRead>('/resumes/profile-prefill', {
      method: 'GET',
      signal,
    }),

  list: (
    query: {
      search?: string;
      mode?: ResumeMode;
      template?: string;
      sort?: ResumeSort;
      limit?: number;
      offset?: number;
    } = {},
    signal?: AbortSignal
  ) =>
    apiRequest<ResumePage>('/resumes', {
      method: 'GET',
      query,
      signal,
    }),

  get: (resumeId: string, signal?: AbortSignal) =>
    apiRequest<ResumeRead>(`/resumes/${resumeId}`, {
      method: 'GET',
      signal,
    }),

  create: (body: ResumeCreateInput) =>
    apiRequest<ResumeRead>('/resumes', {
      method: 'POST',
      body,
    }),

  update: (resumeId: string, body: ResumeUpdateInput) =>
    apiRequest<ResumeRead>(`/resumes/${resumeId}`, {
      method: 'PATCH',
      body,
    }),

  remove: (resumeId: string) =>
    apiRequest<void>(`/resumes/${resumeId}`, {
      method: 'DELETE',
    }),

  setDefault: (resumeId: string) =>
    apiRequest<ResumeRead>(`/resumes/${resumeId}/default`, {
      method: 'POST',
      body: {},
    }),

  share: (resumeId: string) =>
    apiRequest<ResumeShareRead>(`/resumes/${resumeId}/share`, {
      method: 'POST',
      body: {},
    }),

  revokeShare: (resumeId: string) =>
    apiRequest<void>(`/resumes/${resumeId}/share`, {
      method: 'DELETE',
    }),

  missingFields: (resumeId: string, signal?: AbortSignal) =>
    apiRequest<{ missing_fields: string[] }>(`/resumes/${resumeId}/missing-fields`, {
      method: 'GET',
      signal,
    }),

  renderPdf: (resumeId: string, template?: string, signal?: AbortSignal) => {
    const qs = template ? `?template=${encodeURIComponent(template)}` : '';
    return fetchPdfWithRefresh(`/resumes/${resumeId}/render-pdf${qs}`, signal);
  },

  getPublic: (shareToken: string, signal?: AbortSignal) =>
    apiRequest<PublicResumeRead>(`/public/resumes/${encodeURIComponent(shareToken)}`, {
      method: 'GET',
      auth: false,
      signal,
    }),
};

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

export type ResumeDocumentSection =
  | 'experience'
  | 'education'
  | 'projects'
  | 'skills'
  | 'certifications';

export interface ResumeDocumentItem {
  id: string;
  resume_id: string;
  section: ResumeDocumentSection;
  entry_id?: string | null;
  file_id: string;
  label?: string | null;
  sort_order: number;
  file_name: string;
  mime_type: string;
  byte_size: number;
  created_at: string;
  updated_at: string;
}

export interface ResumeDocumentListRead {
  items: ResumeDocumentItem[];
  total: number;
}

async function refreshAccessTokenIfNeeded(): Promise<string | null> {
  const refresh = getRefreshToken();
  if (!refresh) return null;
  const res = await fetch(`${API_BASE}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: refresh }),
  });
  if (!res.ok) return null;
  const tokens = (await res.json()) as {
    access_token: string;
    refresh_token: string;
  };
  setTokens(tokens);
  return tokens.access_token;
}

function sendDocumentMultipart(
  method: 'POST' | 'PUT',
  url: string,
  form: FormData,
  onProgress?: (percent: number) => void
): Promise<ResumeDocumentItem> {
  const runAttempt = (token: string | null, canRetry: boolean): Promise<ResumeDocumentItem> =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(method, url);
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && onProgress) {
          onProgress(Math.round((ev.loaded / ev.total) * 100));
        }
      };

      xhr.onload = async () => {
        if (xhr.status === 401 && canRetry) {
          const next = await refreshAccessTokenIfNeeded();
          if (next) {
            runAttempt(next, false).then(resolve, reject);
            return;
          }
        }
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText) as ResumeDocumentItem);
          } catch {
            reject(new Error('Invalid upload response.'));
          }
          return;
        }
        let message = `Upload failed (${xhr.status})`;
        let code = 'UPLOAD_ERROR';
        try {
          const parsed = JSON.parse(xhr.responseText);
          if (parsed?.error?.message) message = parsed.error.message;
          if (parsed?.error?.code) code = parsed.error.code;
        } catch {
          // ignore non-JSON error
        }
        reject(new ApiError(xhr.status, { code, message }));
      };

      xhr.onerror = () => reject(new Error('Network error while uploading document.'));
      xhr.send(form);
    });

  return runAttempt(getAccessToken(), true);
}

export const resumeDocumentsApi = {
  list: (resumeId: string, signal?: AbortSignal) =>
    apiRequest<ResumeDocumentListRead>(`/resumes/${resumeId}/documents`, {
      method: 'GET',
      signal,
    }),

  upload: (
    resumeId: string,
    params: {
      section: ResumeDocumentSection;
      entryId?: string | null;
      label?: string | null;
      file: File;
      onProgress?: (percent: number) => void;
    }
  ): Promise<ResumeDocumentItem> => {
    const form = new FormData();
    form.append('section', params.section);
    if (params.entryId) form.append('entry_id', params.entryId);
    if (params.label?.trim()) form.append('label', params.label.trim());
    form.append('file', params.file);
    return sendDocumentMultipart(
      'POST',
      `${API_BASE}/resumes/${resumeId}/documents`,
      form,
      params.onProgress
    );
  },

  replace: (
    resumeId: string,
    documentId: string,
    params: {
      file: File;
      label?: string | null;
      onProgress?: (percent: number) => void;
    }
  ): Promise<ResumeDocumentItem> => {
    const form = new FormData();
    if (params.label !== undefined && params.label !== null) {
      form.append('label', params.label.trim());
    }
    form.append('file', params.file);
    return sendDocumentMultipart(
      'PUT',
      `${API_BASE}/resumes/${resumeId}/documents/${documentId}`,
      form,
      params.onProgress
    );
  },

  remove: (resumeId: string, documentId: string) =>
    apiRequest<void>(`/resumes/${resumeId}/documents/${documentId}`, {
      method: 'DELETE',
    }),

  reorder: (
    resumeId: string,
    body: {
      section: ResumeDocumentSection;
      entry_id?: string | null;
      document_ids: string[];
    }
  ) =>
    apiRequest<ResumeDocumentListRead>(`/resumes/${resumeId}/documents/reorder`, {
      method: 'PATCH',
      body,
    }),

  downloadCombinedPdf: async (resumeId: string, signal?: AbortSignal): Promise<Blob> => {
    const doFetch = (token: string | null) =>
      fetch(`${API_BASE}/resumes/${resumeId}/documents/combined-pdf`, {
        method: 'GET',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal,
      });

    let res = await doFetch(getAccessToken());
    if (res.status === 401 && getRefreshToken()) {
      const next = await refreshAccessTokenIfNeeded();
      if (next) res = await doFetch(next);
    }
    if (!res.ok) {
      let message = `Could not build combined PDF (${res.status})`;
      let code = 'COMBINED_PDF_ERROR';
      try {
        const parsed = await res.json();
        if (parsed?.error?.message) message = parsed.error.message;
        if (parsed?.error?.code) code = parsed.error.code;
      } catch {
        // ignore non-JSON error
      }
      throw new ApiError(res.status, { code, message });
    }
    return res.blob();
  },
};

'use client';

import { ReactNode, useCallback, useEffect, useState } from 'react';
import { FileText } from 'lucide-react';
import { api, ApiError, OrganizationRead, PublicDocumentRead, RoomPage, FolderRead } from '@/lib/api/client';
import { useAuth } from '@/lib/auth-context';
import { LoadingBlock, ErrorBlock as LegacyError, EmptyBlock as LegacyEmpty, fieldErrorsFrom as legacyFieldErrors } from '@/components/async-state';
import { AppShell } from '@/components/ui/index';

function EmptyBlock({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) { return <LegacyEmpty title={title} hint={hint}>{children}</LegacyEmpty>; }
function ErrorBlock({ message, onRetry }: { message: string; onRetry?: () => void }) { return <LegacyError message={message} onRetry={onRetry} />; }
export function fieldErrorsFrom(error: unknown): Record<string, string> { return legacyFieldErrors(error) as Record<string, string>; }

const buttonClass = 'inline-flex min-h-9 items-center justify-center rounded-lg border border-[#E5E1D8] bg-white px-3 py-2 text-xs font-semibold hover:bg-[#FAF8F4] disabled:cursor-not-allowed disabled:opacity-50';
export function date(value?: string | null) { return value ? new Date(value).toLocaleString() : '—'; }
export function message(error: unknown) { return error instanceof Error ? error.message : 'Could not complete this action.'; }
export function useResource<T>(loader: (signal: AbortSignal) => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [key, setKey] = useState(0);
  const reload = useCallback(() => setKey(k => k + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(''); setData(null);
    loader(controller.signal).then(value => {
      if (!controller.signal.aborted) setData(value);
    }).catch(error => {
      if (!controller.signal.aborted) setError(message(error));
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [loader, key]);
  return { data, error, loading, reload };
}
export function useRoomOrganization(type: 'startup' | 'investor_firm') {
  const { user } = useAuth();
  return useResource(useCallback(async (signal: AbortSignal) => {
    if (!user) return null;
    const orgs = await api.organizations.mine(signal);
    return orgs.find((org: OrganizationRead) => org.type === type && org.status === 'active') ?? null;
  }, [type, user]));
}
function ResourceState({ resource, children }: { resource: { loading: boolean; error: string; reload: () => void }; children: ReactNode }) {
  if (resource.loading) return <LoadingBlock label="Loading data room…" />;
  if (resource.error) return <ErrorBlock message={resource.error} onRetry={resource.reload} />;
  return <>{children}</>;
}
export function Pager({ page, offset, onChange }: { page: { total: number; limit: number }; offset: number; onChange: (offset: number) => void }) {
  return <nav aria-label="Pagination" className="mt-4 flex items-center justify-between gap-2 text-xs">
    <span>{page.total ? `${offset + 1}–${Math.min(offset + page.limit, page.total)} of ${page.total}` : '0 records'}</span>
    <div className="flex gap-2"><button className={buttonClass} disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - page.limit))}>Previous</button><button className={buttonClass} disabled={offset + page.limit >= page.total} onClick={() => onChange(offset + page.limit)}>Next</button></div>
  </nav>;
}
export async function allFolders(orgId: string, signal?: AbortSignal): Promise<FolderRead[]> {
  const first = await api.dataRooms.folders(orgId, { limit: 100 }, signal);
  const rest = await Promise.all(Array.from({ length: Math.ceil(first.total / 100) - 1 }, (_, index) => api.dataRooms.folders(orgId, { limit: 100, offset: (index + 1) * 100 }, signal)));
  return [...first.items, ...rest.flatMap(p => p.items)];
}
export function usePrivatePreview(load: ((signal: AbortSignal) => Promise<Blob>) | null) {
  const [url, setUrl] = useState(''), [mime, setMime] = useState(''), [error, setError] = useState(''), [loading, setLoading] = useState(false);
  useEffect(() => {
    const controller = new AbortController(); let objectUrl = '';
    setUrl(''); setMime(''); setError(''); setLoading(!!load);
    if (load) load(controller.signal).then(blob => {
      if (!controller.signal.aborted) {
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
        setMime((blob.type || '').split(';')[0].trim().toLowerCase());
      }
    }).catch(error => { if (!controller.signal.aborted) setError(message(error)); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [load]);
  return { url, mime, error, loading };
}
export function Preview({ preview, title }: { preview: ReturnType<typeof usePrivatePreview>; title: string }) {
  if (preview.loading) return <LoadingBlock label="Retrieving protected content…" rows={1} />;
  if (preview.error) return <ErrorBlock message={preview.error} />;
  if (!preview.url) return <EmptyBlock title="Select a document to preview" />;
  const isPdf = preview.mime === 'application/pdf';
  const isImage = preview.mime.startsWith('image/');
  const isText = preview.mime.startsWith('text/');
  return <div className="space-y-3"><p className="text-xs text-[#4A5568]">Confidential. This retrieval is audited. Authorized recipients can save or capture content; this is not DRM.</p>
    {isPdf ? (
      <object data={preview.url} type="application/pdf" aria-label={title} className="h-[520px] w-full rounded-xl border bg-[#F4F1EA]">
        <iframe title={title} src={preview.url} className="h-[520px] w-full rounded-xl border bg-[#F4F1EA]" />
      </object>
    ) : isImage ? (
      <img src={preview.url} alt={title} className="max-h-[520px] w-full rounded-xl border bg-[#F4F1EA] object-contain" />
    ) : isText ? (
      <iframe title={title} src={preview.url} sandbox="allow-same-origin" referrerPolicy="no-referrer" className="h-[480px] w-full rounded-xl border bg-[#F4F1EA]" />
    ) : (
      <EmptyBlock title="Inline preview is unavailable for this file type" hint="Use the authorized file link to open it in a compatible application." />
    )}
    <a href={preview.url} download={title} className={buttonClass}>Open / save authorized file</a>
  </div>;
}
export function isNotFound(error: unknown) { return error instanceof ApiError && error.status === 404; }

export function PublicDocumentsPanel({
  loadList,
  loadContent,
  emptyHint = 'No public documents shared yet.',
}: {
  loadList: (signal: AbortSignal) => Promise<RoomPage<PublicDocumentRead>>;
  loadContent: (docId: string, signal: AbortSignal) => Promise<Blob>;
  emptyHint?: string;
}) {
  const resource = useResource(loadList);
  const [selected, setSelected] = useState<PublicDocumentRead | null>(null);
  const loader = useCallback(
    (signal: AbortSignal) => loadContent(selected!.id, signal),
    [loadContent, selected]
  );
  const preview = usePrivatePreview(selected ? loader : null);
  const docs = resource.data?.items ?? [];

  return (
    <ResourceState resource={resource}>
      {resource.data && (
        docs.length === 0 ? (
          <p className="text-sm text-[#4A5568]">{emptyHint}</p>
        ) : (
          <div className="space-y-3">
            {docs.map((doc) => (
              <div
                key={doc.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E1D8] p-3 text-xs"
              >
                <div>
                  <p className="flex items-center gap-1.5 font-semibold text-[#0F1B2D]">
                    <FileText size={14} className="text-[#806236]" />
                    {doc.name}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#4A5568]">
                    {doc.version} · Updated {date(doc.updated_at)}
                  </p>
                </div>
                <button type="button" className={buttonClass} onClick={() => setSelected(doc)}>
                  Preview
                </button>
              </div>
            ))}
            {selected && (
              <div className="mt-4 border-t border-[#E5E1D8] pt-4">
                <div className="mb-2 flex items-center justify-between">
                  <b className="text-xs text-[#0F1B2D]">{selected.name}</b>
                  <button type="button" className={buttonClass} onClick={() => setSelected(null)}>
                    Close preview
                  </button>
                </div>
                <Preview preview={preview} title={selected.name} />
              </div>
            )}
          </div>
        )
      )}
    </ResourceState>
  );
}

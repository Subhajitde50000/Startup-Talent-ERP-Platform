'use client';

import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api/client';
import { ReportIssueModal } from '@/components/report-issue-modal';

export default function PublicMentorReviews({ handle }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);
  const [reportReviewId, setReportReviewId] = useState(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let live = true; setData(null); setError('');
    api.reviews.public(handle, { limit: 10, offset }).then((r) => { if (live) setData(r); }).catch((e) => { if (live) setError(e instanceof ApiError ? e.message : 'Could not load reviews.'); });
    return () => { live = false; };
  }, [handle, offset, retry]);

  if (error) return <p role="alert" className="mt-3 text-xs text-[#B42318]">{error} <button onClick={() => setRetry((n) => n + 1)}>Retry</button></p>;
  if (!data) return <p role="status" className="mt-3 text-xs">Loading reviews…</p>;
  if (!data.total) return <p className="mt-3 text-xs text-[#4A5568]">No publicly shared reviews yet.</p>;

  return (
    <div className="mt-3 space-y-3">
      {notice && (
        <p role="status" className="text-xs font-medium text-[#166534]">
          {notice}
        </p>
      )}
      {data.items.map((r, index) => (
        <article className="border-t border-[#E5E1D8] pt-3 text-sm" key={r.id || `${offset}-${index}`}>
          <div className="flex items-center justify-between gap-2">
            <p>{r.rating} / 5 · {r.reviewer_name || 'Anonymous'} · {new Date(r.created_at).toLocaleDateString()}</p>
            {r.id && (
              <button
                type="button"
                onClick={() => {
                  setNotice('');
                  setReportReviewId(r.id);
                }}
                className="text-xs text-[#7B8CA3] hover:text-[#B42318]"
              >
                Report
              </button>
            )}
          </div>
          {r.public_text && <p className="mt-1 whitespace-pre-wrap">{r.public_text}</p>}
        </article>
      ))}
      <div className="flex gap-3 text-xs">
        <button disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 10))}>Previous</button>
        <span>{offset + 1}–{offset + data.items.length} of {data.total}</span>
        <button disabled={offset + data.items.length >= data.total} onClick={() => setOffset(offset + 10)}>Next</button>
      </div>
      {reportReviewId && (
        <ReportIssueModal
          open={Boolean(reportReviewId)}
          onOpenChange={(open) => { if (!open) setReportReviewId(null); }}
          title="Report review"
          description="Submit this review to Trust & Safety for moderation review."
          detailsPlaceholder="Describe why this review violates guidelines…"
          target={{
            mode: 'user_report',
            targetType: 'review',
            targetId: reportReviewId,
          }}
          onSubmitted={() => {
            setReportReviewId(null);
            setNotice('Report submitted for Trust & Safety review.');
          }}
        />
      )}
    </div>
  );
}

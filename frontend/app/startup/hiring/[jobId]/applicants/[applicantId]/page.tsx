import { Suspense } from 'react';
import StartupApplicantDetailPage from './applicant-detail-page';
import Loading from './loading';

export default async function Page({ params }: { params: Promise<{ jobId: string; applicantId: string }> }) {
  const p = await params;
  return (
    <Suspense fallback={<Loading />}>
      <StartupApplicantDetailPage jobId={p.jobId} applicantId={p.applicantId} />
    </Suspense>
  );
}

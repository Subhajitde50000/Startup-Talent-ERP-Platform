import { Suspense } from 'react';
import StartupJobDetailPage from './job-detail-page';
import Loading from './loading';

export default async function Page({ params }: { params: Promise<{ jobId: string }> }) {
  const p = await params;
  return (
    <Suspense fallback={<Loading />}>
      <StartupJobDetailPage jobId={p.jobId} />
    </Suspense>
  );
}

import { Suspense } from 'react';
import MentorDetailPage from './mentor-detail-page';
import Loading from './loading';

export default async function Page({ params }: { params: Promise<{ mentorId: string }> }) {
  const p = await params;
  return (
    <Suspense fallback={<Loading />}>
      <MentorDetailPage mentorId={p.mentorId} />
    </Suspense>
  );
}

import { Suspense } from 'react';
import MentorshipWorkspacePage from './workspace-page';
import Loading from './loading';

export default async function Page({ params }: { params: Promise<{ mentorshipId: string }> }) {
  const p = await params;
  return (
    <Suspense fallback={<Loading />}>
      <MentorshipWorkspacePage mentorshipId={p.mentorshipId} />
    </Suspense>
  );
}

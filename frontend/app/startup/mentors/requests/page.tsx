import { Suspense } from 'react';
import MentorshipRequestsPage from './requests-page';
import Loading from './loading';

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <MentorshipRequestsPage />
    </Suspense>
  );
}

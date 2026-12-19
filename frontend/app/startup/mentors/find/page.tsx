import { Suspense } from 'react';
import FindMentorsPage from './find-mentors-page';
import Loading from './loading';

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <FindMentorsPage />
    </Suspense>
  );
}

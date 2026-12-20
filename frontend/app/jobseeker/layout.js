'use client';

import { usePathname } from 'next/navigation';
import RoleGuard from '@/components/role-guard';
import { isPublicCareerRoute } from '@/lib/career-routes';

/**
 * Auth guard for /jobseeker/*. Public discovery routes stay browsable while
 * signed out; apply and all other workspace routes require the jobseeker role.
 */
export default function JobseekerLayout({ children }) {
  const pathname = usePathname();
  if (isPublicCareerRoute(pathname)) return children;
  return <RoleGuard role="jobseeker">{children}</RoleGuard>;
}

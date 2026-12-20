import RoleGuard from '@/components/role-guard';

// Auth guard: every route under /employer/ requires the "employer" or
// "startup" role (startups share the hiring workspace).
export default function EmployerLayout({ children }) {
  return <RoleGuard roles={['employer', 'startup']}>{children}</RoleGuard>;
}

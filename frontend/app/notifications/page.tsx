'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type { IconName } from '@/lib/icons';
import {
  api,
  ApiError,
  type NotificationRead,
  type UnreadCountRead,
} from '@/lib/api/client';
import { useAuth } from '@/lib/auth-context';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FilterChips,
  Icon,
  Modal,
  PageHeader,
  Skeleton,
  SkeletonRow,
  StatCard,
  Switch,
  ToastProvider,
  useToast,
} from '@/components/ui/index';
import { NotificationsSkeletonContent } from './loading';

const NOTIFICATIONS_UPDATED_EVENT = 'forma_notifications_updated';

interface NotificationRoleMeta {
  id: string;
  label: string;
}

const NOTIFICATION_ROLES: NotificationRoleMeta[] = [
  { id: 'all', label: 'All Notifications' },
  { id: 'startup', label: 'Startup Founder' },
  { id: 'mentor', label: 'Mentor' },
  { id: 'investor', label: 'Investor' },
  { id: 'employer', label: 'Employer' },
  { id: 'jobseeker', label: 'Job Seeker' },
  { id: 'admin', label: 'Admin & Trust' },
];

const ITEM_ICON_MAP: Record<string, IconName> = {
  DollarSign: 'commitments',
  Calendar: 'calendar',
  MessageSquare: 'message',
  ShieldAlert: 'moderation',
  AlertTriangle: 'warning',
  Briefcase: 'hiring',
  UserCheck: 'candidates',
  Award: 'hires',
  Sparkles: 'readiness',
  TrendingUp: 'revenue',
  Users: 'team',
  FileText: 'documents',
  CheckCircle2: 'done',
};

const CATEGORY_OPTIONS = [
  { value: 'all', label: 'All Updates' },
  { value: 'actions', label: 'Action Required' },
  { value: 'account_security', label: 'Account & Security' },
  { value: 'verification_compliance', label: 'Verification & Compliance' },
  { value: 'billing_legal', label: 'Billing & Legal' },
  { value: 'tasks_workspace', label: 'Tasks & Workspace' },
  { value: 'mentorship', label: 'Mentorship' },
  { value: 'hiring_applications', label: 'Hiring & Applications' },
  { value: 'investor_pipeline', label: 'Investor Pipeline' },
  { value: 'community', label: 'Community' },
  { value: 'messaging', label: 'Messaging' },
  { value: 'events_amas', label: 'Events & AMAs' },
  { value: 'platform_updates', label: 'Platform Updates' },
];

const CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  CATEGORY_OPTIONS.map((c) => [c.value, c.label]),
);

const ROLE_DASHBOARD_MAP: Record<string, string> = {
  startup: '/startup/dashboard',
  mentor: '/mentor/dashboard',
  investor: '/investor/dashboard',
  employer: '/employer/dashboard',
  jobseeker: '/jobseeker/dashboard',
  admin: '/admin/dashboard',
};

function agoText(value?: string | null): string {
  if (!value) return '';
  const ms = Math.max(0, Date.now() - new Date(value).getTime());
  if (Number.isNaN(ms)) return '';
  if (ms < 60_000) return 'just now';
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m ago`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h ago`;
  return `${Math.floor(ms / 86_400_000)}d ago`;
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.message || fallback;
  if (err instanceof Error) return err.message || fallback;
  return fallback;
}

function NotificationsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialRoleParam = searchParams.get('role') || 'all';
  const { toast } = useToast();
  const { user, isAuthenticated, loading: authLoading } = useAuth();

  const userRoles = useMemo(
    () => (Array.isArray(user?.roles) ? user.roles : []),
    [user],
  );
  const ownedRoles = useMemo(
    () => NOTIFICATION_ROLES.filter((r) => r.id !== 'all' && userRoles.includes(r.id)),
    [userRoles],
  );
  const roles = useMemo(
    () => (ownedRoles.length > 1 ? [NOTIFICATION_ROLES[0], ...ownedRoles] : ownedRoles),
    [ownedRoles],
  );
  const showRoleTabs = ownedRoles.length > 1;
  const defaultRole = ownedRoles.length === 1 ? ownedRoles[0].id : 'all';

  const [activeRole, setActiveRole] = useState(
    NOTIFICATION_ROLES.some((r) => r.id === initialRoleParam) ? initialRoleParam : 'all',
  );
  const [activeCategory, setActiveCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);

  const [items, setItems] = useState<NotificationRead[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [counts, setCounts] = useState<UnreadCountRead | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [mutating, setMutating] = useState(false);
  const [clearModalOpen, setClearModalOpen] = useState(false);

  // Redirect unauthenticated users to /login once auth state resolves
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.replace('/login');
    }
  }, [authLoading, isAuthenticated, router]);

  // Keep activeRole scoped to roles the logged-in user actually holds
  useEffect(() => {
    if (authLoading || !isAuthenticated) return;
    const roleParam = searchParams.get('role');
    if (ownedRoles.length === 1) {
      setActiveRole(ownedRoles[0].id);
    } else if (roleParam && roles.some((r) => r.id === roleParam)) {
      setActiveRole(roleParam);
    } else if (!roles.some((r) => r.id === activeRole)) {
      setActiveRole('all');
    }
  }, [authLoading, isAuthenticated, searchParams, ownedRoles, roles, activeRole]);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const buildListParams = useCallback(
    (cursor?: string) => ({
      role: activeRole === 'all' ? undefined : activeRole,
      category:
        activeCategory !== 'all' && activeCategory !== 'actions'
          ? activeCategory
          : undefined,
      urgent_only: activeCategory === 'actions' ? true : undefined,
      unread_only: unreadOnly || undefined,
      q: debouncedSearch || undefined,
      cursor,
      limit: 20,
    }),
    [activeRole, activeCategory, unreadOnly, debouncedSearch],
  );

  const fetchCounts = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await api.notifications.unreadCount(signal);
      setCounts(res);
    } catch {
      // Non-fatal: list error banner handles primary feedback
    }
  }, []);

  const fetchNotifications = useCallback(
    async (signal?: AbortSignal) => {
      if (!isAuthenticated) return;
      setLoading(true);
      setError('');
      try {
        const [page, unreadRes] = await Promise.all([
          api.notifications.list(buildListParams(), signal),
          api.notifications.unreadCount(signal),
        ]);
        setItems(page.items ?? []);
        setNextCursor(page.next_cursor ?? null);
        setHasMore(Boolean(page.has_more));
        setCounts(unreadRes);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setError(getErrorMessage(err, 'Failed to load notifications.'));
      } finally {
        setLoading(false);
      }
    },
    [isAuthenticated, buildListParams],
  );

  useEffect(() => {
    if (authLoading || !isAuthenticated) return undefined;
    const controller = new AbortController();
    fetchNotifications(controller.signal);
    return () => controller.abort();
  }, [authLoading, isAuthenticated, fetchNotifications]);

  // Listen for cross-component updates (e.g. header bell dropdown)
  useEffect(() => {
    if (!isAuthenticated) return undefined;
    const handleUpdate = () => {
      fetchNotifications();
    };
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, handleUpdate);
    return () => window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, handleUpdate);
  }, [isAuthenticated, fetchNotifications]);

  const handleLoadMore = async () => {
    if (!hasMore || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    setError('');
    try {
      const page = await api.notifications.list(buildListParams(nextCursor));
      setItems((prev) => [...prev, ...(page.items ?? [])]);
      setNextCursor(page.next_cursor ?? null);
      setHasMore(Boolean(page.has_more));
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load more notifications.'));
    } finally {
      setLoadingMore(false);
    }
  };

  const roleCounts = useMemo(() => {
    const map: Record<string, number> = {};
    roles.forEach((r) => {
      if (r.id === 'all') {
        map[r.id] = counts?.total ?? 0;
      } else {
        map[r.id] = counts?.by_role?.[r.id] ?? 0;
      }
    });
    return map;
  }, [counts, roles]);

  const unreadTotal = counts?.total ?? 0;
  const urgentTotal = counts?.urgent ?? 0;

  const handleMarkItemRead = async (id: string) => {
    try {
      const updated = await api.notifications.markRead(id);
      setItems((prev) => prev.map((item) => (item.id === id ? updated : item)));
      await fetchCounts();
      window.dispatchEvent(new Event(NOTIFICATIONS_UPDATED_EVENT));
      toast({ title: 'Marked as read' });
    } catch (err) {
      toast({ title: getErrorMessage(err, 'Could not mark notification as read') });
    }
  };

  const handleLinkClick = (item: NotificationRead) => {
    if (!item.is_read) {
      api.notifications
        .markRead(item.id)
        .then(() => {
          window.dispatchEvent(new Event(NOTIFICATIONS_UPDATED_EVENT));
        })
        .catch(() => {
          // Ignore error during navigation
        });
    }
  };

  const handleDeleteItem = async (id: string) => {
    try {
      await api.notifications.delete(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
      await fetchCounts();
      window.dispatchEvent(new Event(NOTIFICATIONS_UPDATED_EVENT));
      toast({ title: 'Notification dismissed' });
    } catch (err) {
      toast({ title: getErrorMessage(err, 'Could not dismiss notification') });
    }
  };

  const handleMarkAllRead = async () => {
    if (mutating) return;
    setMutating(true);
    try {
      await api.notifications.markAllRead({
        role: activeRole === 'all' ? null : activeRole,
      });
      setItems((prev) => prev.map((item) => ({ ...item, is_read: true })));
      await fetchCounts();
      window.dispatchEvent(new Event(NOTIFICATIONS_UPDATED_EVENT));
      toast({
        title: `Marked all ${activeRole === 'all' ? '' : `${activeRole} `}notifications as read`,
      });
    } catch (err) {
      setError(getErrorMessage(err, 'Could not mark notifications as read.'));
    } finally {
      setMutating(false);
    }
  };

  const confirmClearAll = async () => {
    if (mutating) return;
    setMutating(true);
    try {
      await api.notifications.clear({
        role: activeRole === 'all' ? null : activeRole,
      });
      setClearModalOpen(false);
      setItems([]);
      setNextCursor(null);
      setHasMore(false);
      await fetchCounts();
      window.dispatchEvent(new Event(NOTIFICATIONS_UPDATED_EVENT));
      toast({ title: 'Notifications cleared' });
    } catch (err) {
      setClearModalOpen(false);
      setError(getErrorMessage(err, 'Could not clear notifications.'));
    } finally {
      setMutating(false);
    }
  };

  if (authLoading || !isAuthenticated) {
    return <NotificationsSkeletonContent />;
  }

  const backRole = activeRole !== 'all' ? activeRole : user?.primary_role || ownedRoles[0]?.id || '';
  const roleDashboardLink = ROLE_DASHBOARD_MAP[backRole] || '/';
  const activeRoleLabel =
    NOTIFICATION_ROLES.find((r) => r.id === backRole)?.label || 'Dashboard';

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--bg-canvas, #FAF8F4)',
        color: 'var(--text-primary, #0F1B2D)',
        padding: '32px 16px',
      }}
    >
      <main style={{ maxWidth: 1120, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <PageHeader
          breadcrumbs={[
            { label: 'Home', href: '/' },
            { label: 'Notifications' },
          ]}
          title="Notifications Hub"
          subtitle="Alerts, updates, and actions for your workspace."
          actions={
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {backRole && (
                <Link href={roleDashboardLink}>
                  <Button variant="ghost">Back to {activeRoleLabel}</Button>
                </Link>
              )}
              <Button variant="light" onClick={handleMarkAllRead} disabled={mutating}>
                <Icon name="done" size={14} />
                <span>Mark All as Read</span>
              </Button>
              <Button variant="light" onClick={() => setClearModalOpen(true)} disabled={mutating}>
                <Icon name="delete" size={14} />
                <span>Clear All</span>
              </Button>
            </div>
          }
        />

        {/* KPI Summary */}
        <div className="fm-row">
          <div className="fm-col-4">
            <StatCard
              label="Total Notifications"
              value={items.length}
              icon="notifications"
              hint={hasMore ? 'Showing latest loaded' : 'Across all roles'}
            />
          </div>
          <div className="fm-col-4">
            <StatCard
              label="Unread"
              value={unreadTotal}
              icon="info"
              hint="Pending review"
            />
          </div>
          <div className="fm-col-4">
            <StatCard
              label="Action Required"
              value={urgentTotal}
              icon="warning"
              hint="Urgent items"
            />
          </div>
        </div>

        {/* Search & Filters */}
        <Card>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div style={{ position: 'relative', flex: 1, minWidth: 240, maxWidth: 480 }}>
                <input
                  type="search"
                  className="fm-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search notifications by keyword, organization, or action…"
                  aria-label="Search notifications"
                  style={{ paddingLeft: 36 }}
                />
                <span
                  style={{
                    position: 'absolute',
                    left: 12,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-muted)',
                    pointerEvents: 'none',
                    display: 'inline-flex',
                  }}
                >
                  <Icon name="search" size={16} />
                </span>
              </div>

              <Switch
                checked={unreadOnly}
                onCheckedChange={setUnreadOnly}
                label="Unread Only"
              />
            </div>

            {showRoleTabs && (
              <FilterChips
                options={roles.map((r) => ({
                  value: r.id,
                  label: r.label,
                  count: roleCounts[r.id] > 0 ? roleCounts[r.id] : undefined,
                }))}
                value={activeRole}
                onChange={setActiveRole}
                ariaLabel="Filter notifications by role"
              />
            )}

            <FilterChips
              options={CATEGORY_OPTIONS}
              value={activeCategory}
              onChange={setActiveCategory}
              ariaLabel="Filter notifications by category"
            />
          </div>
        </Card>

        {/* Inline Error Banner */}
        {error && (
          <Card variant="warn">
            <div
              role="alert"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Icon name="warning" size={18} />
                <span style={{ fontSize: 13, fontWeight: 600 }}>{error}</span>
              </div>
              <Button variant="light" onClick={() => fetchNotifications()}>
                Retry
              </Button>
            </div>
          </Card>
        )}

        {/* Notifications List */}
        {loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }} aria-busy="true">
            {[1, 2, 3].map((i) => (
              <Card key={i}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <Skeleton width="55%" height={18} />
                  <SkeletonRow />
                </div>
              </Card>
            ))}
          </div>
        ) : items.length === 0 ? (
          <Card>
            <EmptyState
              icon="done"
              title="All caught up!"
              description="No notifications matching your current role, search query, or category filters."
              actionLabel={
                activeRole !== defaultRole || activeCategory !== 'all' || unreadOnly || searchQuery
                  ? 'Reset All Filters'
                  : undefined
              }
              onAction={
                activeRole !== defaultRole || activeCategory !== 'all' || unreadOnly || searchQuery
                  ? () => {
                      setActiveRole(defaultRole);
                      setActiveCategory('all');
                      setUnreadOnly(false);
                      setSearchQuery('');
                    }
                  : undefined
              }
            />
          </Card>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {items.map((item) => {
              const iconName: IconName = (item.icon && ITEM_ICON_MAP[item.icon]) || 'notifications';
              const roleMeta = roles.find((r) => r.id === item.role);
              const categoryLabel = CATEGORY_LABELS[item.category] || item.category;
              const unread = !item.is_read;

              return (
                <Card key={item.id} variant={item.is_urgent ? 'warn' : 'default'}>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between',
                      gap: 16,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14, flex: 1, minWidth: 240 }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          width: 40,
                          height: 40,
                          borderRadius: 12,
                          background: item.is_urgent ? 'rgba(184, 149, 90, 0.2)' : '#0F1B2D',
                          color: item.is_urgent ? '#8C6D37' : '#B8955A',
                          flexShrink: 0,
                        }}
                      >
                        <Icon name={iconName} size={18} />
                      </span>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                          <h2
                            style={{
                              margin: 0,
                              fontSize: 15,
                              fontWeight: unread ? 700 : 600,
                              color: 'var(--text-primary)',
                            }}
                          >
                            {item.title}
                          </h2>
                          {unread && <Badge variant="soft">Unread</Badge>}
                          {item.is_urgent && <Badge variant="warn">Action Required</Badge>}
                          {roleMeta && roleMeta.id !== 'all' && (
                            <Badge variant="neutral">{roleMeta.label}</Badge>
                          )}
                        </div>

                        {item.detail && (
                          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: 'var(--text-muted)' }}>
                            {item.detail}
                          </p>
                        )}

                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {agoText(item.created_at)}
                          {categoryLabel ? ` • ${categoryLabel}` : ''}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                      {item.action_url && (
                        <Link
                          href={item.action_url}
                          onClick={() => handleLinkClick(item)}
                        >
                          <Button variant="primary">
                            <span>{item.action_label || 'View'}</span>
                            <Icon name="next" size={14} />
                          </Button>
                        </Link>
                      )}

                      {unread && (
                        <Button
                          variant="sm"
                          onClick={() => handleMarkItemRead(item.id)}
                          aria-label={`Mark "${item.title}" as read`}
                        >
                          <Icon name="done" size={14} />
                          <span>Mark read</span>
                        </Button>
                      )}

                      <Button
                        variant="sm"
                        onClick={() => handleDeleteItem(item.id)}
                        aria-label={`Dismiss "${item.title}"`}
                      >
                        <Icon name="delete" size={14} />
                      </Button>
                    </div>
                  </div>
                </Card>
              );
            })}

            {hasMore && (
              <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 8 }}>
                <Button variant="light" onClick={handleLoadMore} disabled={loadingMore}>
                  {loadingMore ? 'Loading…' : 'Load more'}
                </Button>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Clear All Confirmation Modal */}
      <Modal
        open={clearModalOpen}
        onOpenChange={setClearModalOpen}
        title="Clear notifications?"
        footer={
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button variant="ghost" onClick={() => setClearModalOpen(false)} disabled={mutating}>
              Cancel
            </Button>
            <Button variant="primary" onClick={confirmClearAll} disabled={mutating}>
              {mutating ? 'Clearing…' : 'Clear All'}
            </Button>
          </div>
        }
      >
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.55 }}>
          Are you sure you want to clear{' '}
          {activeRole === 'all' ? 'all notifications' : `all ${activeRoleLabel} notifications`}? This
          action removes them from your current view.
        </p>
      </Modal>
    </div>
  );
}

export default function SharedNotificationsPage() {
  return (
    <ToastProvider>
      <Suspense fallback={<NotificationsSkeletonContent />}>
        <NotificationsContent />
      </Suspense>
    </ToastProvider>
  );
}

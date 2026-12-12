'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { IconName } from '@/lib/icons';
import {
  INITIAL_NOTIFICATIONS,
  NOTIFICATION_ROLES,
  NOTIFICATIONS_UPDATED_EVENT,
  clearAllNotifications,
  deleteNotification,
  loadNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from '@/lib/notifications-data';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FilterChips,
  Icon,
  Modal,
  PageHeader,
  StatCard,
  Switch,
  ToastProvider,
  useToast,
} from '@/components/ui/index';
import { NotificationsSkeletonContent } from './loading';

interface NotificationItem {
  id: string | number;
  role: string;
  category?: string;
  icon?: string;
  title: string;
  detail: string;
  time: string;
  unread?: boolean;
  urgent?: boolean;
  actionUrl?: string;
  actionLabel?: string;
}

interface NotificationRoleMeta {
  id: string;
  label: string;
}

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
  { value: 'funding', label: 'Funding & Equity' },
  { value: 'advisory', label: 'Advisory & AMAs' },
  { value: 'interviews', label: 'Interviews & Hiring' },
  { value: 'community', label: 'Community' },
  { value: 'compliance', label: 'Compliance & Legal' },
  { value: 'security', label: 'Security & Trust' },
];

const ROLE_DASHBOARD_MAP: Record<string, string> = {
  startup: '/startup/dashboard',
  mentor: '/mentor/dashboard',
  investor: '/investor/dashboard',
  employer: '/employer/dashboard',
  jobseeker: '/jobseeker/dashboard',
  admin: '/admin/dashboard',
};

function NotificationsContent() {
  const searchParams = useSearchParams();
  const initialRoleParam = searchParams.get('role') || 'all';
  const { toast } = useToast();

  const [activeRole, setActiveRole] = useState(initialRoleParam);
  const [activeCategory, setActiveCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>(
    () => INITIAL_NOTIFICATIONS as NotificationItem[]
  );
  const [clearModalOpen, setClearModalOpen] = useState(false);

  const roles = NOTIFICATION_ROLES as NotificationRoleMeta[];

  // Sync role if query param changes
  useEffect(() => {
    const roleParam = searchParams.get('role');
    if (roleParam && roles.some((r) => r.id === roleParam)) {
      setActiveRole(roleParam);
    }
  }, [searchParams, roles]);

  // Load from localStorage on mount & listen for changes
  useEffect(() => {
    setItems(loadNotifications() as NotificationItem[]);

    const handleUpdate = (e: Event) => {
      const detail = (e as CustomEvent<NotificationItem[]>)?.detail;
      if (detail) {
        setItems(detail);
      } else {
        setItems(loadNotifications() as NotificationItem[]);
      }
    };

    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, handleUpdate);
    window.addEventListener('storage', handleUpdate);

    return () => {
      window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, []);

  const filteredItems = useMemo(() => {
    return items.filter((n) => {
      if (activeRole !== 'all' && n.role !== activeRole && n.role !== 'all') {
        return false;
      }
      if (unreadOnly && !n.unread) {
        return false;
      }
      if (activeCategory !== 'all') {
        if (activeCategory === 'actions' && !n.urgent) return false;
        if (activeCategory !== 'actions' && n.category !== activeCategory) return false;
      }
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchesTitle = n.title.toLowerCase().includes(query);
        const matchesDetail = n.detail.toLowerCase().includes(query);
        const matchesCategory = n.category?.toLowerCase().includes(query);
        if (!matchesTitle && !matchesDetail && !matchesCategory) return false;
      }
      return true;
    });
  }, [items, activeRole, activeCategory, unreadOnly, searchQuery]);

  const roleCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    roles.forEach((r) => {
      if (r.id === 'all') {
        counts[r.id] = items.filter((n) => n.unread).length;
      } else {
        counts[r.id] = items.filter(
          (n) => n.unread && (n.role === r.id || n.role === 'all')
        ).length;
      }
    });
    return counts;
  }, [items, roles]);

  const unreadTotal = useMemo(() => items.filter((n) => n.unread).length, [items]);
  const urgentTotal = useMemo(() => items.filter((n) => n.urgent).length, [items]);

  const handleMarkItemRead = (id: string | number) => {
    markNotificationAsRead(id);
    toast({ title: 'Marked as read' });
  };

  const handleDeleteItem = (id: string | number) => {
    deleteNotification(id);
    toast({ title: 'Notification dismissed' });
  };

  const handleMarkAllRead = () => {
    markAllNotificationsAsRead(activeRole);
    toast({
      title: `Marked all ${activeRole === 'all' ? '' : `${activeRole} `}notifications as read`,
    });
  };

  const confirmClearAll = () => {
    clearAllNotifications(activeRole);
    setClearModalOpen(false);
    toast({ title: 'Notifications cleared' });
  };

  const roleDashboardLink = ROLE_DASHBOARD_MAP[activeRole] || '/';
  const activeRoleLabel = roles.find((r) => r.id === activeRole)?.label || 'Dashboard';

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
          subtitle="Unified alert and message center across all startup, mentor, investor, employer, and talent roles."
          actions={
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {activeRole !== 'all' && (
                <Link href={roleDashboardLink}>
                  <Button variant="ghost">Back to {activeRoleLabel}</Button>
                </Link>
              )}
              <Button variant="light" onClick={handleMarkAllRead}>
                <Icon name="done" size={14} />
                <span>Mark All as Read</span>
              </Button>
              <Button variant="light" onClick={() => setClearModalOpen(true)}>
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
              hint="Across all roles"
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

            <FilterChips
              options={CATEGORY_OPTIONS}
              value={activeCategory}
              onChange={setActiveCategory}
              ariaLabel="Filter notifications by category"
            />
          </div>
        </Card>

        {/* Notifications List */}
        {filteredItems.length === 0 ? (
          <Card>
            <EmptyState
              icon="done"
              title="All caught up!"
              description="No notifications matching your current role, search query, or category filters."
              actionLabel={
                activeRole !== 'all' || activeCategory !== 'all' || unreadOnly || searchQuery
                  ? 'Reset All Filters'
                  : undefined
              }
              onAction={
                activeRole !== 'all' || activeCategory !== 'all' || unreadOnly || searchQuery
                  ? () => {
                      setActiveRole('all');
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
            {filteredItems.map((item) => {
              const iconName: IconName = (item.icon && ITEM_ICON_MAP[item.icon]) || 'notifications';
              const roleMeta = roles.find((r) => r.id === item.role);

              return (
                <Card key={item.id} variant={item.urgent ? 'warn' : 'default'}>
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
                          background: item.urgent ? 'rgba(184, 149, 90, 0.2)' : '#0F1B2D',
                          color: item.urgent ? '#8C6D37' : '#B8955A',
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
                              fontWeight: item.unread ? 700 : 600,
                              color: 'var(--text-primary)',
                            }}
                          >
                            {item.title}
                          </h2>
                          {item.unread && <Badge variant="soft">Unread</Badge>}
                          {item.urgent && <Badge variant="warn">Action Required</Badge>}
                          {roleMeta && roleMeta.id !== 'all' && (
                            <Badge variant="neutral">{roleMeta.label}</Badge>
                          )}
                        </div>

                        <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: 'var(--text-muted)' }}>
                          {item.detail}
                        </p>

                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {item.time}
                          {item.category ? ` • ${item.category}` : ''}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                      {item.actionUrl && (
                        <Link
                          href={item.actionUrl}
                          onClick={() => markNotificationAsRead(item.id)}
                        >
                          <Button variant="primary">
                            <span>{item.actionLabel || 'View'}</span>
                            <Icon name="next" size={14} />
                          </Button>
                        </Link>
                      )}

                      {item.unread && (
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
            <Button variant="ghost" onClick={() => setClearModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={confirmClearAll}>
              Clear All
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

'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Bell,
  CheckCheck,
  Calendar,
  DollarSign,
  MessageSquare,
  ShieldAlert,
  AlertTriangle,
  Briefcase,
  UserCheck,
  Award,
  Sparkles,
  TrendingUp,
  Users,
  FileText,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import { Popover } from '@/components/ui/Popover';
import { api } from '@/lib/api/client';
import { useAdminAuth, useAuth } from '@/lib/auth-context';
import { ADMIN_NOTIFICATIONS_EVENT } from '@/lib/admin-notifications';

const NOTIFICATIONS_UPDATED_EVENT = 'forma_notifications_updated';

const ROLE_LABELS = {
  all: 'All',
  startup: 'Startup',
  mentor: 'Mentor',
  investor: 'Investor',
  employer: 'Employer',
  jobseeker: 'Job Seeker',
  admin: 'Admin',
};

const ICON_MAP = {
  DollarSign,
  Calendar,
  MessageSquare,
  ShieldAlert,
  AlertTriangle,
  Briefcase,
  UserCheck,
  Award,
  Sparkles,
  TrendingUp,
  Users,
  FileText,
  CheckCircle2,
};

const ADMIN_CATEGORY_ICON = {
  approvals: 'UserCheck',
  security: 'ShieldAlert',
  queues: 'Briefcase',
  compliance: 'FileText',
  system: 'Bell',
};

function agoText(value) {
  if (!value) return '';
  const ms = Math.max(0, Date.now() - new Date(value).getTime());
  if (ms < 60_000) return 'now';
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h`;
  return `${Math.floor(ms / 86_400_000)}d`;
}

function adminItem(n) {
  return {
    id: n.key,
    title: n.count > 1 ? `${n.title} (${n.count})` : n.title,
    detail: n.detail || '',
    time: agoText(n.occurred_at),
    unread: Boolean(n.unread),
    urgent: n.severity === 'critical',
    icon: n.severity === 'critical' ? 'AlertTriangle' : ADMIN_CATEGORY_ICON[n.category] || 'Bell',
    actionUrl: n.link || '/admin/notifications',
    actionLabel: 'Open queue',
  };
}

function userNotificationItem(n) {
  return {
    id: n.id,
    title: n.title,
    detail: n.detail || '',
    time: agoText(n.created_at),
    unread: !n.is_read,
    urgent: Boolean(n.is_urgent),
    icon: n.icon || 'Bell',
    actionUrl: n.action_url || null,
    actionLabel: n.action_label || (n.action_url ? 'View details' : null),
  };
}

function NotificationSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading notifications">
      <span className="sr-only" role="status">Loading notifications…</span>
      {[0, 1, 2].map((idx) => (
        <div key={idx} className="fm-notif-skeleton-row" aria-hidden="true">
          <div className="fm-skeleton" style={{ width: 34, height: 34, borderRadius: 10, flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 2 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
              <div className="fm-skeleton" style={{ height: 12, width: '62%' }} />
              <div className="fm-skeleton" style={{ height: 10, width: 28 }} />
            </div>
            <div className="fm-skeleton" style={{ height: 11, width: '90%' }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function NotificationDropdown({
  role = 'all',
  align = 'right',
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState(null);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState('');
  const [markingAll, setMarkingAll] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  const { isAuthenticated } = useAuth();
  const adminAuth = useAdminAuth();
  const isAdminFeed = role === 'admin' && Boolean(adminAuth?.admin);

  const [adminPage, setAdminPage] = useState(null);
  const [adminError, setAdminError] = useState('');
  const [adminReload, setAdminReload] = useState(0);

  // Admin feed: load when signed in, again on open and on update events.
  useEffect(() => {
    if (!isAdminFeed) return undefined;
    const controller = new AbortController();
    api.admin.insights
      .notifications(undefined, controller.signal)
      .then((page) => {
        setAdminPage(page);
        setAdminError('');
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          setAdminError(err?.message || 'Could not load notifications.');
        }
      });
    return () => controller.abort();
  }, [isAdminFeed, adminReload]);

  useEffect(() => {
    if (open && isAdminFeed) setAdminReload((k) => k + 1);
  }, [open, isAdminFeed]);

  useEffect(() => {
    if (!isAdminFeed) return undefined;
    const onUpdate = () => setAdminReload((k) => k + 1);
    window.addEventListener(ADMIN_NOTIFICATIONS_EVENT, onUpdate);
    return () => window.removeEventListener(ADMIN_NOTIFICATIONS_EVENT, onUpdate);
  }, [isAdminFeed]);

  // Non-admin: poll unreadCount every 60s, on focus, and on forma_notifications_updated.
  useEffect(() => {
    if (isAdminFeed || !isAuthenticated) {
      if (!isAdminFeed) setCounts(null);
      return undefined;
    }

    let cancelled = false;
    let controller = new AbortController();

    const fetchUnreadCount = () => {
      controller.abort();
      controller = new AbortController();
      api.notifications
        .unreadCount(controller.signal)
        .then((res) => {
          if (!cancelled) setCounts(res);
        })
        .catch(() => {
          // Ignore background polling errors / aborts.
        });
    };

    fetchUnreadCount();
    const intervalId = setInterval(fetchUnreadCount, 60_000);
    window.addEventListener('focus', fetchUnreadCount);
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, fetchUnreadCount);

    return () => {
      cancelled = true;
      controller.abort();
      clearInterval(intervalId);
      window.removeEventListener('focus', fetchUnreadCount);
      window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, fetchUnreadCount);
    };
  }, [isAdminFeed, isAuthenticated]);

  // Non-admin: fetch latest 10 notifications when popover opens.
  useEffect(() => {
    if (isAdminFeed || !open || !isAuthenticated) return undefined;

    let cancelled = false;
    const controller = new AbortController();
    setListLoading(true);
    setListError('');

    api.notifications
      .list(
        {
          role: role === 'all' ? undefined : role,
          limit: 10,
        },
        controller.signal,
      )
      .then((page) => {
        if (!cancelled) {
          setItems(page?.items ?? []);
          setListError('');
        }
      })
      .catch((err) => {
        if (!cancelled && err?.name !== 'AbortError') {
          setListError(err?.message || 'Could not load notifications.');
        }
      })
      .finally(() => {
        if (!cancelled) setListLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [isAdminFeed, open, isAuthenticated, role, reloadTick]);

  useEffect(() => {
    if (isAdminFeed || !open || !isAuthenticated) return undefined;
    const onUpdate = () => setReloadTick((k) => k + 1);
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, onUpdate);
    return () => window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, onUpdate);
  }, [isAdminFeed, open, isAuthenticated]);

  const roleFilteredItems = useMemo(() => {
    if (isAdminFeed) return (adminPage?.items ?? []).slice(0, 10).map(adminItem);
    return items.slice(0, 10).map(userNotificationItem);
  }, [items, isAdminFeed, adminPage]);

  const unreadCount = useMemo(() => {
    if (isAdminFeed) return adminPage?.unread ?? 0;
    if (!counts) return 0;
    return role === 'all' ? (counts.total ?? 0) : (counts.by_role?.[role] ?? 0);
  }, [counts, role, isAdminFeed, adminPage]);

  const roleLabel = ROLE_LABELS[role] || ROLE_LABELS.all;
  const viewAllHref = isAdminFeed
    ? '/admin/notifications'
    : role && role !== 'all'
    ? `/notifications?role=${encodeURIComponent(role)}`
    : '/notifications';

  const handleOpenItem = async (item) => {
    if (isAdminFeed) {
      setOpen(false);
      router.push(item.actionUrl);
      return;
    }
    if (item.unread) {
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n)));
      try {
        await api.notifications.markRead(item.id);
        window.dispatchEvent(new Event(NOTIFICATIONS_UPDATED_EVENT));
      } catch {
        // Reconciled on next open/poll.
      }
    }
    if (item.actionUrl) {
      setOpen(false);
      router.push(item.actionUrl);
    }
  };

  const handleMarkAllRead = async () => {
    if (markingAll) return;
    setMarkingAll(true);
    try {
      if (isAdminFeed) {
        setAdminPage(await api.admin.insights.markAllRead());
        setAdminError('');
        window.dispatchEvent(new Event(ADMIN_NOTIFICATIONS_EVENT));
      } else {
        await api.notifications.markAllRead({ role: role === 'all' ? null : role });
        setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
        setListError('');
        window.dispatchEvent(new Event(NOTIFICATIONS_UPDATED_EVENT));
      }
    } catch (err) {
      const msg = err?.message || 'Could not mark notifications read.';
      if (isAdminFeed) setAdminError(msg);
      else setListError(msg);
    } finally {
      setMarkingAll(false);
    }
  };

  const badgeText = unreadCount > 99 ? '99+' : String(unreadCount);
  const isLoading =
    (isAdminFeed && !adminPage && !adminError) ||
    (!isAdminFeed && listLoading && roleFilteredItems.length === 0);
  const activeError = isAdminFeed ? adminError : listError;

  const trigger = (
    <button
      type="button"
      className="fm-notif-trigger"
      aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
      title="Notifications"
    >
      <Bell size={18} strokeWidth={1.75} aria-hidden="true" />
      {unreadCount > 0 && (
        <span className="fm-notif-badge" aria-hidden="true">
          {badgeText}
        </span>
      )}
    </button>
  );

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align={align === 'left' ? 'start' : 'end'}
      sideOffset={10}
      collisionPadding={12}
      className="fm-notif-popover"
      trigger={trigger}
    >
      {/* Header */}
      <div className="fm-notif-header">
        <div className="fm-notif-header__left">
          <h2 className="fm-notif-title">Notifications</h2>
          <span
            className={`fm-notif-pill ${
              unreadCount > 0 ? 'fm-notif-pill--amber' : 'fm-notif-pill--green'
            }`}
          >
            {unreadCount > 0 ? `${unreadCount} unread` : 'Caught up'}
          </span>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            className="fm-notif-mark-all"
            onClick={handleMarkAllRead}
            disabled={markingAll}
          >
            <CheckCheck size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>{markingAll ? 'Marking…' : 'Mark all read'}</span>
          </button>
        )}
      </div>

      {/* Body */}
      <div className="fm-notif-body">
        {activeError && (
          <div role="alert" className="fm-notif-alert">
            <span>{activeError}</span>
            <button
              type="button"
              className="fm-btn fm-btn--ghost fm-btn--sm"
              style={{ minHeight: 28, padding: '0 10px', fontSize: 12 }}
              onClick={() =>
                isAdminFeed ? setAdminReload((k) => k + 1) : setReloadTick((k) => k + 1)
              }
            >
              Retry
            </button>
          </div>
        )}

        {isLoading ? (
          <NotificationSkeleton />
        ) : !isAdminFeed && listError && roleFilteredItems.length === 0 ? null : roleFilteredItems.length === 0 ? (
          <div className="fm-notif-empty">
            <div className="fm-notif-empty__icon" aria-hidden="true">
              <CheckCircle2 size={22} strokeWidth={1.75} />
            </div>
            <p className="fm-notif-empty__title">You’re all caught up</p>
            <p className="fm-notif-empty__desc">
              New updates, alerts, and actions for your workspace will appear here.
            </p>
          </div>
        ) : (
          <div className="fm-notif-list">
            {roleFilteredItems.map((item) => {
              const IconComponent = ICON_MAP[item.icon] || Bell;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleOpenItem(item)}
                  className={`fm-notif-item${item.unread ? ' fm-notif-item--unread' : ''}`}
                >
                  <div
                    className={`fm-notif-icon${
                      item.urgent
                        ? ' fm-notif-icon--urgent'
                        : item.unread
                        ? ' fm-notif-icon--unread'
                        : ''
                    }`}
                    aria-hidden="true"
                  >
                    <IconComponent size={16} strokeWidth={1.75} />
                  </div>

                  <div className="fm-notif-item__content">
                    <div className="fm-notif-item__top">
                      <p className="fm-notif-item__title">{item.title}</p>
                      {item.time && <span className="fm-notif-item__time">{item.time}</span>}
                    </div>

                    {item.detail && <p className="fm-notif-item__detail">{item.detail}</p>}

                    {(item.urgent || item.actionLabel) && (
                      <div className="fm-notif-item__meta">
                        {item.urgent && (
                          <span className="fm-notif-pill fm-notif-pill--amber">Urgent</span>
                        )}
                        {item.actionLabel && (
                          <span className="fm-notif-item__action">
                            <span>{item.actionLabel}</span>
                            <ArrowRight size={11} strokeWidth={2} aria-hidden="true" />
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {item.unread && <span className="fm-notif-dot" aria-label="Unread" />}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="fm-notif-footer">
        <Link href={viewAllHref} onClick={() => setOpen(false)} className="fm-notif-footer__link">
          <span>
            {role && role !== 'all'
              ? `View all ${roleLabel} notifications`
              : 'View all notifications'}
          </span>
          <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
        </Link>
      </div>
    </Popover>
  );
}

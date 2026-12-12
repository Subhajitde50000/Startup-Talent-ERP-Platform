'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Bell,
  Check,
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
  ExternalLink,
} from 'lucide-react';
import { api } from '@/lib/api/client';
import { useAdminAuth, useAuth } from '@/lib/auth-context';
import { ADMIN_NOTIFICATIONS_EVENT } from '@/lib/admin-notifications';

const NOTIFICATIONS_UPDATED_EVENT = 'forma_notifications_updated';

const ROLE_LABELS = {
  all: 'All Notifications',
  startup: 'Startup Founder',
  mentor: 'Mentor',
  investor: 'Investor',
  employer: 'Employer',
  jobseeker: 'Job Seeker',
  admin: 'Admin & Trust',
};

// Dynamic icon mapping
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

// Step 15q: the admin bell reads GET /admin/notifications (counts only, no
// personal data). Every other role keeps the Step 12 demo feed above.
const ADMIN_CATEGORY_ICON = {
  approvals: 'UserCheck',
  security: 'ShieldAlert',
  queues: 'Briefcase',
  compliance: 'FileText',
  system: 'Bell',
};

function agoText(value) {
  const ms = Math.max(0, Date.now() - new Date(value).getTime());
  if (ms < 60_000) return 'just now';
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m ago`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h ago`;
  return `${Math.floor(ms / 86_400_000)}d ago`;
}

function adminItem(n) {
  return {
    id: n.key,
    title: n.count > 1 ? `${n.title} (${n.count})` : n.title,
    detail: n.detail,
    time: agoText(n.occurred_at),
    unread: n.unread,
    urgent: n.severity === 'critical',
    icon: n.severity === 'critical' ? 'AlertTriangle' : ADMIN_CATEGORY_ICON[n.category],
    actionUrl: n.link,
    actionLabel: 'Take action',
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
    actionLabel: n.action_label || (n.action_url ? 'View' : null),
  };
}

export default function NotificationDropdown({
  role = 'all', // 'startup' | 'mentor' | 'investor' | 'employer' | 'jobseeker' | 'admin' | 'all'
  align = 'right', // 'right' | 'left'
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState(null);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);
  const dropdownRef = useRef(null);
  const { isAuthenticated } = useAuth();
  const adminAuth = useAdminAuth();
  const isAdminFeed = role === 'admin' && Boolean(adminAuth?.admin);
  const [adminPage, setAdminPage] = useState(null);
  const [adminError, setAdminError] = useState('');
  const [adminReload, setAdminReload] = useState(0);

  // Admin feed: load when signed in, again on each open and after "Mark all read".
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
        if (err?.name !== 'AbortError') setAdminError(err?.message || 'Could not load notifications.');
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

  // Non-admin: poll unreadCount every 60s, on window focus, and on forma_notifications_updated.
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
          // Ignore background polling errors / aborts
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

  // Non-admin: fetch latest 8 notifications when popover opens (and on updates while open).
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
          limit: 8,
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

  // Close dropdown when clicking outside or pressing Escape
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    if (open) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const roleFilteredItems = useMemo(() => {
    if (isAdminFeed) return (adminPage?.items ?? []).slice(0, 8).map(adminItem);
    return items.slice(0, 8).map(userNotificationItem);
  }, [items, isAdminFeed, adminPage]);

  // Unread count for this role
  const unreadCount = useMemo(() => {
    if (isAdminFeed) return adminPage?.unread ?? 0;
    if (!counts) return 0;
    return role === 'all' ? (counts.total ?? 0) : (counts.by_role?.[role] ?? 0);
  }, [counts, role, isAdminFeed, adminPage]);

  const roleLabel = ROLE_LABELS[role] || ROLE_LABELS.all;

  const handleMarkItemRead = async (e, item) => {
    e.stopPropagation();
    if (isAdminFeed) {
      // Admin items are counts that clear in their queue; there is no per-item read.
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
        // Keep navigation responsive; polling/reload will reconcile if request failed.
      }
    }
    if (item.actionUrl) {
      setOpen(false);
      router.push(item.actionUrl);
    }
  };

  const handleMarkAllRead = async (e) => {
    e.stopPropagation();
    if (isAdminFeed) {
      try {
        setAdminPage(await api.admin.insights.markAllRead());
        setAdminError('');
        window.dispatchEvent(new Event(ADMIN_NOTIFICATIONS_EVENT));
      } catch (err) {
        setAdminError(err?.message || 'Could not mark notifications read.');
      }
      return;
    }
    try {
      await api.notifications.markAllRead({ role: role === 'all' ? null : role });
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setListError('');
      window.dispatchEvent(new Event(NOTIFICATIONS_UPDATED_EVENT));
    } catch (err) {
      setListError(err?.message || 'Could not mark notifications read.');
    }
  };

  return (
    <div className="relative inline-block text-left" ref={dropdownRef}>
      {/* Bell Trigger Button */}
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-label="Open notifications"
        aria-expanded={open}
        className="relative grid h-10 w-10 place-items-center rounded-lg text-[#0F1B2D] hover:bg-black/5 transition focus:outline-none"
      >
        <Bell size={19} className="text-[#0F1B2D]" />
        {unreadCount > 0 && (
          <span className="absolute right-2 top-2 flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#B8955A] opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[#B8955A]" />
          </span>
        )}
      </button>

      {/* Popover Dropdown (Last 5-10 Notifications) */}
      {open && (
        <div
          className={`absolute ${
            align === 'left' ? 'left-0' : 'right-0'
          } mt-2 w-80 sm:w-96 rounded-2xl border border-[#E5E1D8] bg-white shadow-2xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150`}
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[#F2EFE9] bg-[#FAF8F4] px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="font-serif text-sm font-bold text-[#0F1B2D]">
                Notifications
              </span>
              {unreadCount > 0 ? (
                <span className="rounded-full bg-[#B8955A]/15 border border-[#B8955A]/30 px-2 py-0.2 text-[10px] font-bold text-[#8C6D37]">
                  {unreadCount} new
                </span>
              ) : (
                <span className="rounded-full bg-emerald-50 px-2 py-0.2 text-[10px] font-semibold text-emerald-800">
                  Caught up
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="flex items-center gap-1 text-[11px] font-semibold text-[#8C6D37] hover:text-[#0F1B2D] transition"
              >
                <CheckCheck size={13} />
                <span>Mark all read</span>
              </button>
            )}
          </div>

          {/* Body: Last 5 to 10 Notifications */}
          <div className="max-h-[380px] overflow-y-auto divide-y divide-[#F2EFE9]">
            {isAdminFeed && adminError && (
              <p role="alert" className="px-4 py-2.5 text-[11px] text-[#B42318] bg-[#FEF3F2]">
                {adminError}
              </p>
            )}
            {!isAdminFeed && listError && (
              <div
                role="alert"
                className="flex items-center justify-between gap-2 px-4 py-2.5 text-[11px] text-[#B42318] bg-[#FEF3F2]"
              >
                <span>{listError}</span>
                <button
                  type="button"
                  onClick={() => setReloadTick((k) => k + 1)}
                  className="shrink-0 font-semibold underline hover:no-underline"
                >
                  Retry
                </button>
              </div>
            )}
            {(isAdminFeed && !adminPage && !adminError) || (!isAdminFeed && listLoading && roleFilteredItems.length === 0) ? (
              <p className="p-6 text-center text-[11px] text-[#5A6E85]">Loading…</p>
            ) : !isAdminFeed && listError && roleFilteredItems.length === 0 ? null : roleFilteredItems.length === 0 ? (
              <div className="p-8 text-center">
                <CheckCircle2 size={32} className="mx-auto text-[#B8955A] mb-2" />
                <p className="text-xs font-bold text-[#0F1B2D]">No notifications right now</p>
                <p className="text-[11px] text-[#5A6E85] mt-0.5">
                  You are completely caught up across all activities.
                </p>
              </div>
            ) : (
              roleFilteredItems.map((item) => {
                const IconComponent = ICON_MAP[item.icon] || Bell;
                return (
                  <div
                    key={item.id}
                    onClick={(e) => handleMarkItemRead(e, item)}
                    className={`group relative flex items-start gap-3 p-3.5 text-left transition cursor-pointer ${
                      item.unread
                        ? 'bg-amber-50/20 hover:bg-amber-50/40'
                        : 'bg-white hover:bg-[#FAF8F4]'
                    }`}
                  >
                    {/* Unread Indicator Bar */}
                    {item.unread && (
                      <span className="absolute left-1 top-4 h-6 w-1 rounded-full bg-[#B8955A]" />
                    )}

                    {/* Notification Icon */}
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg shadow-2xs ${
                        item.urgent
                          ? 'bg-amber-100 text-amber-900 border border-amber-200'
                          : 'bg-[#0F1B2D] text-[#B8955A]'
                      }`}
                    >
                      <IconComponent size={15} />
                    </div>

                    {/* Content */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <p
                          className={`truncate text-xs ${
                            item.unread
                              ? 'font-bold text-[#0F1B2D]'
                              : 'font-medium text-[#2D3748]'
                          }`}
                        >
                          {item.title}
                        </p>
                        <span className="shrink-0 text-[10px] text-[#7B8CA3]">
                          {item.time}
                        </span>
                      </div>

                      <p className="mt-0.5 text-[11px] leading-snug text-[#5A6E85] line-clamp-2">
                        {item.detail}
                      </p>

                      {item.actionLabel && (
                        <div className="mt-1.5 flex items-center gap-1 text-[10px] font-semibold text-[#8C6D37] group-hover:underline">
                          <span>{item.actionLabel}</span>
                          <ArrowRight size={10} />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Bottom Button to Navigate to Role-Wise / All Notifications */}
          <div className="border-t border-[#E5E1D8] bg-[#FAF8F4] p-2.5">
            <Link
              href={
                isAdminFeed
                  ? '/admin/notifications'
                  : role && role !== 'all'
                  ? `/notifications?role=${role}`
                  : '/notifications'
              }
              onClick={() => setOpen(false)}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F1B2D] py-2 text-xs font-bold text-white shadow-xs hover:bg-[#1C2B42] transition"
            >
              <span>
                {role && role !== 'all'
                  ? `View All ${roleLabel} Notifications`
                  : 'View All Notifications'}
              </span>
              <ArrowRight size={13} className="text-[#B8955A]" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

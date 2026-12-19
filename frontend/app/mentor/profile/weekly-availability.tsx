'use client';

import React, { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api/client';
import { Badge, Button, Card, Icon } from '@/components/ui/index';

const DEFAULT_TIMEZONE = 'Asia/Kolkata';
const DAY_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

type DayDraft = {
  weekday: number;
  name: string;
  enabled: boolean;
  start_time: string;
  end_time: string;
};

function buildDraft(slots: any[] | null | undefined): DayDraft[] {
  return DAY_NAMES.map((name, weekday) => {
    const existing = (slots || []).find((s) => s.weekday === weekday);
    return {
      weekday,
      name,
      enabled: Boolean(existing && existing.is_active !== false),
      start_time: existing ? existing.start_time.slice(0, 5) : '10:00',
      end_time: existing ? existing.end_time.slice(0, 5) : '17:00',
    };
  });
}

export default function WeeklyAvailabilitySection({ notify }: { notify?: (msg: string) => void }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [timezone, setTimezone] = useState(DEFAULT_TIMEZONE);
  const [draft, setDraft] = useState<DayDraft[]>(() => buildDraft([]));

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.availability.mine();
      setDraft(buildDraft(data?.slots));
      if (data?.timezone) setTimezone(data.timezone);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load weekly availability.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const updateDay = (weekday: number, patch: Partial<DayDraft>) => {
    setDraft((prev) =>
      prev.map((item) => (item.weekday === weekday ? { ...item, ...patch } : item))
    );
  };

  const applyMonFriPreset = () => {
    setDraft((prev) =>
      prev.map((d) => ({
        ...d,
        enabled: d.weekday >= 0 && d.weekday <= 4,
        start_time: '10:00',
        end_time: '17:00',
      }))
    );
  };

  const clearAll = () => {
    setDraft((prev) => prev.map((d) => ({ ...d, enabled: false })));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError('');

    const slotsToSave: Array<{
      weekday: number;
      start_time: string;
      end_time: string;
      timezone: string;
      is_active: boolean;
    }> = [];
    for (const d of draft) {
      if (!d.enabled) continue;
      if (!d.start_time || !d.end_time) {
        setError(`Please provide both start and end times for ${d.name}.`);
        return;
      }
      if (d.end_time <= d.start_time) {
        setError(`End time must be after start time for ${d.name}.`);
        return;
      }
      slotsToSave.push({
        weekday: d.weekday,
        start_time: d.start_time.length === 5 ? `${d.start_time}:00` : d.start_time,
        end_time: d.end_time.length === 5 ? `${d.end_time}:00` : d.end_time,
        timezone: timezone || DEFAULT_TIMEZONE,
        is_active: true,
      });
    }

    setSaving(true);
    try {
      const updated = await api.availability.replaceWeek({ slots: slotsToSave });
      setDraft(buildDraft(updated?.slots));
      if (updated?.timezone) setTimezone(updated.timezone);
      notify?.('Weekly availability slots updated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save availability slots.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card variant="lg" style={{ marginTop: 20 }}>
      <form id="availability" onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 12,
            borderBottom: '1px solid var(--fm-border)',
            paddingBottom: 14,
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--fm-ink)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Icon name="calendar" size={16} />
              Manage Availability Slots
            </h3>
            <p className="fm-muted" style={{ margin: '4px 0 0', fontSize: 12 }}>
              Configure your recurring weekly windows. Bookable 28-day session slots are generated automatically from this schedule.
            </p>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <Badge variant="neutral">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Icon name="runway" size={12} />
                {timezone}
              </span>
            </Badge>
            <Button variant="sm" onClick={applyMonFriPreset}>
              Mon–Fri Preset
            </Button>
            <Button variant="ghost" onClick={clearAll}>
              Clear All
            </Button>
          </div>
        </div>

        {loading ? (
          <p className="fm-muted" style={{ margin: 0, fontSize: 12 }}>Loading weekly availability…</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {draft.map((day) => (
              <div
                key={day.weekday}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  borderRadius: 'var(--fm-r-sm)',
                  border: '1px solid var(--fm-border)',
                  background: day.enabled ? 'var(--fm-surface)' : 'var(--fm-bg)',
                  opacity: day.enabled ? 1 : 0.75,
                  padding: '10px 12px',
                }}
              >
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', userSelect: 'none' }}>
                  <input
                    type="checkbox"
                    checked={day.enabled}
                    onChange={(e) => updateDay(day.weekday, { enabled: e.target.checked })}
                    style={{ width: 16, height: 16, accentColor: 'var(--fm-ink)' }}
                  />
                  <span style={{ fontSize: 13, fontWeight: 600, color: day.enabled ? 'var(--fm-ink)' : 'var(--fm-muted)' }}>
                    {day.name}
                  </span>
                </label>

                {day.enabled ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                    <input
                      type="time"
                      value={day.start_time}
                      onChange={(e) => updateDay(day.weekday, { start_time: e.target.value })}
                      style={{
                        height: 34,
                        borderRadius: 'var(--fm-r-sm)',
                        border: '1px solid var(--fm-border)',
                        background: 'var(--fm-surface)',
                        padding: '0 8px',
                        fontSize: 12,
                        color: 'var(--fm-ink)',
                      }}
                    />
                    <span className="fm-muted">to</span>
                    <input
                      type="time"
                      value={day.end_time}
                      onChange={(e) => updateDay(day.weekday, { end_time: e.target.value })}
                      style={{
                        height: 34,
                        borderRadius: 'var(--fm-r-sm)',
                        border: '1px solid var(--fm-border)',
                        background: 'var(--fm-surface)',
                        padding: '0 8px',
                        fontSize: 12,
                        color: 'var(--fm-ink)',
                      }}
                    />
                  </div>
                ) : (
                  <span className="fm-muted" style={{ fontSize: 12, fontStyle: 'italic' }}>Unavailable</span>
                )}
              </div>
            ))}
          </div>
        )}

        {error && (
          <div
            role="alert"
            style={{
              borderRadius: 'var(--fm-r-sm)',
              border: '1px solid var(--fm-amber-border)',
              background: 'var(--fm-amber-soft)',
              padding: '8px 12px',
              fontSize: 12,
              color: 'var(--fm-amber-ink)',
            }}
          >
            {error}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', borderTop: '1px solid var(--fm-border)', paddingTop: 14 }}>
          <Button type="submit" variant="primary" disabled={loading || saving}>
            <Icon name="done" size={14} />
            {saving ? 'Saving slots…' : 'Save Availability Slots'}
          </Button>
        </div>
      </form>
    </Card>
  );
}

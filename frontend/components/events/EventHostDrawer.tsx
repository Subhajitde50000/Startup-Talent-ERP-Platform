'use client';

import React, { useEffect, useState } from 'react';
import {
  api,
  ApiError,
  browserStorageUrl,
  FILE_ACCEPT,
  type EventAccess,
  type EventCreate,
  type EventFormat,
  type EventRead,
  type EventUpdate,
} from '@/lib/api/client';
import { Banner, Button, Drawer } from '@/components/ui/index';

interface EventFormState {
  name: string;
  description: string;
  format: EventFormat;
  focus: string;
  access: EventAccess;
  location: string;
  meeting_url: string;
  starts_at: string;
  ends_at: string;
  capacity: string;
  banner_file_id: string | null;
  banner_preview_url: string | null;
}

function toLocalInputValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function defaultStartInput(): string {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  d.setMinutes(0, 0, 0);
  return toLocalInputValue(d.toISOString());
}

function initialForm(event: EventRead | null): EventFormState {
  if (!event) {
    return {
      name: '',
      description: '',
      format: 'virtual',
      focus: '',
      access: 'open',
      location: '',
      meeting_url: '',
      starts_at: defaultStartInput(),
      ends_at: '',
      capacity: '',
      banner_file_id: null,
      banner_preview_url: null,
    };
  }
  return {
    name: event.name,
    description: event.description ?? '',
    format: event.format,
    focus: event.focus ?? '',
    access: event.access,
    location: event.location ?? '',
    meeting_url: event.meeting_url ?? '',
    starts_at: toLocalInputValue(event.starts_at),
    ends_at: toLocalInputValue(event.ends_at),
    capacity: event.capacity != null ? String(event.capacity) : '',
    banner_file_id: event.banner_file_id ?? null,
    banner_preview_url: event.banner_url ? browserStorageUrl(event.banner_url) : null,
  };
}

export interface EventHostDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: EventRead | null;
  onSaved: (saved: EventRead, published: boolean) => void;
}

export function EventHostDrawer({
  open,
  onOpenChange,
  editing,
  onSaved,
}: EventHostDrawerProps) {
  const [form, setForm] = useState<EventFormState>(() => initialForm(editing));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(initialForm(editing));
      setError('');
      setUploadingBanner(false);
    }
  }, [open, editing]);

  const setField = <K extends keyof EventFormState>(key: K, val: EventFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: val }));
  };

  const handleBannerSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingBanner(true);
    setError('');
    try {
      const uploaded = await api.files.uploadPersonal('image', file);
      const signed = await api.files.download(uploaded.id, 'original');
      setForm((prev) => ({
        ...prev,
        banner_file_id: uploaded.id,
        banner_preview_url: signed.url,
      }));
    } catch (err: unknown) {
      setError(err instanceof ApiError ? err.message : 'Could not upload banner image.');
    } finally {
      setUploadingBanner(false);
    }
  };

  const validateAndBuild = (): { ok: true; startsIso: string; endsIso: string | null; cap: number | null } | { ok: false; msg: string } => {
    const trimmedName = form.name.trim();
    if (trimmedName.length < 3) return { ok: false, msg: 'Event name must be at least 3 characters.' };
    if (!form.starts_at) return { ok: false, msg: 'Please choose a start date and time.' };
    const startDate = new Date(form.starts_at);
    if (Number.isNaN(startDate.getTime())) return { ok: false, msg: 'Invalid start date/time.' };

    let endsIso: string | null = null;
    if (form.ends_at) {
      const endDate = new Date(form.ends_at);
      if (Number.isNaN(endDate.getTime())) return { ok: false, msg: 'Invalid end date/time.' };
      if (endDate <= startDate) return { ok: false, msg: 'End time must be after start time.' };
      endsIso = endDate.toISOString();
    }

    let cap: number | null = null;
    if (form.capacity.trim()) {
      const parsed = Number(form.capacity.trim());
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 32767) {
        return { ok: false, msg: 'Capacity must be a whole number between 1 and 32,767.' };
      }
      cap = parsed;
    }

    const url = form.meeting_url.trim();
    if (url && !/^https?:\/\//i.test(url)) {
      return { ok: false, msg: 'Meeting URL must start with http:// or https://.' };
    }

    return { ok: true, startsIso: startDate.toISOString(), endsIso, cap };
  };

  const submit = async (publishNow: boolean) => {
    const check = validateAndBuild();
    if (!check.ok) {
      setError(check.msg);
      return;
    }

    setBusy(true);
    setError('');
    try {
      if (editing) {
        const body: EventUpdate = {
          name: form.name.trim(),
          description: form.description.trim() || null,
          format: form.format,
          focus: form.focus.trim() || null,
          location: form.location.trim() || null,
          meeting_url: form.meeting_url.trim() || null,
          starts_at: check.startsIso,
          ends_at: check.endsIso,
          capacity: check.cap,
          banner_file_id: form.banner_file_id,
        };
        if (editing.status === 'draft') {
          body.access = form.access;
        }
        const updated = await api.events.update(editing.id, body);
        if (publishNow && updated.status === 'draft') {
          const pub = await api.events.publish(updated.id);
          onSaved(pub, true);
        } else {
          onSaved(updated, false);
        }
        onOpenChange(false);
        return;
      }

      const createBody: EventCreate = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        format: form.format,
        focus: form.focus.trim() || null,
        access: form.access,
        location: form.location.trim() || null,
        meeting_url: form.meeting_url.trim() || null,
        starts_at: check.startsIso,
        ends_at: check.endsIso,
        capacity: check.cap,
        banner_file_id: form.banner_file_id,
      };
      const created = await api.events.create(createBody);
      if (publishNow) {
        const pub = await api.events.publish(created.id);
        onSaved(pub, true);
      } else {
        onSaved(created, false);
      }
      onOpenChange(false);
    } catch (err: unknown) {
      setError(err instanceof ApiError ? err.message : 'Could not save event.');
    } finally {
      setBusy(false);
    }
  };

  const isDraft = !editing || editing.status === 'draft';

  return (
    <Drawer
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
      title={editing ? 'Edit event' : 'Host a new event'}
      description={
        editing
          ? `Status: ${editing.status}`
          : 'Create a showcase, demo day, or founder roundtable (verified mentors & investors).'
      }
      footer={
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, width: '100%' }}>
          <Button variant="ghost" disabled={busy || uploadingBanner} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="light" disabled={busy || uploadingBanner} onClick={() => void submit(false)}>
            {busy ? 'Saving…' : editing ? 'Save changes' : 'Save draft'}
          </Button>
          {isDraft && (
            <Button variant="primary" disabled={busy || uploadingBanner} onClick={() => void submit(true)}>
              {busy ? 'Publishing…' : editing ? 'Save & publish' : 'Create & publish'}
            </Button>
          )}
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {error && <Banner>{error}</Banner>}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>Event banner (optional, max 5 MiB)</span>
          {form.banner_preview_url && (
            <div style={{ position: 'relative', borderRadius: 12, overflow: 'hidden', border: '1px solid var(--border-subtle)' }}>
              <img
                src={form.banner_preview_url}
                alt="Event banner preview"
                style={{ width: '100%', height: 150, objectFit: 'cover', display: 'block' }}
              />
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <label style={{ cursor: uploadingBanner ? 'not-allowed' : 'pointer' }}>
              <input
                type="file"
                accept={FILE_ACCEPT.image}
                disabled={uploadingBanner || busy}
                onChange={(e) => void handleBannerSelect(e)}
                style={{ display: 'none' }}
              />
              <span className="fm-btn fm-btn--sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                {uploadingBanner ? 'Uploading banner…' : form.banner_preview_url ? 'Replace banner' : 'Upload banner'}
              </span>
            </label>
            {form.banner_file_id && (
              <Button
                variant="sm"
                disabled={uploadingBanner || busy}
                onClick={() =>
                  setForm((prev) => ({ ...prev, banner_file_id: null, banner_preview_url: null }))
                }
              >
                Remove
              </Button>
            )}
          </div>
        </div>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
          Event name *
          <input
            className="fm-input"
            value={form.name}
            onChange={(e) => setField('name', e.target.value)}
            placeholder="e.g. Fintech Seed Demo Day"
            maxLength={200}
          />
        </label>

        <div className="fm-row">
          <div className="fm-col-6">
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
              Format
              <select
                className="fm-input"
                value={form.format}
                onChange={(e) => setField('format', e.target.value as EventFormat)}
              >
                <option value="virtual">Online (Virtual)</option>
                <option value="in_person">In person</option>
                <option value="hybrid">Hybrid</option>
              </select>
            </label>
          </div>
          <div className="fm-col-6">
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
              Access tier {editing && editing.status !== 'draft' ? '(locked after publish)' : ''}
              <select
                className="fm-input"
                value={form.access}
                disabled={Boolean(editing && editing.status !== 'draft')}
                onChange={(e) => setField('access', e.target.value as EventAccess)}
              >
                <option value="open">Open to all verified members</option>
                <option value="invite_only">Invite only</option>
              </select>
            </label>
          </div>
        </div>

        <div className="fm-row">
          <div className="fm-col-6">
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
              Starts at *
              <input
                type="datetime-local"
                className="fm-input"
                value={form.starts_at}
                onChange={(e) => setField('starts_at', e.target.value)}
              />
            </label>
          </div>
          <div className="fm-col-6">
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
              Ends at
              <input
                type="datetime-local"
                className="fm-input"
                value={form.ends_at}
                onChange={(e) => setField('ends_at', e.target.value)}
              />
            </label>
          </div>
        </div>

        <div className="fm-row">
          <div className="fm-col-6">
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
              Focus sector
              <input
                className="fm-input"
                value={form.focus}
                onChange={(e) => setField('focus', e.target.value)}
                placeholder="e.g. Fintech, AI, Climate"
                maxLength={120}
              />
            </label>
          </div>
          <div className="fm-col-6">
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
              Capacity (blank = unlimited)
              <input
                type="number"
                min={1}
                max={32767}
                className="fm-input"
                value={form.capacity}
                onChange={(e) => setField('capacity', e.target.value)}
                placeholder="e.g. 50"
              />
            </label>
          </div>
        </div>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
          Venue / Location
          <input
            className="fm-input"
            value={form.location}
            onChange={(e) => setField('location', e.target.value)}
            placeholder="City or venue address (for in-person / hybrid)"
            maxLength={200}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
          Meeting URL (hidden until registered)
          <input
            className="fm-input"
            value={form.meeting_url}
            onChange={(e) => setField('meeting_url', e.target.value)}
            placeholder="https://meet.example.com/demo-day"
            maxLength={500}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
          Description
          <textarea
            className="fm-input"
            rows={4}
            value={form.description}
            onChange={(e) => setField('description', e.target.value)}
            placeholder="Agenda, speakers, and what founders or co-investors should expect."
            maxLength={5000}
            style={{ resize: 'vertical', minHeight: 90, paddingTop: 10 }}
          />
        </label>
      </div>
    </Drawer>
  );
}

/** Shared date, calendar grid, and .ics helpers for investor/startup meetings. */

export function toLocalDateKey(value: string | Date): string {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function toDateTimeLocalInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function toUtcIso(localDateTime: string): string | null {
  if (!localDateTime) return null;
  const d = new Date(localDateTime);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

export function buildMonthCells(year: number, month: number): Array<{ key: string; day: number | null }> {
  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: Array<{ key: string; day: number | null }> = [];
  for (let i = 0; i < firstWeekday; i += 1) {
    cells.push({ key: `pad-${year}-${month}-${i}`, day: null });
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({
      key: `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      day,
    });
  }
  return cells;
}

function icsDate(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

export function downloadMeetingIcs(meeting: {
  id: string;
  title: string;
  scheduled_at: string;
  duration_minutes: number;
  agenda?: string | null;
  location?: string | null;
  room_name?: string | null;
}): void {
  const start = new Date(meeting.scheduled_at);
  if (Number.isNaN(start.getTime())) return;
  const end = new Date(start.getTime() + (meeting.duration_minutes || 30) * 60_000);
  const joinUrl =
    meeting.room_name && typeof window !== 'undefined'
      ? `${window.location.origin}/room/${encodeURIComponent(meeting.room_name)}`
      : '';
  const descriptionParts = [meeting.agenda || '', joinUrl ? `Join: ${joinUrl}` : ''].filter(Boolean);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Forma//Investor Meetings//EN',
    'BEGIN:VEVENT',
    `UID:${meeting.id}@forma`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(start)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${escapeIcsText(meeting.title)}`,
    descriptionParts.length ? `DESCRIPTION:${escapeIcsText(descriptionParts.join('\n'))}` : '',
    meeting.location || joinUrl
      ? `LOCATION:${escapeIcsText(meeting.location || joinUrl)}`
      : '',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);

  const blob = new Blob([`${lines.join('\r\n')}\r\n`], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `forma-meeting-${meeting.id.slice(0, 8)}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

import type { JobStatus, TechStatus } from '@/generated/prisma/enums';

export type BadgeVariant = 'neutral' | 'success' | 'warning' | 'danger' | 'brand';

/** Calendar grid constants, mirroring the dispatch mockup. */
export const START_HOUR = 7; // first rendered hour (7 AM)
export const END_HOUR = 18; // exclusive upper bound (so last row is 5 PM)
export const HOUR_HEIGHT = 56; // pixels per hour row
export const MIN_JOB_HEIGHT = 28; // minimum height for a short job card
export const DEFAULT_JOB_MINUTES = 90; // fallback duration when none is stored

export const WEEKDAY_LABELS = [
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
  'Sun',
] as const;

function toDate(value: Date | string): Date {
  return typeof value === 'string' ? new Date(value) : value;
}

/**
 * Returns the Monday at or before `reference` (local time). The dispatch week
 * always starts on Monday so a partial current week still renders seven columns.
 */
export function startOfWeek(reference: Date | string = new Date()): Date {
  const date = toDate(reference);
  const shifted = new Date(date);
  shifted.setHours(0, 0, 0, 0);
  const dayOfWeek = shifted.getDay(); // 0 = Sun ... 6 = Sat
  const diffToMonday = (dayOfWeek + 6) % 7; // Mon=0, Tue=1, ... Sun=6
  shifted.setDate(shifted.getDate() - diffToMonday);
  return shifted;
}

/** Add (or subtract) `weeks` weeks to a date, preserving local midnight. */
export function addWeeks(reference: Date | string, weeks: number): Date {
  const date = toDate(reference);
  const shifted = new Date(date);
  shifted.setDate(shifted.getDate() + weeks * 7);
  return shifted;
}

/** Add (or subtract) `days` days to a date, preserving the time component. */
export function addDays(reference: Date | string, days: number): Date {
  const date = toDate(reference);
  const shifted = new Date(date);
  shifted.setDate(shifted.getDate() + days);
  return shifted;
}

/** Local-m midnight for a date (used as a single day-column focus). */
export function startOfDay(reference: Date | string = new Date()): Date {
  const date = toDate(reference);
  const shifted = new Date(date);
  shifted.setHours(0, 0, 0, 0);
  return shifted;
}

/** The seven day columns (Mon–Sun) for a week starting on `weekStart`. */
export function weekDays(weekStart: Date | string): Date[] {
  const start = startOfWeek(weekStart);
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(start);
    day.setDate(day.getDate() + index);
    return day;
  });
}

/** Same calendar day (year, month, date) in local time. */
export function isSameDay(a: Date | string, b: Date | string): boolean {
  const left = toDate(a);
  const right = toDate(b);
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  );
}

/** "Aug 24 – 30 2026" style week-range header (month repeats only across a month boundary). */
export function formatWeekRange(weekStart: Date | string): string {
  const start = startOfWeek(weekStart);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  const year = end.getFullYear();
  const startFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(start);
  if (start.getMonth() === end.getMonth()) {
    return `${startFmt} – ${end.getDate()} ${year}`;
  }
  const endFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(end);
  return `${startFmt} – ${endFmt} ${year}`;
}

/** Short weekday label for a column header, e.g. "Mon". */
export function weekdayLabel(day: Date | string): string {
  const index = startOfWeek(day).getDay() === 0 ? 6 : toDate(day).getDay() - 1;
  return WEEKDAY_LABELS[(index + 7) % 7] ?? WEEKDAY_LABELS[0];
}

/** Numeric day-of-month for a column header. */
export function dayOfMonth(day: Date | string): number {
  return toDate(day).getDate();
}

/** "7 AM" / "12 PM" style gutter label for an hour (0–23). */
export function formatHourLabel(hour: number): string {
  const meridiem = hour < 12 ? 'AM' : 'PM';
  const display = hour % 12 === 0 ? 12 : hour % 12;
  return `${display} ${meridiem}`;
}

/** Compact 12-hour time with no meridiem, e.g. "8:00" / "12:30". */
export function compactTime(value: Date | string): string {
  const date = toDate(value);
  let hour = date.getHours() % 12;
  if (hour === 0) hour = 12;
  const minutes = date.getMinutes().toString().padStart(2, '0');
  return `${hour}:${minutes}`;
}

/** "8:00–9:30" style range from two ISO/Date values; empty when unscheduled. */
export function formatTimeRange(
  start: Date | string | null,
  end: Date | string | null,
): string {
  if (!start) return '';
  const startTime = compactTime(start);
  if (!end) return startTime;
  return `${startTime}–${compactTime(end)}`;
}

/** "Tue, Aug 25 · 7:30–9:00 AM" style label for the detail panel header. */
export function formatJobScheduleLabel(
  start: Date | string | null,
  end: Date | string | null,
): string {
  if (!start) return 'Unscheduled';
  const startDate = toDate(start);
  const day = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(startDate);
  const time = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  }).formatRange(startDate, end ? toDate(end) : startDate);
  return `${day} · ${time}`;
}

/** Minutes between a job start and the start-of-day hour (7 AM local). */
export function minutesFromDayStart(
  start: Date | string,
  dayStartHour = START_HOUR,
): number {
  const date = toDate(start);
  return (
    (date.getHours() - dayStartHour) * 60 + date.getMinutes()
  );
}

/** Pixel offset of a job card from the top of its day column. */
export function jobTopOffset(
  start: Date | string,
  dayStartHour = START_HOUR,
  hourHeight = HOUR_HEIGHT,
): number {
  return (minutesFromDayStart(start, dayStartHour) / 60) * hourHeight;
}

/** Pixel height of a job card from its duration, clamped to a readable minimum. */
export function jobHeight(
  durationMinutes: number | null,
  hourHeight = HOUR_HEIGHT,
  minHeight = MIN_JOB_HEIGHT,
): number {
  const minutes = durationMinutes && durationMinutes > 0 ? durationMinutes : DEFAULT_JOB_MINUTES;
  const height = (minutes / 60) * hourHeight;
  return Math.max(height, minHeight);
}

/** Duration in minutes between two times, falling back to the stored estimate. */
export function jobDurationMinutes(
  start: Date | string | null,
  end: Date | string | null,
  estimated: number | null,
): number | null {
  if (start && end) {
    const diff = (toDate(end).getTime() - toDate(start).getTime()) / 60_000;
    if (diff > 0) return Math.round(diff);
  }
  return estimated;
}

export function jobStatusLabel(status: JobStatus): string {
  return status
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export function jobStatusBadgeVariant(status: JobStatus): BadgeVariant {
  switch (status) {
    case 'COMPLETED':
    case 'INVOICED':
      return 'success';
    case 'IN_PROGRESS':
      return 'brand';
    case 'SCHEDULED':
      return 'warning';
    case 'CANCELLED':
      return 'danger';
    default:
      return 'neutral';
  }
}

const TECH_STATUS_LABELS: Readonly<Record<TechStatus, string>> = {
  OFFLINE: 'Off duty',
  AVAILABLE: 'Available',
  EN_ROUTE: 'En route',
  ON_SITE: 'On site',
  ON_BREAK: 'On break',
};

export function techStatusLabel(status: TechStatus): string {
  return TECH_STATUS_LABELS[status];
}

/** Status dot tone: green = available, brand = active on a job, gray = offline. */
export function techStatusDotClass(status: TechStatus): string {
  switch (status) {
    case 'AVAILABLE':
      return 'bg-success';
    case 'EN_ROUTE':
    case 'ON_SITE':
      return 'bg-brand';
    case 'ON_BREAK':
      return 'bg-warning';
    case 'OFFLINE':
    default:
      return 'bg-[#c4c9d2]';
  }
}

export function techStatusTone(status: TechStatus): 'success' | 'brand' | 'warning' | 'faint' {
  switch (status) {
    case 'AVAILABLE':
      return 'success';
    case 'EN_ROUTE':
    case 'ON_SITE':
      return 'brand';
    case 'ON_BREAK':
      return 'warning';
    case 'OFFLINE':
    default:
      return 'faint';
  }
}

/** "MM" / "JS" style initials from a full name. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Parse a "YYYY-MM-DDTHH" slot id back into a Date at the given hour. */
export function slotIdToDate(slotId: string): Date | null {
  const match = /^slot\|(.+)\|(\d{1,2})$/.exec(slotId);
  if (!match) return null;
  const day = new Date(match[1]);
  if (Number.isNaN(day.getTime())) return null;
  day.setHours(Number.parseInt(match[2], 10), 0, 0, 0);
  return day;
}

/** Build the droppable slot id for a given day column and hour. */
export function slotIdFor(day: Date, hour: number): string {
  const midnight = new Date(day);
  midnight.setHours(0, 0, 0, 0);
  return `slot|${midnight.toISOString()}|${hour}`;
}

/** The droppable id for the unscheduled pool. */
export const UNSCHEDULED_SLOT_ID = 'slot|unscheduled';

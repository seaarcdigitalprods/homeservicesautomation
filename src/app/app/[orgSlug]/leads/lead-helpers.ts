import type { LeadSource, LeadStatus, Urgency } from '@/generated/prisma/enums';

export type BadgeVariant = 'neutral' | 'success' | 'warning' | 'danger' | 'brand';

/** Color-coded urgency: emergencies and high urgency stand out, normal/low are quiet. */
export function urgencyBadgeVariant(urgency: Urgency): BadgeVariant {
  switch (urgency) {
    case 'EMERGENCY':
      return 'danger';
    case 'HIGH':
      return 'warning';
    default:
      return 'neutral';
  }
}

export function urgencyLabel(urgency: Urgency): string {
  return urgency.charAt(0) + urgency.slice(1).toLowerCase();
}

/** Lead status → badge tone. Open/active states use brand; converted is success. */
export function statusBadgeVariant(status: LeadStatus): BadgeVariant {
  switch (status) {
    case 'NEW':
      return 'brand';
    case 'QUALIFYING':
      return 'warning';
    case 'QUALIFIED':
      return 'neutral';
    case 'SCHEDULED':
      return 'brand';
    case 'CONVERTED':
      return 'success';
    case 'LOST':
      return 'neutral';
    case 'SPAM':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function statusLabel(status: LeadStatus): string {
  return status.charAt(0) + status.slice(1).toLowerCase();
}

export const LEAD_STATUS_ORDER: readonly LeadStatus[] = [
  'NEW',
  'QUALIFYING',
  'QUALIFIED',
  'SCHEDULED',
  'CONVERTED',
  'LOST',
  'SPAM',
];

/** Human label for the lead source, shown beside its icon. */
export function sourceLabel(source: LeadSource): string {
  switch (source) {
    case 'VOICE_CALL':
      return 'Phone call';
    case 'SMS':
      return 'Text message';
    case 'WEB_FORM':
      return 'Web form';
    case 'REFERRAL':
      return 'Referral';
    case 'SOCIAL':
      return 'Social';
    case 'OTHER':
      return 'Other';
    default:
      return 'Other';
  }
}

function toDate(value: Date | string): Date {
  return typeof value === 'string' ? new Date(value) : value;
}

/** "12 min ago" / "2 hr ago" / "Yesterday" / "Mar 4" style relative timestamp. */
export function formatRelativeTime(value: Date | string): string {
  const date = toDate(value);
  const now = Date.now();
  const diffMs = now - date.getTime();
  const minutes = Math.round(diffMs / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  }).format(date);
}

export function formatListDate(value: Date | string): string {
  const date = toDate(value);
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

export function formatDateTime(value: Date | string): string {
  const date = toDate(value);
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

/** Format a call duration in seconds as "M:SS". */
export function formatDuration(seconds: number | null): string {
  if (seconds == null) return '';
  const minutes = Math.floor(seconds / 60);
  const remaining = seconds % 60;
  return `${minutes}:${remaining.toString().padStart(2, '0')}`;
}

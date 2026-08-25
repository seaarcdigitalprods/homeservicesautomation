import type { CampaignStatus, CampaignType } from '@/generated/prisma/enums';

export type BadgeVariant = 'neutral' | 'success' | 'warning' | 'danger' | 'brand';

export const TYPE_LABELS: Readonly<Record<CampaignType, string>> = {
  REVIEW_REQUEST: 'Review request',
  SEASONAL_MAINTENANCE: 'Seasonal maintenance',
  RE_ENGAGEMENT: 'Re-engagement',
  CUSTOM: 'Custom',
};

export function typeLabel(type: CampaignType): string {
  return TYPE_LABELS[type] ?? 'Campaign';
}

export function statusBadgeVariant(status: CampaignStatus): BadgeVariant {
  switch (status) {
    case 'DRAFT':
      return 'warning';
    case 'SCHEDULED':
    case 'RUNNING':
      return 'brand';
    case 'COMPLETED':
      return 'success';
    case 'PAUSED':
      return 'neutral';
    default:
      return 'neutral';
  }
}

export function statusLabel(status: CampaignStatus): string {
  return status.charAt(0) + status.slice(1).toLowerCase();
}

export function formatListDate(value: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(value));
}

export function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value));
}

/** Human summary of a campaign's customer filter criteria. */
export function describeFilter(filter: {
  tags?: string[];
  serviceType?: string;
  lastJobAfter?: string;
  lastJobBefore?: string;
  excludeDoNotContact?: boolean;
}): string[] {
  const parts: string[] = [];
  if (filter.tags && filter.tags.length > 0) {
    parts.push(`Tags: ${filter.tags.join(', ')}`);
  }
  if (filter.serviceType) parts.push(`Service type: ${filter.serviceType}`);
  if (filter.lastJobAfter) parts.push(`Last job after ${formatListDate(filter.lastJobAfter)}`);
  if (filter.lastJobBefore) parts.push(`Last job before ${formatListDate(filter.lastJobBefore)}`);
  parts.push(
    filter.excludeDoNotContact === false ? 'Includes do-not-contact' : 'Excludes do-not-contact',
  );
  return parts;
}

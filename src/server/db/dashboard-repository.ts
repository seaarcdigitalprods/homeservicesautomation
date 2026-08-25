import { Prisma } from '@/generated/prisma/client';
import type { JobStatus, LeadSource } from '@/generated/prisma/enums';
import { getBasePrisma } from '@/server/db/prisma';

/**
 * User-facing dashboard repository. Aggregates the KPIs and chart series for
 * the operations overview in a single transaction that labels the RLS/audit
 * context with the resolved user and organization — mirroring the
 * `lead-repository` / `customer-repository` pattern so the `tenant_isolation`
 * policy's `app_has_active_membership(organization_id)` check is satisfied.
 *
 * Date buckets ("today", "this week", month windows) are computed in UTC. A
 * follow-up can re-scope these to the organization timezone once a tz-aware
 * bucket helper lands; the aggregate queries themselves are timezone agnostic.
 */

async function setOrgContext(
  transaction: Prisma.TransactionClient,
  userId: string,
  organizationId: string,
): Promise<void> {
  await transaction.$executeRaw`
    SELECT set_config('app.user_id', ${userId}, true),
           set_config('app.organization_id', ${organizationId}, true)
  `;
}

// ---------------------------------------------------------------------------
// KPIs
// ---------------------------------------------------------------------------

export type DashboardKpis = {
  leadsToday: number;
  leadsThisWeek: number;
  jobsScheduledToday: number;
  jobsCompletedThisWeek: number;
  /** Sum of approved estimate totals — the open revenue pipeline. */
  revenuePipeline: number;
  /** Inbound communications not yet marked read. */
  unreadCommunications: number;
};

// ---------------------------------------------------------------------------
// Chart series
// ---------------------------------------------------------------------------

export type LeadsBySourcePoint = { source: string; count: number };

export type JobsByStatusPoint = { status: string; count: number; color: string };

export type RevenueTrendPoint = { month: string; revenue: number };

export type DashboardData = {
  kpis: DashboardKpis;
  leadsBySource: LeadsBySourcePoint[];
  jobsByStatus: JobsByStatusPoint[];
  revenueTrend: RevenueTrendPoint[];
};

// ---------------------------------------------------------------------------
// Date helpers (UTC buckets)
// ---------------------------------------------------------------------------

function startOfDayUtc(date: Date): Date {
  const d = new Date(date);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

/** Monday as the first day of the week, in UTC. */
function startOfWeekUtc(date: Date): Date {
  const d = startOfDayUtc(date);
  const dayOfWeek = d.getUTCDay(); // 0 = Sunday … 6 = Saturday
  const daysSinceMonday = (dayOfWeek + 6) % 7;
  d.setUTCDate(d.getUTCDate() - daysSinceMonday);
  return d;
}

function startOfMonthUtc(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function addMonthsUtc(date: Date, months: number): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
}

const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

// ---------------------------------------------------------------------------
// Source + status presentation maps
// ---------------------------------------------------------------------------

const PRIMARY_LEAD_SOURCES: ReadonlyArray<{ key: LeadSource; label: string }> = [
  { key: 'VOICE_CALL', label: 'Voice' },
  { key: 'SMS', label: 'SMS' },
  { key: 'WEB_FORM', label: 'Web' },
];

const OTHER_LEAD_SOURCES: readonly LeadSource[] = ['REFERRAL', 'SOCIAL', 'OTHER'];

/** Distinct, accessible slice colors for the jobs-by-status donut. */
const JOB_STATUS_META: Readonly<Record<JobStatus, { label: string; color: string }>> = {
  ESTIMATE_PENDING: { label: 'Estimate pending', color: '#667085' },
  ESTIMATE_SENT: { label: 'Estimate sent', color: '#985a00' },
  ESTIMATE_APPROVED: { label: 'Estimate approved', color: '#6257d9' },
  ESTIMATE_REJECTED: { label: 'Estimate rejected', color: '#bf4b50' },
  SCHEDULED: { label: 'Scheduled', color: '#0ea5e9' },
  IN_PROGRESS: { label: 'In progress', color: '#8b5cf6' },
  COMPLETED: { label: 'Completed', color: '#126b55' },
  INVOICED: { label: 'Invoiced', color: '#4f46bd' },
  CANCELLED: { label: 'Cancelled', color: '#9ca3af' },
};

function toLeadsBySource(
  groups: ReadonlyArray<{ source: LeadSource; _count: { _all: number } }>,
): LeadsBySourcePoint[] {
  const bySource = new Map<LeadSource, number>();
  for (const group of groups) bySource.set(group.source, group._count._all);

  const points = PRIMARY_LEAD_SOURCES.map((entry) => ({
    source: entry.label,
    count: bySource.get(entry.key) ?? 0,
  }));

  const otherCount = OTHER_LEAD_SOURCES.reduce(
    (sum, key) => sum + (bySource.get(key) ?? 0),
    0,
  );
  if (otherCount > 0) points.push({ source: 'Other', count: otherCount });
  return points;
}

function toJobsByStatus(
  groups: ReadonlyArray<{ status: JobStatus; _count: { _all: number } }>,
): JobsByStatusPoint[] {
  return groups
    .map((group) => {
      const meta = JOB_STATUS_META[group.status];
      return {
        status: meta.label,
        count: group._count._all,
        color: meta.color,
      };
    })
    .filter((point) => point.count > 0)
    .sort((a, b) => b.count - a.count);
}

function toRevenueTrend(
  estimates: ReadonlyArray<{ approvedAt: Date | null; total: Prisma.Decimal }>,
  monthStarts: ReadonlyArray<Date>,
): RevenueTrendPoint[] {
  const buckets = monthStarts.map((start, index) => {
    const end = monthStarts[index + 1] ?? addMonthsUtc(start, 1);
    return { start, end, revenue: 0 };
  });

  for (const estimate of estimates) {
    if (!estimate.approvedAt) continue;
    const ts = estimate.approvedAt.getTime();
    for (const bucket of buckets) {
      if (ts >= bucket.start.getTime() && ts < bucket.end.getTime()) {
        bucket.revenue += estimate.total.toNumber();
        break;
      }
    }
  }

  return buckets.map((bucket) => ({
    month: MONTH_LABELS[bucket.start.getUTCMonth()],
    revenue: Math.round((bucket.revenue + Number.EPSILON) * 100) / 100,
  }));
}

// ---------------------------------------------------------------------------
// Repository
// ---------------------------------------------------------------------------

export interface DashboardRepository {
  getDashboardData(userId: string, organizationId: string): Promise<DashboardData>;
}

/**
 * Build a {@link DashboardRepository} that aggregates through the base Prisma
 * client. Holds no mutable state; call once per request.
 */
export function createDashboardRepository(): DashboardRepository {
  return {
    async getDashboardData(userId, organizationId) {
      const prisma = getBasePrisma();
      const now = new Date();
      const todayStart = startOfDayUtc(now);
      const todayEnd = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);
      const weekStart = startOfWeekUtc(now);
      const weekEnd = new Date(weekStart.getTime() + 7 * 24 * 60 * 60 * 1000);
      const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

      const monthStarts: Date[] = [];
      const currentMonthStart = startOfMonthUtc(now);
      for (let i = 5; i >= 0; i -= 1) {
        monthStarts.push(addMonthsUtc(currentMonthStart, -i));
      }
      const sixMonthsAgoStart = monthStarts[0];

      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);

        const [
          leadsToday,
          leadsThisWeek,
          jobsScheduledToday,
          jobsCompletedThisWeek,
          revenueAggregate,
          unreadCommunicationsRows,
          leadsBySourceGroups,
          jobsByStatusGroups,
          approvedEstimates,
        ] = await Promise.all([
          tx.lead.count({
            where: { organizationId, createdAt: { gte: todayStart } },
          }),
          tx.lead.count({
            where: { organizationId, createdAt: { gte: weekStart } },
          }),
          tx.job.count({
            where: {
              organizationId,
              scheduledStart: { gte: todayStart, lt: todayEnd },
            },
          }),
          tx.job.count({
            where: {
              organizationId,
              status: 'COMPLETED',
              updatedAt: { gte: weekStart },
            },
          }),
          tx.estimate.aggregate({
            where: { organizationId, status: 'APPROVED' },
            _sum: { total: true },
          }),
          tx.communication.findMany({
            where: { organizationId, direction: 'INBOUND' },
            select: { statusMetadata: true },
          }),
          tx.lead.groupBy({
            by: ['source'],
            where: { organizationId, createdAt: { gte: thirtyDaysAgo } },
            _count: { _all: true },
          }),
          tx.job.groupBy({
            by: ['status'],
            where: {
              organizationId,
              scheduledStart: { gte: weekStart, lt: weekEnd },
            },
            _count: { _all: true },
          }),
          tx.estimate.findMany({
            where: {
              organizationId,
              status: 'APPROVED',
              approvedAt: { gte: sixMonthsAgoStart },
            },
            select: { approvedAt: true, total: true },
          }),
        ]);

        const unreadCommunications = unreadCommunicationsRows.filter((row) => {
          const meta = (row.statusMetadata as Record<string, unknown> | null) ?? {};
          return meta.read !== true;
        }).length;

        return {
          kpis: {
            leadsToday,
            leadsThisWeek,
            jobsScheduledToday,
            jobsCompletedThisWeek,
            revenuePipeline: revenueAggregate._sum.total?.toNumber() ?? 0,
            unreadCommunications,
          },
          leadsBySource: toLeadsBySource(leadsBySourceGroups),
          jobsByStatus: toJobsByStatus(jobsByStatusGroups),
          revenueTrend: toRevenueTrend(approvedEstimates, monthStarts),
        };
      });
    },
  };
}

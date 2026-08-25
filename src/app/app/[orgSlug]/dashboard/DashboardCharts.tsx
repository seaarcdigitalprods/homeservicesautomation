'use client';

import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { cn } from '@/components/ui/cn';
import { formatCurrency } from '@/server/services/estimate-generation';
import type {
  JobsByStatusPoint,
  LeadsBySourcePoint,
  RevenueTrendPoint,
} from '@/server/db/dashboard-repository';

const BRAND = '#6257d9';

function compactCurrency(value: number): string {
  if (Math.abs(value) >= 1000) {
    return `$${Math.round(value / 1000)}k`;
  }
  return formatCurrency(value);
}

function currencyTooltip(
  value: number | string | ReadonlyArray<number | string> | undefined,
): string {
  const numeric = Number(value);
  return formatCurrency(Number.isFinite(numeric) ? numeric : 0);
}

type DashboardChartsProps = {
  leadsBySource: LeadsBySourcePoint[];
  jobsByStatus: JobsByStatusPoint[];
  revenueTrend: RevenueTrendPoint[];
};

export function DashboardCharts({
  leadsBySource,
  jobsByStatus,
  revenueTrend,
}: DashboardChartsProps) {
  const totalLeads = leadsBySource.reduce((sum, point) => sum + point.count, 0);
  const totalJobs = jobsByStatus.reduce((sum, point) => sum + point.count, 0);

  return (
    <div className="mt-3 grid gap-3 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <div>
            <h2 className="text-sm font-bold">Leads by source</h2>
            <p className="mt-1 text-xs text-muted">Last 30 days</p>
          </div>
        </CardHeader>
        <CardContent>
          {totalLeads === 0 ? (
            <p className="py-16 text-center text-sm text-muted">
              No leads captured in the last 30 days.
            </p>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={leadsBySource} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
                <XAxis
                  dataKey="source"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 12, fill: '#68707d' }}
                />
                <YAxis
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={false}
                  width={36}
                  tick={{ fontSize: 12, fill: '#68707d' }}
                />
                <Tooltip
                  cursor={{ fill: '#f0eeff' }}
                  formatter={(value) => [`${value} leads`, 'Leads']}
                />
                <Bar dataKey="count" radius={[4, 4, 0, 0]} fill={BRAND} maxBarSize={64} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <h2 className="text-sm font-bold">Jobs by status</h2>
            <p className="mt-1 text-xs text-muted">Current week</p>
          </div>
        </CardHeader>
        <CardContent>
          {totalJobs === 0 ? (
            <p className="py-16 text-center text-sm text-muted">
              No jobs scheduled this week.
            </p>
          ) : (
            <div className="flex flex-col items-center gap-4 sm:flex-row">
              <ResponsiveContainer width="100%" height={200} className="sm:max-w-[220px]">
                <PieChart>
                  <Tooltip formatter={(value) => [`${value} jobs`, 'Jobs']} />
                  <Pie
                    data={jobsByStatus}
                    dataKey="count"
                    nameKey="status"
                    innerRadius={52}
                    outerRadius={80}
                    paddingAngle={2}
                    strokeWidth={0}
                  >
                    {jobsByStatus.map((point) => (
                      <Cell key={point.status} fill={point.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <ul className="flex w-full flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted sm:w-auto">
                {jobsByStatus.map((point) => (
                  <li key={point.status} className="inline-flex items-center gap-1.5">
                    <span
                      className={cn('size-2.5 rounded-[3px]')}
                      style={{ backgroundColor: point.color }}
                      aria-hidden="true"
                    />
                    <span className="text-foreground">{point.status}</span>
                    <span className="tabular-nums text-faint">{point.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="lg:col-span-2">
        <CardHeader>
          <div>
            <h2 className="text-sm font-bold">Revenue trend</h2>
            <p className="mt-1 text-xs text-muted">Approved estimate revenue · last 6 months</p>
          </div>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={revenueTrend} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
              <defs>
                <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={BRAND} stopOpacity={0.9} />
                  <stop offset="100%" stopColor={BRAND} stopOpacity={0.55} />
                </linearGradient>
              </defs>
              <XAxis
                dataKey="month"
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 12, fill: '#68707d' }}
              />
              <YAxis
                allowDecimals={false}
                tickLine={false}
                axisLine={false}
                width={48}
                tick={{ fontSize: 12, fill: '#68707d' }}
                tickFormatter={compactCurrency}
              />
              <Tooltip
                cursor={{ fill: '#f0eeff' }}
                formatter={(value) => [currencyTooltip(value), 'Revenue']}
              />
              <Bar dataKey="revenue" radius={[4, 4, 0, 0]} fill="url(#revenueFill)" maxBarSize={56} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    </div>
  );
}

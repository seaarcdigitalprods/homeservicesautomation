'use client';

import { Search } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { cn } from '@/components/ui/cn';

export type CustomerRow = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  totalJobs: number;
  lastJobDate: string | null;
  tags: string[];
};

type CustomersTableProps = {
  orgSlug: string;
  customers: readonly CustomerRow[];
};

const FILTER_INPUT_CLASS =
  'min-h-9 w-full rounded-lg border bg-panel px-3 text-sm text-foreground placeholder:text-faint focus:outline-none focus-visible:outline-2 focus-visible:outline-brand';

export function CustomersTable({ orgSlug, customers }: CustomersTableProps) {
  const [query, setQuery] = useState('');
  const [tagFilter, setTagFilter] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const customer of customers) {
      for (const tag of customer.tags) set.add(tag);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [customers]);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('en-US');
    return customers.filter((customer) => {
      if (normalized.length > 0) {
        const haystack = [customer.name, customer.phone, customer.email]
          .filter((value): value is string => Boolean(value))
          .join(' ')
          .toLocaleLowerCase('en-US');
        if (!haystack.includes(normalized)) return false;
      }
      if (tagFilter !== 'ALL' && !customer.tags.includes(tagFilter)) return false;
      if (customer.lastJobDate) {
        const jobDay = customer.lastJobDate.slice(0, 10);
        if (fromDate && jobDay < fromDate) return false;
        if (toDate && jobDay > toDate) return false;
      } else if (fromDate || toDate) {
        // No last job — exclude when a date range filter is active.
        return false;
      }
      return true;
    });
  }, [customers, query, tagFilter, fromDate, toDate]);

  if (customers.length === 0) {
    return (
      <EmptyState
        title="No customers yet"
        description="Customers are created automatically when you convert a lead, or you can add one manually with the button above."
      />
    );
  }

  return (
    <div className="mt-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search name, phone, or email"
            aria-label="Search customers"
            className={cn(FILTER_INPUT_CLASS, 'pl-9')}
          />
        </div>
        <select
          value={tagFilter}
          onChange={(event) => setTagFilter(event.target.value)}
          aria-label="Filter by tag"
          className={cn(FILTER_INPUT_CLASS, 'lg:w-44')}
        >
          <option value="ALL">All tags</option>
          {allTags.map((tag) => (
            <option key={tag} value={tag}>
              {tag}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={fromDate}
            onChange={(event) => setFromDate(event.target.value)}
            aria-label="Last job from"
            className={cn(FILTER_INPUT_CLASS, 'lg:w-40')}
          />
          <span className="text-xs text-faint">to</span>
          <input
            type="date"
            value={toDate}
            onChange={(event) => setToDate(event.target.value)}
            aria-label="Last job to"
            className={cn(FILTER_INPUT_CLASS, 'lg:w-40')}
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <Card className="mt-4">
          <p className="p-8 text-center text-sm text-muted">
            No customers match these filters.
          </p>
        </Card>
      ) : (
        <Card className="mt-4 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b text-left text-[11px] uppercase tracking-wide text-faint">
                  <th scope="col" className="px-5 py-3 font-semibold">Name</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Phone</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Email</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">
                    Jobs
                  </th>
                  <th scope="col" className="px-3 py-3 font-semibold">Last job</th>
                  <th scope="col" className="px-5 py-3 font-semibold">Tags</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((customer) => (
                  <tr key={customer.id} className="border-b last:border-0 hover:bg-background">
                    <td className="px-5 py-3 align-top">
                      <Link
                        href={`/app/${orgSlug}/customers/${customer.id}`}
                        className="block font-semibold text-foreground hover:text-brand"
                      >
                        {customer.name}
                      </Link>
                    </td>
                    <td className="px-3 py-3 align-top text-muted">
                      {customer.phone ?? '—'}
                    </td>
                    <td className="px-3 py-3 align-top text-muted">
                      {customer.email ?? '—'}
                    </td>
                    <td className="px-3 py-3 text-right align-top tabular-nums">
                      {customer.totalJobs}
                    </td>
                    <td className="px-3 py-3 align-top text-muted">
                      {customer.lastJobDate
                        ? new Intl.DateTimeFormat('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          }).format(new Date(customer.lastJobDate))
                        : '—'}
                    </td>
                    <td className="px-5 py-3 align-top">
                      {customer.tags.length === 0 ? (
                        <span className="text-faint">—</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {customer.tags.slice(0, 3).map((tag) => (
                            <Badge key={tag} variant="neutral">
                              {tag}
                            </Badge>
                          ))}
                          {customer.tags.length > 3 ? (
                            <Badge variant="neutral">
                              +{customer.tags.length - 3}
                            </Badge>
                          ) : null}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

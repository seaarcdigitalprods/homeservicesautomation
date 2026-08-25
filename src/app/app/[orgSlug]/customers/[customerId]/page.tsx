import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  Ban,
  Calendar,
  FileText,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Send,
  Star,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';

import { AppShell } from '@/components/layout/app-shell';
import {
  membershipRoleLabel,
  organizationOptions,
  resolveSessionOrganization,
} from '@/lib/auth/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { hasPermission } from '@/server/permissions/permissions';
import {
  createCustomerRepository,
  formatCustomerAddress,
  type CustomerDetail,
} from '@/server/db/customer-repository';
import { formatCurrency } from '@/server/services/estimate-generation';
import type {
  CommunicationChannel,
  EstimateStatus,
  JobStatus,
  ReviewSource,
} from '@/generated/prisma/enums';

import { CustomerTagsEditor } from './CustomerTagsEditor';

export const dynamic = 'force-dynamic';

type PageProps = {
  params: Promise<{ orgSlug: string; customerId: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { customerId } = await params;
  return { title: `Customer ${customerId.slice(0, 8)}` };
}

const CHANNEL_ICONS: Record<CommunicationChannel, LucideIcon> = {
  SMS: MessageSquare,
  EMAIL: Mail,
  VOICE: Phone,
};

function jobStatusBadgeVariant(status: JobStatus): 'neutral' | 'success' | 'warning' | 'danger' | 'brand' {
  switch (status) {
    case 'COMPLETED':
    case 'INVOICED':
      return 'success';
    case 'IN_PROGRESS':
      return 'brand';
    case 'CANCELLED':
      return 'danger';
    case 'SCHEDULED':
      return 'warning';
    default:
      return 'neutral';
  }
}

function estimateStatusBadgeVariant(status: EstimateStatus): 'neutral' | 'success' | 'warning' | 'danger' | 'brand' {
  switch (status) {
    case 'APPROVED':
      return 'success';
    case 'REJECTED':
      return 'danger';
    case 'DRAFT':
      return 'warning';
    default:
      return 'neutral';
  }
}

function reviewSourceLabel(source: ReviewSource): string {
  return source.charAt(0) + source.slice(1).toLowerCase();
}

function formatListDate(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

function formatDateTime(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

function titleCase(value: string): string {
  return value.charAt(0) + value.slice(1).toLowerCase();
}

type CommunicationItem =
  | {
      kind: 'communication';
      id: string;
      channel: CommunicationChannel;
      direction: string;
      type: string;
      subject: string | null;
      body: string | null;
      createdAt: Date;
    }
  | {
      kind: 'sms';
      id: string;
      direction: string;
      body: string;
      createdAt: Date;
    };

function buildCommunications(customer: CustomerDetail): CommunicationItem[] {
  const items: CommunicationItem[] = [
    ...customer.communications.map((comm) => ({
      kind: 'communication' as const,
      id: comm.id,
      channel: comm.channel,
      direction: comm.direction,
      type: comm.type,
      subject: comm.subject,
      body: comm.body,
      createdAt: comm.createdAt,
    })),
    ...customer.smsLogs.map((sms) => ({
      kind: 'sms' as const,
      id: sms.id,
      direction: sms.direction,
      body: sms.body,
      createdAt: sms.createdAt,
    })),
  ];
  return items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export default async function CustomerDetailPage({ params }: PageProps) {
  const { orgSlug, customerId } = await params;
  const session = await resolveSessionOrganization(orgSlug);
  const repo = createCustomerRepository();
  const customer = await repo.getCustomer(session.userId, session.organizationId, customerId);
  if (!customer) notFound();

  const address = formatCustomerAddress(customer);
  const communications = buildCommunications(customer);

  const canCreateEstimate = hasPermission(session.role, 'estimates:write');
  const canSchedule = hasPermission(session.role, 'schedule:write');
  const canMessage = hasPermission(session.role, 'communications:write');
  const canEdit = hasPermission(session.role, 'customers:write');

  return (
    <AppShell
      activeItem="Customers"
      title={customer.name}
      orgSlug={session.organizationSlug}
      organizations={organizationOptions(session.organizations)}
      role={membershipRoleLabel(session.role)}
    >
      <Link
        href={`/app/${session.organizationSlug}/customers`}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" aria-hidden="true" />
        Back to customers
      </Link>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{customer.name}</h1>
          <p className="mt-1 text-sm text-muted">
            Customer since {formatListDate(customer.createdAt)}
            {customer.totalJobs > 0
              ? ` · ${customer.totalJobs} job${customer.totalJobs === 1 ? '' : 's'}`
              : ''}
          </p>
        </div>
        {customer.doNotContact ? (
          <Badge variant="danger">
            <Ban className="size-3" aria-hidden="true" />
            Do not contact
          </Badge>
        ) : null}
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_320px] lg:items-start">
        <div className="flex flex-col gap-5">
          {/* Contact info */}
          <Card>
            <CardHeader>
              <div>
                <h2 className="text-sm font-bold">Contact info</h2>
                {customer.sourceLeadId ? (
                  <p className="mt-1 text-xs text-muted">Converted from a lead</p>
                ) : null}
              </div>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-4 sm:grid-cols-2">
                <div>
                  <dt className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-faint">
                    <Phone className="size-3.5" aria-hidden="true" />
                    Phone
                  </dt>
                  <dd className="mt-1 text-sm font-semibold">
                    {customer.phone ?? '—'}
                  </dd>
                </div>
                <div>
                  <dt className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-faint">
                    <Mail className="size-3.5" aria-hidden="true" />
                    Email
                  </dt>
                  <dd className="mt-1 text-sm font-semibold">
                    {customer.email ?? '—'}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-faint">
                    <MapPin className="size-3.5" aria-hidden="true" />
                    Address
                  </dt>
                  <dd className="mt-1 text-sm font-semibold">{address ?? '—'}</dd>
                </div>
              </dl>
            </CardContent>
          </Card>

          {/* Job history */}
          <Card>
            <CardHeader>
              <div>
                <h2 className="text-sm font-bold">Job history</h2>
                <p className="mt-1 text-xs text-muted">
                  {customer.jobs.length} job{customer.jobs.length === 1 ? '' : 's'}
                </p>
              </div>
            </CardHeader>
            <CardContent>
              {customer.jobs.length === 0 ? (
                <p className="text-sm text-muted">No jobs yet.</p>
              ) : (
                <ol className="relative space-y-4 border-l pl-5">
                  {customer.jobs.map((job) => (
                    <li key={job.id} className="relative">
                      <span className="absolute -left-[1.625rem] grid size-7 place-items-center rounded-full border bg-panel text-muted">
                        <Wrench className="size-3.5" aria-hidden="true" />
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold">{job.title}</p>
                        <Badge variant={jobStatusBadgeVariant(job.status)}>
                          {titleCase(job.status)}
                        </Badge>
                        <span className="ml-auto text-xs text-faint">
                          {job.scheduledStart
                            ? formatListDate(job.scheduledStart)
                            : formatListDate(job.createdAt)}
                        </span>
                      </div>
                      {job.serviceType ? (
                        <p className="mt-1 text-xs text-muted">{job.serviceType}</p>
                      ) : null}
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>

          {/* Communication history */}
          <Card>
            <CardHeader>
              <div>
                <h2 className="text-sm font-bold">Communication history</h2>
                <p className="mt-1 text-xs text-muted">
                  {communications.length} message{communications.length === 1 ? '' : 's'}
                </p>
              </div>
            </CardHeader>
            <CardContent>
              {communications.length === 0 ? (
                <p className="text-sm text-muted">No communications recorded.</p>
              ) : (
                <ol className="space-y-3">
                  {communications.map((item) => {
                    const Icon =
                      item.kind === 'sms'
                        ? MessageSquare
                        : CHANNEL_ICONS[item.channel];
                    return (
                      <li
                        key={`${item.kind}-${item.id}`}
                        className="flex gap-3 rounded-lg border bg-background p-3"
                      >
                        <Icon className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-semibold">
                              {item.kind === 'communication'
                                ? titleCase(item.type.replace(/_/g, ' '))
                                : 'Text message'}
                            </p>
                            <Badge variant="neutral">
                              {item.direction.toLowerCase()}
                            </Badge>
                            <span className="ml-auto text-xs text-faint">
                              {formatDateTime(item.createdAt)}
                            </span>
                          </div>
                          {item.kind === 'communication' && item.subject ? (
                            <p className="mt-1 text-xs font-semibold">{item.subject}</p>
                          ) : null}
                          {item.body ? (
                            <p className="mt-1 text-sm leading-6 text-muted">
                              {item.body}
                            </p>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </CardContent>
          </Card>

          {/* Estimates */}
          <Card>
            <CardHeader>
              <div>
                <h2 className="text-sm font-bold">Estimates sent</h2>
                <p className="mt-1 text-xs text-muted">
                  {customer.estimates.length} estimate
                  {customer.estimates.length === 1 ? '' : 's'}
                </p>
              </div>
            </CardHeader>
            <CardContent className="px-2">
              {customer.estimates.length === 0 ? (
                <p className="px-3 text-sm text-muted">No estimates yet.</p>
              ) : (
                <ul className="divide-y">
                  {customer.estimates.map((estimate) => (
                    <li key={estimate.id}>
                      <Link
                        href={`/app/${session.organizationSlug}/estimates/${estimate.id}`}
                        className="flex items-center gap-3 px-3 py-3 transition-colors hover:bg-background"
                      >
                        <FileText className="size-4 shrink-0 text-muted" aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">
                            {estimate.title}
                          </p>
                          <p className="text-xs text-faint">
                            {estimate.sentAt
                              ? `Sent ${formatListDate(estimate.sentAt)}`
                              : `Created ${formatListDate(estimate.createdAt)}`}
                          </p>
                        </div>
                        <Badge variant={estimateStatusBadgeVariant(estimate.status)}>
                          {titleCase(estimate.status)}
                        </Badge>
                        <span className="w-24 shrink-0 text-right text-sm font-bold tabular-nums">
                          {formatCurrency(estimate.total)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Reviews */}
          <Card>
            <CardHeader>
              <div>
                <h2 className="text-sm font-bold">Reviews received</h2>
                <p className="mt-1 text-xs text-muted">
                  {customer.reviews.length} review
                  {customer.reviews.length === 1 ? '' : 's'}
                </p>
              </div>
            </CardHeader>
            <CardContent>
              {customer.reviews.length === 0 ? (
                <p className="text-sm text-muted">No reviews yet.</p>
              ) : (
                <ul className="space-y-4">
                  {customer.reviews.map((review) => (
                    <li key={review.id} className="rounded-lg border bg-background p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center gap-0.5 text-warning">
                          {Array.from({ length: 5 }).map((_, index) => (
                            <Star
                              key={index}
                              className={
                                index < review.rating
                                  ? 'size-3.5 fill-current'
                                  : 'size-3.5 text-faint'
                              }
                              aria-hidden="true"
                            />
                          ))}
                        </div>
                        <p className="text-sm font-semibold">{review.authorName}</p>
                        <Badge variant="neutral">{reviewSourceLabel(review.source)}</Badge>
                        <span className="ml-auto text-xs text-faint">
                          {formatListDate(review.publishedAt)}
                        </span>
                      </div>
                      {review.body ? (
                        <p className="mt-2 text-sm leading-6 text-muted">
                          {review.body}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <aside className="flex flex-col gap-5 lg:sticky lg:top-24">
          {/* Quick actions */}
          <Card>
            <CardHeader>
              <div>
                <h2 className="text-sm font-bold">Quick actions</h2>
              </div>
            </CardHeader>
            <CardContent className="flex flex-col gap-2.5">
              {canCreateEstimate ? (
                <Button asChild variant="primary">
                  <Link href={`/app/${session.organizationSlug}/estimates/new`}>
                    <FileText className="size-4" aria-hidden="true" />
                    New estimate
                  </Link>
                </Button>
              ) : null}
              {canSchedule ? (
                <Button asChild variant="secondary">
                  <Link href={`/app/${session.organizationSlug}/schedule`}>
                    <Calendar className="size-4" aria-hidden="true" />
                    Schedule job
                  </Link>
                </Button>
              ) : null}
              {canMessage ? (
                <Button asChild variant="secondary">
                  <Link href={`/app/${session.organizationSlug}/communications`}>
                    <Send className="size-4" aria-hidden="true" />
                    Send message
                  </Link>
                </Button>
              ) : null}
              {!canCreateEstimate && !canSchedule && !canMessage ? (
                <p className="text-sm text-muted">No quick actions available.</p>
              ) : null}
            </CardContent>
          </Card>

          {/* Tags */}
          <Card>
            <CardHeader>
              <div>
                <h2 className="text-sm font-bold">Tags</h2>
              </div>
            </CardHeader>
            <CardContent>
              <CustomerTagsEditor
                customerId={customer.id}
                initialTags={customer.tags}
                canEdit={canEdit}
              />
            </CardContent>
          </Card>

          {/* Notes */}
          {customer.notes ? (
            <Card>
              <CardHeader>
                <div>
                  <h2 className="text-sm font-bold">Notes</h2>
                </div>
              </CardHeader>
              <CardContent>
                <p className="whitespace-pre-line text-xs leading-5 text-muted">
                  {customer.notes}
                </p>
              </CardContent>
            </Card>
          ) : null}
        </aside>
      </div>
    </AppShell>
  );
}

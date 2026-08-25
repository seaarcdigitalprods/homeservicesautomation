import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CheckCircle2, Clock, XCircle, ShieldAlert } from 'lucide-react';

import { AppShell } from '@/components/layout/app-shell';
import {
  membershipRoleLabel,
  organizationOptions,
  resolveSessionOrganization,
} from '@/lib/auth/session';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { createEstimateRepository } from '@/server/db/estimate-repository';
import { getStorageProvider } from '@/server/providers/storage';
import { HUMAN_REVIEW_LABEL } from '@/server/services/photo-analysis';
import {
  formatCurrency,
  totalLaborHours,
  type EstimateDetail,
  type EstimateLineItemCategory,
  type EstimateLineItemRecord,
  type EstimateStatus,
} from '@/server/services/estimate-generation';

import { EstimateOwnerActions } from './EstimateOwnerActions';

export const dynamic = 'force-dynamic';

function statusBadgeVariant(
  status: EstimateStatus,
): 'neutral' | 'success' | 'warning' | 'danger' {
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

function statusLabel(status: EstimateStatus): string {
  return status.charAt(0) + status.slice(1).toLowerCase();
}

const CATEGORY_LABEL: Record<EstimateLineItemCategory, string> = {
  LABOR: 'Labor',
  MATERIAL: 'Material',
  EQUIPMENT: 'Equipment',
  PERMIT: 'Permit',
  OTHER: 'Other',
};

function isUnpriced(item: EstimateLineItemRecord): boolean {
  return item.total === 0 && item.category !== 'LABOR';
}

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'long' }).format(date);
}

type PageProps = {
  params: Promise<{ orgSlug: string; estimateId: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { estimateId } = await params;
  return { title: `Estimate ${estimateId.slice(0, 8)}` };
}

export default async function EstimateDetailPage({ params }: PageProps) {
  const { orgSlug, estimateId } = await params;
  const session = await resolveSessionOrganization(orgSlug);
  const repo = createEstimateRepository();
  const estimate = await repo.getEstimate(session.organizationId, estimateId);
  if (!estimate) notFound();

  const storage = getStorageProvider();
  const photoUrls = await Promise.all(
    estimate.photos.map((photo) => storage.getSignedUrl(photo.storageKey)),
  );

  const taxAmount = estimate.total - estimate.subtotal;
  const laborHours = totalLaborHours(estimate.lineItems);

  return (
    <AppShell
      activeItem="Estimates"
      title={estimate.title}
      orgSlug={session.organizationSlug}
      organizations={organizationOptions(session.organizations)}
      role={membershipRoleLabel(session.role)}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{estimate.title}</h1>
          <p className="mt-1 text-sm text-muted">
            {formatDate(estimate.createdAt)}
            {estimate.version > 1 ? ` · v${estimate.version}` : ''}
            {estimate.aiModelVersion ? ` · ${estimate.aiModelVersion}` : ''}
          </p>
        </div>
        <Badge variant={statusBadgeVariant(estimate.status)}>
          {statusLabel(estimate.status)}
        </Badge>
      </div>

      <StatusBanner estimate={estimate} />

      {estimate.customer ? (
        <Card className="mt-5">
          <CardHeader>
            <div>
              <h2 className="text-sm font-bold">Customer</h2>
              <p className="mt-1 text-xs text-muted">
                {estimate.leadId ? 'Auto-populated from lead' : 'Linked customer'}
              </p>
            </div>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-[11px] uppercase tracking-wide text-faint">Name</dt>
                <dd className="mt-1 text-sm font-semibold">{estimate.customer.name}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wide text-faint">Phone</dt>
                <dd className="mt-1 text-sm font-semibold">
                  {estimate.customer.phone ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wide text-faint">
                  Address
                </dt>
                <dd className="mt-1 text-sm font-semibold">
                  {estimate.customer.address ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wide text-faint">Email</dt>
                <dd className="mt-1 text-sm font-semibold">
                  {estimate.customer.email ?? '—'}
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      ) : null}

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_320px] lg:items-start">
        <div className="flex flex-col gap-5">
          {estimate.description ? (
            <Card>
              <CardContent>
                <p className="leading-6 text-muted">{estimate.description}</p>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <div>
                <h2 className="text-sm font-bold">Line items</h2>
                <p className="mt-1 text-xs text-muted">
                  {laborHours > 0 ? `${laborHours} estimated labor hours · ` : ''}
                  {estimate.lineItems.length} items
                </p>
              </div>
            </CardHeader>
            <CardContent className="overflow-x-auto px-4">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wide text-faint">
                    <th className="px-2 pb-3 font-semibold">Item</th>
                    <th className="px-2 pb-3 font-semibold">Category</th>
                    <th className="px-2 pb-3 text-right font-semibold">Qty</th>
                    <th className="px-2 pb-3 text-right font-semibold">Unit</th>
                    <th className="px-2 pb-3 text-right font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {estimate.lineItems.map((item) => {
                    const unpriced = isUnpriced(item);
                    return (
                      <tr key={item.id} className="border-t">
                        <td className="px-2 py-3 align-top">
                          <div className="flex items-center gap-2 font-semibold">
                            {item.description}
                            {item.aiGenerated ? (
                              <Badge variant="brand" className="px-1.5 py-0 text-[10px]">
                                AI
                              </Badge>
                            ) : null}
                          </div>
                          {item.aiEvidence ? (
                            <p className="mt-1 max-w-md text-xs text-muted">
                              {item.aiEvidence}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-2 py-3 align-top">
                          <Badge variant="neutral">{CATEGORY_LABEL[item.category]}</Badge>
                        </td>
                        <td className="px-2 py-3 text-right align-top tabular-nums">
                          {item.quantity}
                        </td>
                        <td className="px-2 py-3 text-right align-top tabular-nums">
                          {unpriced ? '—' : formatCurrency(item.unitPrice)}
                        </td>
                        <td className="px-2 py-3 text-right align-top tabular-nums">
                          {unpriced ? (
                            <Badge variant="warning" className="whitespace-nowrap">
                              Pricing review
                            </Badge>
                          ) : (
                            <span className="font-bold">
                              {formatCurrency(item.total)}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </CardContent>
          </Card>

          {estimate.photos.length > 0 ? (
            <Card>
              <CardHeader>
                <div>
                  <h2 className="text-sm font-bold">Job photos</h2>
                  <p className="mt-1 text-xs text-muted">
                    {estimate.photos.length} photos
                  </p>
                </div>
              </CardHeader>
              <CardContent>
                <ul className="grid gap-4 sm:grid-cols-2">
                  {estimate.photos.map((photo, index) => (
                    <li key={photo.id} className="flex flex-col gap-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={photoUrls[index]}
                        alt={photo.originalName}
                        className="aspect-video w-full rounded-lg border bg-background object-cover"
                      />
                      {photo.aiAnalysis ? (
                        <div className="rounded-lg bg-background p-3 text-xs">
                          <p className="flex items-center gap-1.5 font-semibold text-warning">
                            <ShieldAlert className="size-3.5" aria-hidden="true" />
                            {photo.aiAnalysis.label ?? HUMAN_REVIEW_LABEL}
                          </p>
                          <p className="mt-1.5 text-muted">
                            <span className="font-semibold text-foreground">
                              {photo.aiAnalysis.damageLevel.toLowerCase()} damage
                            </span>{' '}
                            · {Math.round(photo.aiAnalysis.confidence * 100)}% confidence
                          </p>
                          {photo.aiAnalysis.observations.length > 0 ? (
                            <ul className="mt-1.5 list-disc pl-4 text-muted">
                              {photo.aiAnalysis.observations.map((obs, i) => (
                                <li key={i}>{obs}</li>
                              ))}
                            </ul>
                          ) : null}
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null}
        </div>

        <aside className="flex flex-col gap-5 lg:sticky lg:top-24">
          <Card>
            <CardHeader>
              <div>
                <h2 className="text-sm font-bold">Total</h2>
                <p className="mt-1 text-xs text-muted">
                  {estimate.lineItems.length} line items
                </p>
              </div>
            </CardHeader>
            <CardContent>
              <div className="flex justify-between text-sm">
                <span className="text-muted">Labor</span>
                <span className="tabular-nums font-semibold">
                  {formatCurrency(estimate.laborTotal)}
                </span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted">Materials</span>
                <span className="tabular-nums font-semibold">
                  {formatCurrency(estimate.materialsTotal)}
                </span>
              </div>
              {estimate.markupPercent > 0 ? (
                <div className="flex justify-between text-sm">
                  <span className="text-muted">Markup</span>
                  <span className="tabular-nums font-semibold">
                    {estimate.markupPercent}%
                  </span>
                </div>
              ) : null}
              <div className="flex justify-between border-t pt-3 text-sm">
                <span className="font-semibold">Subtotal</span>
                <span className="tabular-nums font-semibold">
                  {formatCurrency(estimate.subtotal)}
                </span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted">Tax ({estimate.taxRate}%)</span>
                <span className="tabular-nums font-semibold">
                  {formatCurrency(taxAmount)}
                </span>
              </div>
              <div className="mt-2 flex items-baseline justify-between border-t pt-3">
                <span className="text-sm font-semibold">Total</span>
                <span className="text-2xl font-bold tabular-nums tracking-tight">
                  {formatCurrency(estimate.total)}
                </span>
              </div>
              {estimate.validUntil ? (
                <p className="mt-3 flex items-center gap-1.5 text-[11px] text-faint">
                  <Clock className="size-3.5" aria-hidden="true" />
                  Valid until {formatDate(estimate.validUntil)}
                </p>
              ) : null}

              <EstimateOwnerActions
                estimateId={estimate.id}
                status={estimate.status}
                accessToken={estimate.accessToken}
              />
            </CardContent>
          </Card>

          {estimate.notes ? (
            <Card>
              <CardHeader>
                <div>
                  <h2 className="text-sm font-bold">Notes</h2>
                </div>
              </CardHeader>
              <CardContent>
                <p className="whitespace-pre-line text-xs leading-5 text-muted">
                  {estimate.notes}
                </p>
              </CardContent>
            </Card>
          ) : null}
        </aside>
      </div>
    </AppShell>
  );
}

function StatusBanner({ estimate }: { estimate: EstimateDetail }) {
  if (estimate.status === 'APPROVED') {
    return (
      <Card className="mt-5 border-success-soft bg-success-soft">
        <CardContent className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 size-5 text-success" aria-hidden="true" />
          <div>
            <p className="font-semibold text-success">Estimate approved</p>
            <p className="mt-1 text-sm text-muted">
              The customer approved this estimate. Schedule the job to get started.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (estimate.status === 'REJECTED') {
    return (
      <Card className="mt-5 border-danger-soft bg-danger-soft">
        <CardContent className="flex items-start gap-3">
          <XCircle className="mt-0.5 size-5 text-danger" aria-hidden="true" />
          <div>
            <p className="font-semibold text-danger">Estimate declined</p>
            {estimate.rejectionReason ? (
              <p className="mt-1 text-sm text-muted">{estimate.rejectionReason}</p>
            ) : null}
          </div>
        </CardContent>
      </Card>
    );
  }

  return null;
}

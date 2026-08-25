import type { Metadata } from 'next';
import { CheckCircle2, ShieldAlert, XCircle, Clock } from 'lucide-react';

import { HomeservicesMark } from '@/components/brand/homeservices-mark';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { getStorageProvider } from '@/server/providers/storage';
import { createEstimateRepository } from '@/server/db/estimate-repository';
import { HUMAN_REVIEW_LABEL } from '@/server/services/photo-analysis';
import {
  formatCurrency,
  isEstimateRespondable,
  totalLaborHours,
  type EstimateLineItemCategory,
  type EstimateLineItemRecord,
  type EstimateStatus,
} from '@/server/services/estimate-generation';

import { EstimateResponseForm } from './EstimateResponseForm';

export const metadata: Metadata = { title: 'Estimate' };

export const dynamic = 'force-dynamic';

const CATEGORY_LABEL: Record<EstimateLineItemCategory, string> = {
  LABOR: 'Labor',
  MATERIAL: 'Material',
  EQUIPMENT: 'Equipment',
  PERMIT: 'Permit',
  OTHER: 'Other',
};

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

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'long' }).format(date);
}

function isUnpriced(item: EstimateLineItemRecord): boolean {
  return item.total === 0 && item.category !== 'LABOR';
}

type PageProps = {
  params: Promise<{ estimateId: string }>;
  searchParams: Promise<{ token?: string | string[] }>;
};

export default async function PublicEstimatePage({ params, searchParams }: PageProps) {
  const { estimateId } = await params;
  const { token } = await searchParams;
  const accessToken = Array.isArray(token) ? token[0] : token;

  if (!accessToken) {
    return <UnavailableState reason="This estimate link is missing its access token." />;
  }

  const repo = createEstimateRepository();
  const view = await repo.findEstimateForPublicAccess(estimateId, accessToken);
  if (!view) {
    return (
      <UnavailableState reason="We couldn't find an estimate for this link. It may have been removed or the link is incorrect." />
    );
  }

  const { estimate, company } = view;
  const storage = getStorageProvider();
  const photoUrls = await Promise.all(
    estimate.photos.map((photo) => storage.getSignedUrl(photo.storageKey)),
  );

  const taxAmount = estimate.total - estimate.subtotal;
  const laborHours = totalLaborHours(estimate.lineItems);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b bg-panel">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-6 py-5">
          {company.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={company.logoUrl}
              alt={`${company.name} logo`}
              className="h-8 w-auto"
            />
          ) : (
            <HomeservicesMark />
          )}
          <Badge variant={statusBadgeVariant(estimate.status)}>{estimate.status}</Badge>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{estimate.title}</h1>
            {company.name ? (
              <p className="mt-1 text-sm text-muted">Prepared by {company.name}</p>
            ) : null}
          </div>
          {estimate.validUntil ? (
            <p className="flex items-center gap-1.5 text-xs text-faint">
              <Clock className="size-3.5" aria-hidden="true" />
              Valid until {formatDate(estimate.validUntil)}
            </p>
          ) : null}
        </div>

        {estimate.description ? (
          <p className="mt-4 leading-6 text-muted">{estimate.description}</p>
        ) : null}

        <Card className="mt-6">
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
                          <p className="mt-1 max-w-md text-xs text-muted">{item.aiEvidence}</p>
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
                          <span className="font-bold">{formatCurrency(item.total)}</span>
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
          <Card className="mt-6">
            <CardHeader>
              <div>
                <h2 className="text-sm font-bold">Job photos</h2>
                <p className="mt-1 text-xs text-muted">{estimate.photos.length} photos</p>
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
                        {photo.aiAnalysis.recommendations.length > 0 ? (
                          <ul className="mt-1.5 list-disc pl-4 text-muted">
                            {photo.aiAnalysis.recommendations.map((rec, i) => (
                              <li key={i}>{rec}</li>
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

        <Card className="mt-6">
          <CardContent className="flex flex-col gap-1.5">
            <div className="flex justify-between text-sm">
              <span className="text-muted">Subtotal</span>
              <span className="tabular-nums font-semibold">{formatCurrency(estimate.subtotal)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted">Tax ({estimate.taxRate}%)</span>
              <span className="tabular-nums font-semibold">{formatCurrency(taxAmount)}</span>
            </div>
            <div className="mt-2 flex items-baseline justify-between border-t pt-3">
              <span className="text-sm font-semibold">Total</span>
              <span className="text-2xl font-bold tabular-nums tracking-tight">
                {formatCurrency(estimate.total)}
              </span>
            </div>
          </CardContent>
        </Card>

        <ResponseSection estimateId={estimate.id} accessToken={accessToken} estimate={estimate} />

        {estimate.notes ? (
          <p className="mt-6 whitespace-pre-line text-xs leading-5 text-faint">{estimate.notes}</p>
        ) : null}

        <p className="mt-6 text-center text-xs text-faint">
          This estimate was prepared with AI assistance and reviewed by {company.name || 'our team'}.
          Please review all line items before approving.
        </p>
      </main>
    </div>
  );
}

function ResponseSection({
  estimateId,
  accessToken,
  estimate,
}: {
  estimateId: string;
  accessToken: string;
  estimate: { status: EstimateStatus; rejectionReason: string | null };
}) {
  if (estimate.status === 'APPROVED') {
    return (
      <Card className="mt-6 border-success-soft bg-success-soft">
        <CardContent className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 size-5 text-success" aria-hidden="true" />
          <div>
            <p className="font-semibold text-success">Estimate approved</p>
            <p className="mt-1 text-sm text-muted">
              Thanks — we&apos;ll reach out shortly to schedule the work.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (estimate.status === 'REJECTED') {
    return (
      <Card className="mt-6 border-danger-soft bg-danger-soft">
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

  if (estimate.status === 'EXPIRED') {
    return (
      <Card className="mt-6">
        <CardContent className="flex items-start gap-3">
          <Clock className="mt-0.5 size-5 text-muted" aria-hidden="true" />
          <div>
            <p className="font-semibold">This estimate has expired</p>
            <p className="mt-1 text-sm text-muted">
              Please request a refreshed estimate if you&apos;d still like to proceed.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!isEstimateRespondable(estimate.status)) {
    return null;
  }

  return (
    <Card className="mt-6">
      <CardHeader>
        <div>
          <h2 className="text-sm font-bold">Your decision</h2>
          <p className="mt-1 text-xs text-muted">
            Approve to accept this estimate, or share feedback so we can revise it.
          </p>
        </div>
      </CardHeader>
      <CardContent>
        <EstimateResponseForm estimateId={estimateId} accessToken={accessToken} />
      </CardContent>
    </Card>
  );
}

function UnavailableState({ reason }: { reason: string }) {
  return (
    <div className="grid min-h-screen place-items-center bg-background px-6">
      <Card className="max-w-md text-center">
        <CardContent className="flex flex-col items-center px-6 py-14">
          <span className="mb-4 grid size-10 place-items-center rounded-xl bg-warning-soft text-warning">
            <ShieldAlert className="size-5" aria-hidden="true" />
          </span>
          <h1 className="text-base font-bold">Estimate unavailable</h1>
          <p className="mt-2 leading-6 text-muted">{reason}</p>
        </CardContent>
      </Card>
    </div>
  );
}

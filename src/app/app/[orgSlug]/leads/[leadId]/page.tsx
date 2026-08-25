import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  Ban,
  Clock,
  FileText,
  MessageSquare,
  PhoneCall,
  Sparkles,
} from 'lucide-react';
import Link from 'next/link';

import { AppShell } from '@/components/layout/app-shell';
import {
  membershipRoleLabel,
  organizationOptions,
  resolveSessionOrganization,
} from '@/lib/auth/session';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { hasPermission } from '@/server/permissions/permissions';
import { createLeadRepository } from '@/server/db/lead-repository';
import type {
  CallLogEntry,
  LeadDetail,
  SmsLogEntry,
} from '@/server/db/lead-repository';

import {
  formatDateTime,
  formatDuration,
  formatListDate,
  sourceLabel,
  statusBadgeVariant,
  statusLabel,
  urgencyBadgeVariant,
  urgencyLabel,
} from '../lead-helpers';
import { LeadActions } from './LeadActions';

export const dynamic = 'force-dynamic';

type PageProps = {
  params: Promise<{ orgSlug: string; leadId: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { leadId } = await params;
  return { title: `Lead ${leadId.slice(0, 8)}` };
}

type TranscriptTurn = { role: 'AI' | 'CALLER'; text: string };

function parseTranscript(transcript: string | null): TranscriptTurn[] {
  if (!transcript) return [];
  return transcript
    .split('\n')
    .map((line) => {
      const match = line.match(/^(AI|CALLER):\s*(.*)$/);
      if (!match) return null;
      return { role: match[1] as 'AI' | 'CALLER', text: match[2] };
    })
    .filter((turn): turn is TranscriptTurn => turn !== null);
}

type TimelineItem =
  | {
      kind: 'call';
      id: string;
      createdAt: Date;
      direction: CallLogEntry['direction'];
      callerNumber: string;
      durationSeconds: number | null;
      outcome: string | null;
      aiHandled: boolean;
    }
  | {
      kind: 'sms';
      id: string;
      createdAt: Date;
      direction: SmsLogEntry['direction'];
      fromNumber: string;
      toNumber: string;
      body: string;
      aiHandled: boolean;
    };

function buildTimeline(lead: LeadDetail): TimelineItem[] {
  const items: TimelineItem[] = [
    ...lead.callLogs.map((call) => ({
      kind: 'call' as const,
      id: call.id,
      createdAt: call.createdAt,
      direction: call.direction,
      callerNumber: call.callerNumber,
      durationSeconds: call.durationSeconds,
      outcome: call.outcome,
      aiHandled: call.aiHandled,
    })),
    ...lead.smsLogs.map((sms) => ({
      kind: 'sms' as const,
      id: sms.id,
      createdAt: sms.createdAt,
      direction: sms.direction,
      fromNumber: sms.fromNumber,
      toNumber: sms.toNumber,
      body: sms.body,
      aiHandled: sms.aiHandled,
    })),
  ];
  return items.sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
  );
}

function Field({
  label,
  value,
  muted = false,
}: {
  label: string;
  value: string | null;
  muted?: boolean;
}) {
  return (
    <div>
      <p className="text-[11px] uppercase tracking-wide text-faint">{label}</p>
      <p
        className={
          muted
            ? 'mt-1 text-sm font-medium text-muted'
            : 'mt-1 text-sm font-semibold'
        }
      >
        {value ?? '—'}
      </p>
    </div>
  );
}

export default async function LeadDetailPage({ params }: PageProps) {
  const { orgSlug, leadId } = await params;
  const session = await resolveSessionOrganization(orgSlug);
  const repo = createLeadRepository();
  const lead = await repo.getLead(session.userId, session.organizationId, leadId);
  if (!lead) notFound();

  const transcript = parseTranscript(lead.aiTranscript);
  const timeline = buildTimeline(lead);

  const qualifyingQuestions = lead.qualifyingQuestions as {
    phase?: string;
    step?: number;
    turns?: Array<{ step?: number; summary?: string; urgency?: string }>;
    lastSummary?: string;
  };
  const turns = Array.isArray(qualifyingQuestions.turns)
    ? qualifyingQuestions.turns
    : [];

  const canCreateEstimate = hasPermission(session.role, 'estimates:write');
  const canSchedule = hasPermission(session.role, 'schedule:write');
  const canConvert =
    hasPermission(session.role, 'leads:write') &&
    hasPermission(session.role, 'customers:write');
  const canWrite = hasPermission(session.role, 'leads:write');

  return (
    <AppShell
      activeItem="Leads"
      title={lead.customerName ?? 'Lead'}
      orgSlug={session.organizationSlug}
      organizations={organizationOptions(session.organizations)}
      role={membershipRoleLabel(session.role)}
    >
      <Link
        href={`/app/${session.organizationSlug}/leads`}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" aria-hidden="true" />
        Back to leads
      </Link>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">
            {lead.customerName ?? 'Unknown caller'}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {lead.customerPhone ?? 'No phone'} · Received{' '}
            {formatListDate(lead.createdAt)} · {sourceLabel(lead.source)}
            {lead.callLogs[0]?.durationSeconds
              ? ` · ${formatDuration(lead.callLogs[0].durationSeconds)}`
              : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={urgencyBadgeVariant(lead.urgency)}>
            {urgencyLabel(lead.urgency)} urgency
          </Badge>
          <Badge variant={statusBadgeVariant(lead.status)}>
            {statusLabel(lead.status)}
          </Badge>
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_320px] lg:items-start">
        <div className="flex flex-col gap-5">
          {/* AI-extracted details */}
          <div className="rounded-[10px] border border-brand-soft bg-brand-soft p-4">
            <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-brand-dark">
              <Sparkles className="size-3.5" aria-hidden="true" />
              AI-extracted details
            </p>
            {lead.aiSummary ? (
              <p className="mt-2 text-sm leading-6 text-foreground">
                {lead.aiSummary}
              </p>
            ) : null}
            <dl className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field label="Name" value={lead.customerName} />
              <Field label="Service needed" value={lead.serviceType} />
              <Field label="Address" value={lead.customerAddress} muted />
              <Field
                label="Urgency"
                value={urgencyLabel(lead.urgency)}
              />
              <Field
                label="Service description"
                value={lead.serviceDescription}
                muted
              />
              <Field
                label="Best time"
                value={lead.preferredTimeWindow}
                muted
              />
            </dl>
          </div>

          {/* Qualifying Q&A */}
          <Card>
            <CardHeader>
              <div>
                <h2 className="text-sm font-bold">Qualifying Q&amp;A</h2>
                <p className="mt-1 text-xs text-muted">
                  {turns.length} turn{turns.length === 1 ? '' : 's'} captured
                  {qualifyingQuestions.phase
                    ? ` · ${String(qualifyingQuestions.phase).toLowerCase()}`
                    : ''}
                </p>
              </div>
            </CardHeader>
            <CardContent>
              {turns.length === 0 ? (
                <p className="text-sm text-muted">
                  No qualifying questions captured yet.
                </p>
              ) : (
                <ol className="space-y-3">
                  {turns.map((turn, index) => (
                    <li
                      key={index}
                      className="flex gap-3 rounded-lg border bg-background p-3"
                    >
                      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-soft text-[11px] font-bold text-brand-dark">
                        {turn.step ?? index + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm leading-6">
                          {turn.summary ?? 'No summary captured.'}
                        </p>
                        {turn.urgency ? (
                          <p className="mt-1 text-[11px] uppercase tracking-wide text-faint">
                            Urgency: {turn.urgency.toLowerCase()}
                          </p>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>

          {/* Transcript */}
          <Card>
            <CardHeader>
              <div>
                <h2 className="text-sm font-bold">Call transcript</h2>
                <p className="mt-1 text-xs text-muted">
                  {transcript.length} message{transcript.length === 1 ? '' : 's'}
                </p>
              </div>
            </CardHeader>
            <CardContent>
              {transcript.length === 0 ? (
                <p className="text-sm text-muted">
                  No transcript available for this lead.
                </p>
              ) : (
                <div className="flex flex-col gap-3.5">
                  {transcript.map((turn, index) => {
                    const isAi = turn.role === 'AI';
                    return (
                      <div
                        key={index}
                        className={
                          isAi
                            ? 'mr-auto max-w-[88%]'
                            : 'ml-auto max-w-[88%] flex-row-reverse'
                        }
                      >
                        <p
                          className={
                            isAi
                              ? 'text-[11px] font-bold text-brand-dark'
                              : 'text-right text-[11px] font-bold text-muted'
                          }
                        >
                          {isAi ? 'AI Assistant' : 'Customer'}
                        </p>
                        <div
                          className={
                            isAi
                              ? 'mt-1 rounded-[10px] bg-brand-soft p-2.5 text-sm leading-6'
                              : 'mt-1 rounded-[10px] border bg-background p-2.5 text-sm leading-6'
                          }
                        >
                          {turn.text}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Interaction timeline */}
          <Card>
            <CardHeader>
              <div>
                <h2 className="text-sm font-bold">Interaction timeline</h2>
                <p className="mt-1 text-xs text-muted">
                  {timeline.length} event{timeline.length === 1 ? '' : 's'}
                </p>
              </div>
            </CardHeader>
            <CardContent>
              {timeline.length === 0 ? (
                <p className="text-sm text-muted">No interactions recorded.</p>
              ) : (
                <ol className="relative space-y-4 border-l pl-5">
                  {timeline.map((item) => {
                    const isCall = item.kind === 'call';
                    const Icon = isCall ? PhoneCall : MessageSquare;
                    return (
                      <li key={`${item.kind}-${item.id}`} className="relative">
                        <span className="absolute -left-[1.625rem] grid size-7 place-items-center rounded-full border bg-panel text-muted">
                          <Icon className="size-3.5" aria-hidden="true" />
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold">
                            {isCall ? 'Phone call' : 'Text message'}
                          </p>
                          <Badge variant="neutral">
                            {item.direction.toLowerCase()}
                          </Badge>
                          {item.aiHandled ? (
                            <Badge variant="brand">AI</Badge>
                          ) : null}
                          <span className="ml-auto text-xs text-faint">
                            {formatDateTime(item.createdAt)}
                          </span>
                        </div>
                        {isCall ? (
                          <p className="mt-1 text-xs text-muted">
                            {item.callerNumber}
                            {item.durationSeconds
                              ? ` · ${formatDuration(item.durationSeconds)}`
                              : ''}
                            {item.outcome ? ` · ${item.outcome}` : ''}
                          </p>
                        ) : (
                          <p className="mt-1 text-xs text-muted">
                            {item.fromNumber} → {item.toNumber}
                          </p>
                        )}
                        {!isCall ? (
                          <p className="mt-1.5 rounded-lg border bg-background p-2.5 text-sm leading-6">
                            {item.body}
                          </p>
                        ) : null}
                      </li>
                    );
                  })}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>

        <aside className="flex flex-col gap-5 lg:sticky lg:top-24">
          <Card>
            <CardHeader>
              <div>
                <h2 className="text-sm font-bold">Actions</h2>
                <p className="mt-1 text-xs text-muted">
                  Move this lead forward or close it out.
                </p>
              </div>
            </CardHeader>
            <CardContent>
              <LeadActions
                leadId={lead.id}
                orgSlug={session.organizationSlug}
                status={lead.status}
                canCreateEstimate={canCreateEstimate}
                canSchedule={canSchedule}
                canConvert={canConvert}
                canWrite={canWrite}
              />
            </CardContent>
          </Card>

          {lead.estimate ? (
            <Card>
              <CardHeader>
                <div>
                  <h2 className="text-sm font-bold">Estimate</h2>
                </div>
              </CardHeader>
              <CardContent>
                <Link
                  href={`/app/${session.organizationSlug}/estimates/${lead.estimate.id}`}
                  className="flex items-center gap-3 rounded-lg border p-3 transition-colors hover:bg-background"
                >
                  <FileText className="size-4 text-muted" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">
                      {lead.estimate.title}
                    </p>
                    <p className="text-xs text-faint">
                      {lead.estimate.status.charAt(0) +
                        lead.estimate.status.slice(1).toLowerCase()}
                    </p>
                  </div>
                </Link>
              </CardContent>
            </Card>
          ) : null}

          {lead.notes ? (
            <Card>
              <CardHeader>
                <div>
                  <h2 className="text-sm font-bold">Notes</h2>
                </div>
              </CardHeader>
              <CardContent>
                <p className="whitespace-pre-line text-xs leading-5 text-muted">
                  {lead.notes}
                </p>
              </CardContent>
            </Card>
          ) : null}

          {lead.status === 'SPAM' ? (
            <p className="flex items-center gap-1.5 text-xs text-danger">
              <Ban className="size-3.5" aria-hidden="true" />
              Flagged as spam
            </p>
          ) : null}
          <p className="flex items-center gap-1.5 text-[11px] text-faint">
            <Clock className="size-3.5" aria-hidden="true" />
            Created {formatListDate(lead.createdAt)}
          </p>
        </aside>
      </div>
    </AppShell>
  );
}

'use client';

import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  Megaphone,
  Send,
  Star,
  Target,
  Users,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/components/ui/cn';
import type {
  CampaignStatus,
  CampaignType,
  CommunicationChannel,
  CommunicationType,
} from '@/generated/prisma/enums';

/** Template option shape (mirrors `CampaignTemplateOption` from the repository). */
type TemplateOption = {
  id: string;
  name: string;
  type: CommunicationType;
  channel: CommunicationChannel;
  subject: string | null;
  body: string;
};

type Recipient = {
  customerId: string;
  customerName: string;
  phone: string | null;
  email: string | null;
};

type FilterCriteria = {
  tags?: string[];
  serviceType?: string;
  lastJobAfter?: string;
  lastJobBefore?: string;
  excludeDoNotContact?: boolean;
};

type CampaignWizardProps = {
  orgSlug: string;
  templates: TemplateOption[];
};

const CAMPAIGN_TYPE_TO_COMM_TYPE: Record<CampaignType, CommunicationType> = {
  REVIEW_REQUEST: 'REVIEW_REQUEST',
  SEASONAL_MAINTENANCE: 'SEASONAL_MAINTENANCE',
  RE_ENGAGEMENT: 'RE_ENGAGEMENT',
  CUSTOM: 'MANUAL',
};

const TYPE_OPTIONS: ReadonlyArray<{
  value: CampaignType;
  label: string;
  description: string;
}> = [
  {
    value: 'REVIEW_REQUEST',
    label: 'Review request',
    description: 'Ask recent customers for a review after their visit.',
  },
  {
    value: 'SEASONAL_MAINTENANCE',
    label: 'Seasonal maintenance',
    description: 'Promote tune-ups and seasonal service offers.',
  },
  {
    value: 'RE_ENGAGEMENT',
    label: 'Re-engagement',
    description: 'Win back customers you haven’t seen in a while.',
  },
  {
    value: 'CUSTOM',
    label: 'Custom message',
    description: 'Send a custom message to a targeted audience.',
  },
];

const CHANNEL_LABEL: Record<CommunicationChannel, string> = {
  SMS: 'SMS',
  EMAIL: 'Email',
  VOICE: 'Voice',
};

const STEPS = ['Setup', 'Template', 'Audience', 'Preview', 'Schedule'] as const;

function toLocalDatetime(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export function CampaignWizard({ orgSlug, templates }: CampaignWizardProps) {
  const router = useRouter();
  const { notify } = useToast();

  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [type, setType] = useState<CampaignType | null>(null);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [tags, setTags] = useState('');
  const [serviceType, setServiceType] = useState('');
  const [lastJobAfter, setLastJobAfter] = useState('');
  const [lastJobBefore, setLastJobBefore] = useState('');
  const [excludeDoNotContact, setExcludeDoNotContact] = useState(true);
  const [scheduleDate, setScheduleDate] = useState('');

  const [preview, setPreview] = useState<{ total: number; recipients: Recipient[] } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const visibleTemplates = type
    ? templates.filter((template) => template.type === CAMPAIGN_TYPE_TO_COMM_TYPE[type])
    : [];

  function reset() {
    setStep(0);
    setName('');
    setType(null);
    setTemplateId(null);
    setTags('');
    setServiceType('');
    setLastJobAfter('');
    setLastJobBefore('');
    setExcludeDoNotContact(true);
    setScheduleDate('');
    setPreview(null);
    setPreviewError(null);
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) reset();
  }

  function buildFilter(): FilterCriteria {
    const filter: FilterCriteria = { excludeDoNotContact };
    const parsedTags = tags
      .split(',')
      .map((tag) => tag.trim())
      .filter((tag) => tag.length > 0);
    if (parsedTags.length > 0) filter.tags = parsedTags;
    if (serviceType.trim()) filter.serviceType = serviceType.trim();
    if (lastJobAfter) filter.lastJobAfter = lastJobAfter;
    if (lastJobBefore) filter.lastJobBefore = lastJobBefore;
    return filter;
  }

  async function loadPreview() {
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const params = new URLSearchParams({ previewRecipients: '1' });
      const filter = buildFilter();
      if (filter.tags && filter.tags.length > 0) params.set('tags', filter.tags.join(','));
      if (filter.serviceType) params.set('serviceType', filter.serviceType);
      if (filter.lastJobAfter) params.set('lastJobAfter', filter.lastJobAfter);
      if (filter.lastJobBefore) params.set('lastJobBefore', filter.lastJobBefore);
      if (filter.excludeDoNotContact === false) params.set('excludeDoNotContact', 'false');
      const response = await fetch(`/api/orgs/${orgSlug}/campaigns?${params.toString()}`);
      const json = (await response.json()) as {
        ok: boolean;
        total?: number;
        recipients?: Recipient[];
        message?: string;
      };
      if (!json.ok) throw new Error(json.message ?? 'Failed to preview recipients.');
      setPreview({ total: json.total ?? 0, recipients: json.recipients ?? [] });
    } catch (error) {
      setPreviewError(error instanceof Error ? error.message : 'Failed to preview recipients.');
    } finally {
      setPreviewLoading(false);
    }
  }

  useEffect(() => {
    if (open && step === 3) void loadPreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, step]);

  const canAdvance = step === 0 ? Boolean(name.trim() && type) : true;

  async function submit(mode: 'send' | 'schedule' | 'draft') {
    if (!type || !name.trim()) return;
    let scheduledAt: string | null = null;
    let status: CampaignStatus;
    if (mode === 'send') {
      scheduledAt = new Date().toISOString();
      status = 'SCHEDULED';
    } else if (mode === 'schedule') {
      if (!scheduleDate) {
        notify('Pick a date and time to schedule the campaign.', 'danger');
        return;
      }
      scheduledAt = new Date(scheduleDate).toISOString();
      status = 'SCHEDULED';
    } else {
      status = 'DRAFT';
    }

    setSubmitting(true);
    try {
      const response = await fetch(`/api/orgs/${orgSlug}/campaigns`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type,
          name: name.trim(),
          templateId: templateId ?? null,
          filterCriteria: buildFilter(),
          scheduledAt,
          status,
        }),
      });
      const json = (await response.json()) as { ok: boolean; message?: string };
      if (!json.ok) throw new Error(json.message ?? 'Failed to create campaign.');
      notify(
        mode === 'draft'
          ? 'Campaign saved as draft.'
          : mode === 'schedule'
            ? 'Campaign scheduled.'
            : 'Campaign created.',
      );
      handleOpenChange(false);
      router.refresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to create campaign.', 'danger');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="primary" size="sm">
          <Megaphone className="size-4" aria-hidden="true" />
          New campaign
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl w-[calc(100%-2rem)] max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-3 border-b pb-3">
          <div>
            <DialogTitle className="text-base font-bold">New campaign</DialogTitle>
            <p className="mt-0.5 text-xs text-muted">
              Step {step + 1} of {STEPS.length} · {STEPS[step]}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 pt-3">
          {STEPS.map((label, index) => {
            const complete = index < step;
            const current = index === step;
            return (
              <span
                key={label}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold',
                  current
                    ? 'bg-brand-soft text-brand-dark'
                    : complete
                      ? 'bg-success-soft text-success'
                      : 'bg-background text-faint',
                )}
              >
                {complete ? (
                  <Check className="size-3" aria-hidden="true" />
                ) : (
                  <span className="tabular-nums">{index + 1}</span>
                )}
                {label}
              </span>
            );
          })}
        </div>

        <div className="pt-4">
          {step === 0 ? (
            <Field label="Campaign name">
              <Input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="e.g. Fall tune-up outreach"
                maxLength={120}
                aria-label="Campaign name"
              />
            </Field>
          ) : null}

          {step === 0 ? (
            <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
              {TYPE_OPTIONS.map((option) => {
                const selected = type === option.value;
                const Icon =
                  option.value === 'REVIEW_REQUEST' ? Star : option.value === 'CUSTOM' ? Send : Target;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      setType(option.value);
                      setTemplateId(null);
                    }}
                    className={cn(
                      'flex items-start gap-3 rounded-lg border p-3 text-left transition-colors',
                      selected ? 'border-brand bg-brand-soft' : 'hover:border-brand',
                    )}
                    aria-pressed={selected}
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{option.label}</span>
                      <span className="mt-0.5 block text-xs text-muted">{option.description}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}

          {step === 1 ? (
            <div className="space-y-2">
              <TemplateChoice
                selected={templateId === null}
                onSelect={() => setTemplateId(null)}
                name="Default template"
                channelLabel="SMS"
                body="Uses the built-in message for this campaign type."
              />
              {visibleTemplates.length === 0 ? (
                <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted">
                  No saved templates for this campaign type. The default message will be used.
                </p>
              ) : (
                visibleTemplates.map((template) => (
                  <TemplateChoice
                    key={template.id}
                    selected={templateId === template.id}
                    onSelect={() => setTemplateId(template.id)}
                    name={template.name}
                    channelLabel={CHANNEL_LABEL[template.channel]}
                    body={template.body}
                  />
                ))
              )}
            </div>
          ) : null}

          {step === 2 ? (
            <div className="space-y-4">
              <Field label="Tags" hint="Match customers tagged with any of these (comma separated)">
                <Input
                  value={tags}
                  onChange={(event) => setTags(event.target.value)}
                  placeholder="vip, seasonal, newsletter"
                />
              </Field>
              <Field label="Service type" hint="Match customers with a job of this service type">
                <Input
                  value={serviceType}
                  onChange={(event) => setServiceType(event.target.value)}
                  placeholder="AC tune-up"
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Last job after">
                  <Input
                    type="date"
                    value={lastJobAfter}
                    onChange={(event) => setLastJobAfter(event.target.value)}
                  />
                </Field>
                <Field label="Last job before">
                  <Input
                    type="date"
                    value={lastJobBefore}
                    onChange={(event) => setLastJobBefore(event.target.value)}
                  />
                </Field>
              </div>
              <label className="flex items-center gap-2 text-sm text-muted">
                <input
                  type="checkbox"
                  checked={excludeDoNotContact}
                  onChange={(event) => setExcludeDoNotContact(event.target.checked)}
                  className="size-4 rounded border"
                />
                Exclude do-not-contact customers
              </label>
            </div>
          ) : null}

          {step === 3 ? (
            <div>
              {previewLoading ? (
                <p className="py-10 text-center text-sm text-muted">Counting recipients…</p>
              ) : previewError ? (
                <p className="py-10 text-center text-sm text-danger">{previewError}</p>
              ) : preview ? (
                <>
                  <div className="flex items-center gap-2 text-sm">
                    <Users className="size-4 text-brand" aria-hidden="true" />
                    <span className="font-semibold">{preview.total}</span>
                    <span className="text-muted">
                      recipient{preview.total === 1 ? '' : 's'} match this audience
                    </span>
                  </div>
                  {preview.total === 0 ? (
                    <p className="mt-3 rounded-lg border border-dashed p-4 text-center text-xs text-muted">
                      No customers match these filters. Broaden your audience to send to more people.
                    </p>
                  ) : (
                    <ul className="mt-3 divide-y rounded-lg border">
                      {preview.recipients.map((recipient) => (
                        <li
                          key={recipient.customerId}
                          className="flex items-center justify-between gap-3 px-3 py-2"
                        >
                          <span className="truncate text-sm font-medium">
                            {recipient.customerName}
                          </span>
                          <span className="shrink-0 text-xs text-faint">
                            {recipient.phone ?? recipient.email ?? 'No contact info'}
                          </span>
                        </li>
                      ))}
                      {preview.total > preview.recipients.length ? (
                        <li className="px-3 py-2 text-center text-xs text-faint">
                          +{preview.total - preview.recipients.length} more
                        </li>
                      ) : null}
                    </ul>
                  )}
                </>
              ) : null}
            </div>
          ) : null}

          {step === 4 ? (
            <div className="space-y-4">
              <Field label="Schedule for (optional)" hint="Leave blank to save as a draft">
                <Input
                  type="datetime-local"
                  value={scheduleDate}
                  min={toLocalDatetime(new Date())}
                  onChange={(event) => setScheduleDate(event.target.value)}
                />
              </Field>
              <div className="rounded-lg bg-background p-3 text-xs text-muted">
                <p className="font-semibold text-foreground">Audience summary</p>
                <p className="mt-1">
                  {preview?.total ?? 0} recipient{(preview?.total ?? 0) === 1 ? '' : 's'} ·{' '}
                  {type ? TYPE_OPTIONS.find((option) => option.value === type)?.label : '—'}
                  {templateId ? ' · custom template' : ' · default template'}
                </p>
              </div>
            </div>
          ) : null}
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 border-t pt-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setStep((current) => Math.max(0, current - 1))}
            disabled={step === 0}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back
          </Button>

          {step < 4 ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setStep((current) => Math.min(4, current + 1))}
              disabled={!canAdvance}
            >
              Next
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={submitting}
                onClick={() => void submit('draft')}
              >
                Save draft
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={submitting || !scheduleDate}
                onClick={() => void submit('schedule')}
              >
                <Calendar className="size-4" aria-hidden="true" />
                Schedule
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={submitting}
                onClick={() => void submit('send')}
              >
                <Send className="size-4" aria-hidden="true" />
                Send now
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="block text-xs font-semibold text-muted">{label}</span>
      {hint ? <span className="mt-0.5 block text-[11px] text-faint">{hint}</span> : null}
      <span className="mt-1.5 block">{children}</span>
    </label>
  );
}

function TemplateChoice({
  selected,
  onSelect,
  name,
  channelLabel,
  body,
}: {
  selected: boolean;
  onSelect: () => void;
  name: string;
  channelLabel: string;
  body: string;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        'flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors',
        selected ? 'border-brand bg-brand-soft' : 'hover:border-brand',
      )}
    >
      <span
        className={cn(
          'mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border',
          selected ? 'border-brand bg-brand' : 'border-line',
        )}
      >
        {selected ? <Check className="size-3 text-white" aria-hidden="true" /> : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="text-sm font-semibold">{name}</span>
          <Badge variant="neutral">{channelLabel}</Badge>
        </span>
        <span className="mt-1 block text-xs text-muted">{body}</span>
      </span>
    </button>
  );
}

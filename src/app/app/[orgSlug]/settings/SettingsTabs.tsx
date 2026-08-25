'use client';

import { Check, Plus, X } from 'lucide-react';
import { useState, useTransition, type FormEvent, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { cn } from '@/components/ui/cn';
import { useToast } from '@/components/ui/toast';

import type { SettingsView } from '@/server/db/settings-repository';
import type { MemberOption } from '@/server/db/team-repository';

const FIELD_CLASS =
  'min-h-9 w-full rounded-lg border bg-panel px-3 text-sm text-foreground placeholder:text-faint focus:outline-none focus-visible:outline-2 focus-visible:outline-brand';

const TABS = [
  { id: 'company', label: 'Company' },
  { id: 'services', label: 'Services' },
  { id: 'voice', label: 'Voice AI' },
  { id: 'estimates', label: 'Estimates' },
  { id: 'sms', label: 'SMS' },
  { id: 'email', label: 'Email' },
  { id: 'brand', label: 'Brand' },
] as const;

type TabId = (typeof TABS)[number]['id'];

const SERVICE_OPTIONS = ['HVAC', 'Plumbing', 'Electrical', 'Roofing', 'General'];

type SettingsTabsProps = {
  orgSlug: string;
  settings: SettingsView;
  members: MemberOption[];
  canWrite: boolean;
};

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return '{}';
  }
}

export function SettingsTabs({ orgSlug, settings, members, canWrite }: SettingsTabsProps) {
  const { notify } = useToast();
  const [activeTab, setActiveTab] = useState<TabId>('company');
  const [values, setValues] = useState<SettingsView>(settings);
  const [businessHoursText, setBusinessHoursText] = useState(() =>
    safeStringify(settings.businessHours),
  );
  const [serviceInput, setServiceInput] = useState('');
  const [keywordInput, setKeywordInput] = useState('');
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function update(patch: Partial<SettingsView>) {
    setValues((prev) => ({ ...prev, ...patch }));
  }

  function addService(value: string) {
    const next = value.trim();
    if (next && !values.serviceTypes.includes(next)) {
      update({ serviceTypes: [...values.serviceTypes, next] });
    }
  }

  function removeService(value: string) {
    update({ serviceTypes: values.serviceTypes.filter((item) => item !== value) });
  }

  function addKeyword() {
    const next = keywordInput.trim();
    if (next && !values.emergencyKeywords.includes(next)) {
      update({ emergencyKeywords: [...values.emergencyKeywords, next] });
    }
    setKeywordInput('');
  }

  function removeKeyword(value: string) {
    update({ emergencyKeywords: values.emergencyKeywords.filter((item) => item !== value) });
  }

  function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    let businessHours: Record<string, unknown> = {};
    if (businessHoursText.trim()) {
      try {
        const parsed = JSON.parse(businessHoursText) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('not an object');
        }
        businessHours = parsed as Record<string, unknown>;
      } catch {
        setError('Business hours must be a valid JSON object.');
        return;
      }
    }

    const payload: SettingsView = {
      ...values,
      businessHours,
      logoUrl: values.logoUrl?.trim() || null,
      voiceAiSystemPrompt: values.voiceAiSystemPrompt?.trim() || null,
      onCallTechMembershipId: values.onCallTechMembershipId || null,
      smsAutoReplyMessage: values.smsAutoReplyMessage?.trim() || null,
      fromPhone: values.fromPhone?.trim() || null,
      fromEmail: values.fromEmail?.trim() || null,
      brandVoice: values.brandVoice?.trim() || null,
    };

    startTransition(async () => {
      const response = await fetch(`/api/orgs/${orgSlug}/settings`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (response.ok) {
        notify('Settings saved.');
      } else {
        const data = (await response.json().catch(() => null)) as { message?: string } | null;
        const message = data?.message ?? 'Unable to save settings.';
        setError(message);
        notify(message, 'danger');
      }
    });
  }

  const readOnly = !canWrite;

  return (
    <form onSubmit={handleSave} className="mt-5 flex flex-col gap-5">
      {/* Tab navigation */}
      <div
        role="tablist"
        aria-label="Settings sections"
        className="flex flex-wrap gap-1 rounded-lg border bg-panel p-1"
      >
        {TABS.map((tab) => {
          const active = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'rounded-md px-3 py-1.5 text-sm font-semibold transition-colors',
                active
                  ? 'bg-brand text-white'
                  : 'text-muted hover:bg-background hover:text-foreground',
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'company' ? (
        <Section
          title="Company"
          description="Branding and operating timezone used across estimates and notifications."
        >
          <Grid>
            <Field label="Company name" htmlFor="settings-company-name">
              <input
                id="settings-company-name"
                className={FIELD_CLASS}
                value={values.companyName}
                onChange={(event) => update({ companyName: event.target.value })}
                disabled={pending || readOnly}
              />
            </Field>
            <Field label="Logo URL" htmlFor="settings-logo-url">
              <input
                id="settings-logo-url"
                className={FIELD_CLASS}
                placeholder="https://…/logo.png"
                value={values.logoUrl ?? ''}
                onChange={(event) => update({ logoUrl: event.target.value })}
                disabled={pending || readOnly}
              />
            </Field>
          </Grid>
          <Field label="Timezone" htmlFor="settings-timezone">
            <input
              id="settings-timezone"
              className={FIELD_CLASS}
              placeholder="America/Chicago"
              value={values.timezone}
              onChange={(event) => update({ timezone: event.target.value })}
              disabled={pending || readOnly}
            />
          </Field>
          <Field
            label="Business hours"
            htmlFor="settings-business-hours"
            hint="JSON object, e.g. { &quot;mon&quot;: { &quot;start&quot;: &quot;08:00&quot;, &quot;end&quot;: &quot;17:00&quot; } }"
          >
            <textarea
              id="settings-business-hours"
              className={cn(FIELD_CLASS, 'min-h-28 resize-y py-2 font-mono')}
              value={businessHoursText}
              onChange={(event) => setBusinessHoursText(event.target.value)}
              disabled={pending || readOnly}
            />
          </Field>
        </Section>
      ) : null}

      {activeTab === 'services' ? (
        <Section
          title="Services"
          description="The service types you offer, surfaced on leads and estimates."
        >
          <div className="flex flex-wrap gap-1.5">
            {SERVICE_OPTIONS.map((option) => {
              const selected = values.serviceTypes.includes(option);
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => (selected ? removeService(option) : addService(option))}
                  disabled={pending || readOnly}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition-colors',
                    selected
                      ? 'bg-brand text-white'
                      : 'border bg-background text-muted hover:text-foreground',
                  )}
                  aria-pressed={selected}
                >
                  {selected ? <Check className="size-3" aria-hidden="true" /> : null}
                  {option}
                </button>
              );
            })}
          </div>
          <div>
            <Field label="Add a custom service type" htmlFor="settings-service-input">
              <div className="flex gap-2">
                <input
                  id="settings-service-input"
                  className={FIELD_CLASS}
                  value={serviceInput}
                  onChange={(event) => setServiceInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ',') {
                      event.preventDefault();
                      addService(serviceInput);
                      setServiceInput('');
                    }
                  }}
                  placeholder="e.g. Appliance Repair"
                  disabled={pending || readOnly}
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    addService(serviceInput);
                    setServiceInput('');
                  }}
                  disabled={pending || readOnly || serviceInput.trim().length === 0}
                >
                  <Plus className="size-4" aria-hidden="true" />
                  Add
                </Button>
              </div>
            </Field>
            {values.serviceTypes.length > 0 ? (
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {values.serviceTypes.map((service) => (
                  <li
                    key={service}
                    className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-dark"
                  >
                    {service}
                    {!readOnly ? (
                      <button
                        type="button"
                        onClick={() => removeService(service)}
                        className="rounded-full hover:text-brand"
                        aria-label={`Remove ${service}`}
                      >
                        <X className="size-3" aria-hidden="true" />
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-xs text-faint">No service types selected yet.</p>
            )}
          </div>
        </Section>
      ) : null}

      {activeTab === 'voice' ? (
        <Section
          title="Voice AI"
          description="How the AI receptionist answers calls and escalates emergencies."
        >
          <Toggle
            id="settings-voice-enabled"
            label="Voice AI enabled"
            checked={values.voiceAiEnabled}
            onChange={(checked) => update({ voiceAiEnabled: checked })}
            disabled={pending || readOnly}
          />
          <Grid>
            <Field label="Provider" htmlFor="settings-voice-provider">
              <input
                id="settings-voice-provider"
                className={FIELD_CLASS}
                value={values.voiceAiProvider}
                onChange={(event) => update({ voiceAiProvider: event.target.value })}
                disabled={pending || readOnly}
              />
            </Field>
            <Field label="Model" htmlFor="settings-voice-model">
              <input
                id="settings-voice-model"
                className={FIELD_CLASS}
                value={values.voiceAiModel}
                onChange={(event) => update({ voiceAiModel: event.target.value })}
                disabled={pending || readOnly}
              />
            </Field>
          </Grid>
          <Field label="System prompt" htmlFor="settings-voice-prompt">
            <textarea
              id="settings-voice-prompt"
              className={cn(FIELD_CLASS, 'min-h-28 resize-y py-2')}
              placeholder="You are the friendly after-hours receptionist for…"
              value={values.voiceAiSystemPrompt ?? ''}
              onChange={(event) => update({ voiceAiSystemPrompt: event.target.value })}
              disabled={pending || readOnly}
            />
          </Field>
          <Field label="Emergency keywords" htmlFor="settings-keyword-input">
            <div className="flex gap-2">
              <input
                id="settings-keyword-input"
                className={FIELD_CLASS}
                value={keywordInput}
                onChange={(event) => setKeywordInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ',') {
                    event.preventDefault();
                    addKeyword();
                  }
                }}
                placeholder="Type a keyword and press Enter"
                disabled={pending || readOnly}
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={addKeyword}
                disabled={pending || readOnly || keywordInput.trim().length === 0}
              >
                <Plus className="size-4" aria-hidden="true" />
                Add
              </Button>
            </div>
            {values.emergencyKeywords.length > 0 ? (
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {values.emergencyKeywords.map((keyword) => (
                  <li
                    key={keyword}
                    className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger"
                  >
                    {keyword}
                    {!readOnly ? (
                      <button
                        type="button"
                        onClick={() => removeKeyword(keyword)}
                        className="rounded-full hover:opacity-70"
                        aria-label={`Remove ${keyword}`}
                      >
                        <X className="size-3" aria-hidden="true" />
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-xs text-faint">No emergency keywords set.</p>
            )}
          </Field>
          <Field label="On-call technician" htmlFor="settings-on-call-tech">
            <select
              id="settings-on-call-tech"
              className={FIELD_CLASS}
              value={values.onCallTechMembershipId ?? ''}
              onChange={(event) => update({ onCallTechMembershipId: event.target.value || null })}
              disabled={pending || readOnly}
            >
              <option value="">No on-call member</option>
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.label}
                </option>
              ))}
            </select>
          </Field>
        </Section>
      ) : null}

      {activeTab === 'estimates' ? (
        <Section
          title="Estimates"
          description="Defaults applied to new estimates generated from jobs."
        >
          <Grid cols={2}>
            <Field label="Default labor rate ($/hr)" htmlFor="settings-labor-rate">
              <input
                id="settings-labor-rate"
                type="number"
                min={0}
                step="0.01"
                className={FIELD_CLASS}
                value={values.defaultLaborRate}
                onChange={(event) => update({ defaultLaborRate: Number(event.target.value || 0) })}
                disabled={pending || readOnly}
              />
            </Field>
            <Field label="Markup %" htmlFor="settings-markup">
              <input
                id="settings-markup"
                type="number"
                min={0}
                step="0.01"
                className={FIELD_CLASS}
                value={values.defaultMarkupPercent}
                onChange={(event) =>
                  update({ defaultMarkupPercent: Number(event.target.value || 0) })
                }
                disabled={pending || readOnly}
              />
            </Field>
            <Field label="Tax rate %" htmlFor="settings-tax-rate">
              <input
                id="settings-tax-rate"
                type="number"
                min={0}
                step="0.01"
                className={FIELD_CLASS}
                value={values.defaultTaxRate}
                onChange={(event) => update({ defaultTaxRate: Number(event.target.value || 0) })}
                disabled={pending || readOnly}
              />
            </Field>
            <Field label="Validity (days)" htmlFor="settings-validity">
              <input
                id="settings-validity"
                type="number"
                min={1}
                step={1}
                className={FIELD_CLASS}
                value={values.estimateValidityDays}
                onChange={(event) =>
                  update({ estimateValidityDays: Number(event.target.value || 1) })
                }
                disabled={pending || readOnly}
              />
            </Field>
          </Grid>
        </Section>
      ) : null}

      {activeTab === 'sms' ? (
        <Section title="SMS" description="Auto-reply behavior for inbound customer texts.">
          <Toggle
            id="settings-sms-enabled"
            label="Auto-reply enabled"
            checked={values.smsAutoReplyEnabled}
            onChange={(checked) => update({ smsAutoReplyEnabled: checked })}
            disabled={pending || readOnly}
          />
          <Field label="Auto-reply message" htmlFor="settings-sms-message">
            <textarea
              id="settings-sms-message"
              className={cn(FIELD_CLASS, 'min-h-24 resize-y py-2')}
              placeholder="Thanks for reaching out! We will get back to you shortly."
              value={values.smsAutoReplyMessage ?? ''}
              onChange={(event) => update({ smsAutoReplyMessage: event.target.value })}
              disabled={pending || readOnly}
            />
          </Field>
          <Field label="From phone number" htmlFor="settings-from-phone">
            <input
              id="settings-from-phone"
              type="tel"
              className={FIELD_CLASS}
              placeholder="+15551234567"
              value={values.fromPhone ?? ''}
              onChange={(event) => update({ fromPhone: event.target.value })}
              disabled={pending || readOnly}
            />
          </Field>
        </Section>
      ) : null}

      {activeTab === 'email' ? (
        <Section title="Email" description="Sender identity for estimates and notifications.">
          <Grid>
            <Field label="From email" htmlFor="settings-from-email">
              <input
                id="settings-from-email"
                type="email"
                className={FIELD_CLASS}
                placeholder="dispatch@yourcompany.com"
                value={values.fromEmail ?? ''}
                onChange={(event) => update({ fromEmail: event.target.value })}
                disabled={pending || readOnly}
              />
            </Field>
            <Field label="Provider" htmlFor="settings-email-provider">
              <input
                id="settings-email-provider"
                className={FIELD_CLASS}
                value={values.emailProvider}
                onChange={(event) => update({ emailProvider: event.target.value })}
                disabled={pending || readOnly}
              />
            </Field>
          </Grid>
        </Section>
      ) : null}

      {activeTab === 'brand' ? (
        <Section
          title="Brand"
          description="Voice guidelines the AI uses to match your tone in replies and drafts."
        >
          <Field label="Brand voice guidelines" htmlFor="settings-brand-voice">
            <textarea
              id="settings-brand-voice"
              className={cn(FIELD_CLASS, 'min-h-40 resize-y py-2')}
              placeholder="Friendly and reassuring, never pushy. Use plain language. Always confirm next steps…"
              value={values.brandVoice ?? ''}
              onChange={(event) => update({ brandVoice: event.target.value })}
              disabled={pending || readOnly}
            />
          </Field>
        </Section>
      ) : null}

      {error ? (
        <p className="text-sm font-medium text-danger" role="alert">
          {error}
        </p>
      ) : null}

      {canWrite ? (
        <div className="flex items-center justify-end">
          <Button type="submit" variant="primary" disabled={pending}>
            {pending ? 'Saving…' : 'Save changes'}
          </Button>
        </div>
      ) : null}
    </form>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-[10px] border bg-panel p-5 shadow-sm">
      <div className="mb-4">
        <h2 className="text-sm font-bold">{title}</h2>
        <p className="mt-1 text-xs text-muted">{description}</p>
      </div>
      <div className="flex flex-col gap-4">{children}</div>
    </section>
  );
}

function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="text-xs font-semibold text-muted">
        {label}
      </label>
      <div className="mt-1">{children}</div>
      {hint ? <p className="mt-1 text-xs text-faint">{hint}</p> : null}
    </div>
  );
}

function Grid({ children, cols = 2 }: { children: ReactNode; cols?: 1 | 2 }) {
  return (
    <div className={cn('grid gap-4', cols === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-1')}>
      {children}
    </div>
  );
}

function Toggle({
  id,
  label,
  checked,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label
      htmlFor={id}
      className="inline-flex w-fit cursor-pointer items-center gap-2 text-xs font-semibold text-muted"
    >
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        disabled={disabled}
        className="size-4"
      />
      {label}
    </label>
  );
}

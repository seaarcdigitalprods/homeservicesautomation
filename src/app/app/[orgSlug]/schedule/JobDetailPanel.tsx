'use client';

import {
  CheckCircle2,
  FileText,
  MapPin,
  Navigation,
  Phone,
  Truck,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition, type FormEvent } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/components/ui/cn';
import { useToast } from '@/components/ui/toast';
import type { ScheduleJob } from '@/server/db/job-repository';
import type { TechnicianSummary } from '@/server/db/technician-repository';
import type { JobStatus } from '@/generated/prisma/enums';

import {
  assignTechnicianAction,
  rescheduleJobAction,
  updateJobNotesAction,
  updateJobStatusAction,
} from './actions';
import { setTechnicianStatusAction } from '../technicians/actions';
import {
  formatJobScheduleLabel,
  jobDurationMinutes,
  jobStatusBadgeVariant,
  jobStatusLabel,
} from './schedule-helpers';

const FIELD_CLASS =
  'min-h-9 w-full rounded-lg border bg-panel px-3 text-sm text-foreground placeholder:text-faint focus:outline-none focus-visible:outline-2 focus-visible:outline-brand';

type JobDetailPanelProps = {
  job: ScheduleJob | null;
  technicians: readonly TechnicianSummary[];
  orgSlug: string;
  canEdit: boolean;
  canDispatch: boolean;
  onClose: () => void;
};

const TERMINAL_STATUSES: ReadonlySet<JobStatus> = new Set([
  'COMPLETED',
  'INVOICED',
  'CANCELLED',
]);

function toDateLocal(value: string): string {
  const d = new Date(value);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toTimeLocal(value: string): string {
  const d = new Date(value);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function JobDetailPanel({
  job,
  technicians,
  orgSlug,
  canEdit,
  canDispatch,
  onClose,
}: JobDetailPanelProps) {
  const open = !!job;
  return (
    <>
      <div
        className={cn(
          'fixed inset-0 z-40 bg-navigation/40 transition-opacity',
          open ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className={cn(
          'fixed right-0 top-0 z-50 flex h-full w-[calc(100%-1.5rem)] max-w-sm flex-col border-l bg-panel shadow-xl transition-transform duration-200',
          open ? 'translate-x-0' : 'translate-x-full',
        )}
        aria-label="Job detail"
        aria-hidden={!open}
      >
        {job ? (
          <JobDetailForm
            key={job.id}
            job={job}
            technicians={technicians}
            orgSlug={orgSlug}
            canEdit={canEdit}
            canDispatch={canDispatch}
            onClose={onClose}
          />
        ) : null}
      </aside>
    </>
  );
}

type JobDetailFormProps = {
  job: ScheduleJob;
  technicians: readonly TechnicianSummary[];
  orgSlug: string;
  canEdit: boolean;
  canDispatch: boolean;
  onClose: () => void;
};

function JobDetailForm({
  job,
  technicians,
  orgSlug,
  canEdit,
  canDispatch,
  onClose,
}: JobDetailFormProps) {
  const router = useRouter();
  const { notify } = useToast();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [dateStr, setDateStr] = useState(job.scheduledStart ? toDateLocal(job.scheduledStart) : '');
  const [startTime, setStartTime] = useState(
    job.scheduledStart ? toTimeLocal(job.scheduledStart) : '',
  );
  const [endTime, setEndTime] = useState(job.scheduledEnd ? toTimeLocal(job.scheduledEnd) : '');
  const [notes, setNotes] = useState(job.notes ?? '');

  const terminal = TERMINAL_STATUSES.has(job.status);
  const duration = jobDurationMinutes(job.scheduledStart, job.scheduledEnd, job.estimatedDurationMinutes);

  function run(
    action: () => Promise<{ ok: boolean; error?: string }>,
    successMessage?: string,
  ) {
    setError(null);
    startTransition(async () => {
      const res = await action();
      if (res.ok) {
        if (successMessage) notify(successMessage);
        router.refresh();
      } else {
        setError(res.error ?? 'Something went wrong.');
        notify(res.error ?? 'Something went wrong.', 'danger');
      }
    });
  }

  function handleScheduleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dateStr || !startTime) {
      setError('A date and start time are required.');
      return;
    }
    const start = new Date(`${dateStr}T${startTime}:00`);
    let end: Date | null = null;
    if (endTime) {
      end = new Date(`${dateStr}T${endTime}:00`);
    } else if (duration && duration > 0) {
      end = new Date(start.getTime() + duration * 60_000);
    }
    run(
      () =>
        rescheduleJobAction(job.id, start.toISOString(), end ? end.toISOString() : null),
      'Schedule updated.',
    );
  }

  function handleTechnicianChange(value: string) {
    run(
      () => assignTechnicianAction(job.id, value || null),
      value ? 'Technician assigned.' : 'Technician unassigned.',
    );
  }

  function handleEnRoute() {
    startTransition(async () => {
      setError(null);
      const results = await Promise.all([
        job.technicianId ? setTechnicianStatusAction(job.technicianId, 'EN_ROUTE') : { ok: true },
        updateJobStatusAction(job.id, 'IN_PROGRESS'),
      ]);
      const failed = results.find(
        (res): res is { ok: false; error: string } => !res.ok,
      );
      if (failed) {
        setError(failed.error);
        notify(failed.error, 'danger');
      } else {
        notify('Marked en route.');
        router.refresh();
      }
    });
  }

  function handleOnSite() {
    startTransition(async () => {
      setError(null);
      const results = await Promise.all([
        job.technicianId ? setTechnicianStatusAction(job.technicianId, 'ON_SITE') : { ok: true },
        updateJobStatusAction(job.id, 'IN_PROGRESS'),
      ]);
      const failed = results.find(
        (res): res is { ok: false; error: string } => !res.ok,
      );
      if (failed) {
        setError(failed.error);
        notify(failed.error, 'danger');
      } else {
        notify('Marked on site.');
        router.refresh();
      }
    });
  }

  function handleComplete() {
    startTransition(async () => {
      setError(null);
      const results = await Promise.all([
        updateJobStatusAction(job.id, 'COMPLETED'),
        job.technicianId ? setTechnicianStatusAction(job.technicianId, 'AVAILABLE') : { ok: true },
      ]);
      const failed = results.find(
        (res): res is { ok: false; error: string } => !res.ok,
      );
      if (failed) {
        setError(failed.error);
        notify(failed.error, 'danger');
      } else {
        notify('Job completed.');
        router.refresh();
      }
    });
  }

  function handleNotesSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    run(() => updateJobNotesAction(job.id, notes), 'Notes saved.');
  }

  const canDispatchTech = canDispatch && !!job.technicianId && !terminal;

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <div className="flex items-start justify-between gap-2 border-b p-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-base font-bold">
              {job.serviceType ?? job.title}
            </h2>
            <Badge variant={job.priority >= 5 ? 'danger' : 'neutral'}>
              {job.priority >= 5 ? 'Urgent' : 'Job'}
            </Badge>
          </div>
          <p className="mt-1 text-[13px] text-muted">
            {formatJobScheduleLabel(job.scheduledStart, job.scheduledEnd)}
          </p>
          <Badge variant={jobStatusBadgeVariant(job.status)} className="mt-2">
            {jobStatusLabel(job.status)}
          </Badge>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 text-muted hover:bg-background hover:text-foreground"
          aria-label="Close job detail"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      {error ? (
        <p className="mx-5 mt-4 text-sm font-medium text-danger" role="alert">
          {error}
        </p>
      ) : null}

      {/* Customer */}
      <section className="border-b p-5">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">
          Customer
        </p>
        <dl className="mt-3 grid gap-2.5">
          <div className="flex items-start justify-between gap-2">
            <dt className="text-xs text-muted">Name</dt>
            <dd className="text-right text-[13px] font-semibold">{job.customerName}</dd>
          </div>
          <div className="flex items-start justify-between gap-2">
            <dt className="flex items-center gap-1.5 text-xs text-muted">
              <Phone className="size-3.5" aria-hidden="true" />
              Phone
            </dt>
            <dd className="text-right text-[13px] font-semibold">
              {job.customerPhone ?? '—'}
            </dd>
          </div>
          <div className="flex items-start justify-between gap-2">
            <dt className="flex items-center gap-1.5 text-xs text-muted">
              <MapPin className="size-3.5" aria-hidden="true" />
              Address
            </dt>
            <dd className="max-w-[60%] text-right text-[13px] font-medium text-muted">
              {job.customerAddress ?? '—'}
            </dd>
          </div>
        </dl>
      </section>

      {/* Service */}
      <section className="border-b p-5">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">
          Service
        </p>
        <p className="mt-2 text-[13px] font-semibold">{job.serviceType ?? job.title}</p>
        {job.description ? (
          <p className="mt-1 text-[13px] leading-6 text-muted">{job.description}</p>
        ) : null}
        {job.estimateId ? (
          <Link
            href={`/app/${orgSlug}/estimates/${job.estimateId}`}
            className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:text-brand-dark"
          >
            <FileText className="size-3.5" aria-hidden="true" />
            View estimate
          </Link>
        ) : null}
      </section>

      {/* Assignment + schedule */}
      {canEdit ? (
        <section className="border-b p-5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">
            Assignment
          </p>
          <label className="mt-2 block text-xs font-semibold text-muted" htmlFor="job-tech">
            Technician
          </label>
          <select
            id="job-tech"
            value={job.technicianId ?? ''}
            onChange={(event) => handleTechnicianChange(event.target.value)}
            disabled={pending}
            className={cn(FIELD_CLASS, 'mt-1')}
          >
            <option value="">Unassigned</option>
            {technicians.map((tech) => (
              <option key={tech.id} value={tech.id}>
                {tech.name}
              </option>
            ))}
          </select>

          <form onSubmit={handleScheduleSubmit} className="mt-4 flex flex-col gap-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">
              Schedule
            </p>
            <div>
              <label className="block text-xs font-semibold text-muted" htmlFor="job-date">
                Date
              </label>
              <input
                id="job-date"
                type="date"
                value={dateStr}
                onChange={(event) => setDateStr(event.target.value)}
                disabled={pending}
                className={cn(FIELD_CLASS, 'mt-1')}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-muted" htmlFor="job-start">
                  Start
                </label>
                <input
                  id="job-start"
                  type="time"
                  value={startTime}
                  onChange={(event) => setStartTime(event.target.value)}
                  disabled={pending}
                  className={cn(FIELD_CLASS, 'mt-1')}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted" htmlFor="job-end">
                  End
                </label>
                <input
                  id="job-end"
                  type="time"
                  value={endTime}
                  onChange={(event) => setEndTime(event.target.value)}
                  disabled={pending}
                  className={cn(FIELD_CLASS, 'mt-1')}
                />
              </div>
            </div>
            <Button type="submit" variant="secondary" size="sm" disabled={pending}>
              {pending ? 'Saving…' : 'Update schedule'}
            </Button>
          </form>
        </section>
      ) : null}

      {/* Status controls */}
      <section className="border-b p-5">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">
          Dispatch status
        </p>
        <div className="mt-3 grid grid-cols-1 gap-2">
          <Button
            type="button"
            variant="primary"
            disabled={pending || !canDispatchTech}
            onClick={handleEnRoute}
          >
            <Truck className="size-4" aria-hidden="true" />
            Mark en route
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={pending || !canDispatchTech}
            onClick={handleOnSite}
          >
            <Navigation className="size-4" aria-hidden="true" />
            Mark on site
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={pending || !canEdit || terminal}
            onClick={handleComplete}
          >
            <CheckCircle2 className="size-4" aria-hidden="true" />
            Mark complete
          </Button>
        </div>
      </section>

      {/* Notes */}
      {canEdit ? (
        <section className="p-5">
          <form onSubmit={handleNotesSubmit} className="flex flex-col gap-3">
            <label className="text-[11px] font-semibold uppercase tracking-wide text-faint" htmlFor="job-notes">
              Notes
            </label>
            <textarea
              id="job-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              disabled={pending}
              className={cn(FIELD_CLASS, 'min-h-24 resize-y')}
              placeholder="Dispatcher or technician notes…"
            />
            <Button type="submit" variant="ghost" size="sm" disabled={pending}>
              {pending ? 'Saving…' : 'Save notes'}
            </Button>
          </form>
        </section>
      ) : job.notes ? (
        <section className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">Notes</p>
          <p className="mt-2 rounded-lg border bg-background p-3 text-[13px] leading-6">
            {job.notes}
          </p>
        </section>
      ) : null}
    </div>
  );
}

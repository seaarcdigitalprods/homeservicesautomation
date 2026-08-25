'use client';

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition, type CSSProperties } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/components/ui/cn';
import { useToast } from '@/components/ui/toast';
import type { ScheduleJob } from '@/server/db/job-repository';
import type { TechnicianSummary } from '@/server/db/technician-repository';
import type { JobStatus } from '@/generated/prisma/enums';

import { JobCard } from './JobCard';
import { JobDetailPanel } from './JobDetailPanel';
import { TechStatusSidebar } from './TechStatusSidebar';
import { rescheduleJobAction } from './actions';
import {
  END_HOUR,
  HOUR_HEIGHT,
  START_HOUR,
  UNSCHEDULED_SLOT_ID,
  addDays,
  addWeeks,
  dayOfMonth,
  formatHourLabel,
  formatWeekRange,
  initials,
  isSameDay,
  jobDurationMinutes,
  jobHeight,
  jobTopOffset,
  slotIdFor,
  slotIdToDate,
  startOfDay,
  weekdayLabel,
  weekDays,
} from './schedule-helpers';

const TERMINAL_JOB_STATUSES: ReadonlySet<JobStatus> = new Set([
  'COMPLETED',
  'INVOICED',
  'CANCELLED',
]);

const HOURS = Array.from({ length: END_HOUR - START_HOUR }, (_, index) => START_HOUR + index);
const COL_HEIGHT = (END_HOUR - START_HOUR) * HOUR_HEIGHT;

type ScheduleCalendarProps = {
  orgSlug: string;
  jobs: readonly ScheduleJob[];
  unscheduledJobs: readonly ScheduleJob[];
  technicians: readonly TechnicianSummary[];
  canEdit: boolean;
  canDispatch: boolean;
  initialCursor?: string;
};

export function ScheduleCalendar({
  orgSlug,
  jobs,
  unscheduledJobs,
  technicians,
  canEdit,
  canDispatch,
  initialCursor,
}: ScheduleCalendarProps) {
  const router = useRouter();
  const { notify } = useToast();
  const [, startTransition] = useTransition();

  const [cursor, setCursor] = useState(() =>
    initialCursor ? new Date(initialCursor) : new Date(),
  );
  const [view, setView] = useState<'week' | 'day'>('week');
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [allJobs, setAllJobs] = useState<ScheduleJob[]>(() => [
    ...jobs,
    ...unscheduledJobs,
  ]);
  // Resync local state when the server passes fresh data (after router.refresh()
  // following a drag). Adjusting state during render — instead of in an effect —
  // avoids cascading renders and is the React-recommended sync pattern.
  const [mergedFrom, setMergedFrom] = useState({ jobs, unscheduledJobs });
  if (jobs !== mergedFrom.jobs || unscheduledJobs !== mergedFrom.unscheduledJobs) {
    setMergedFrom({ jobs, unscheduledJobs });
    setAllJobs([...jobs, ...unscheduledJobs]);
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const days = useMemo(
    () => (view === 'week' ? weekDays(cursor) : [startOfDay(cursor)]),
    [cursor, view],
  );
  const today = new Date();

  const scheduledJobs = useMemo(
    () => allJobs.filter((job) => job.scheduledStart !== null),
    [allJobs],
  );
  const poolJobs = useMemo(
    () => allJobs.filter((job) => job.scheduledStart === null),
    [allJobs],
  );
  const selectedJob = useMemo(
    () => allJobs.find((job) => job.id === selectedJobId) ?? null,
    [allJobs, selectedJobId],
  );

  function persistReschedule(jobId: string, startISO: string | null, endISO: string | null) {
    startTransition(async () => {
      const res = await rescheduleJobAction(jobId, startISO, endISO);
      if (!res.ok) notify(res.error, 'danger');
      router.refresh();
    });
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    const job = active.data.current?.job as ScheduleJob | undefined;
    if (!job) return;
    const overId = over?.id as string | undefined;
    if (!overId || overId === job.id) return;

    if (overId === UNSCHEDULED_SLOT_ID) {
      setAllJobs((prev) =>
        prev.map((entry) =>
          entry.id === job.id
            ? { ...entry, scheduledStart: null, scheduledEnd: null }
            : entry,
        ),
      );
      persistReschedule(job.id, null, null);
      return;
    }

    const dropDate = slotIdToDate(overId);
    if (!dropDate) return;
    const duration =
      jobDurationMinutes(job.scheduledStart, job.scheduledEnd, job.estimatedDurationMinutes) ??
      90;
    const start = dropDate;
    const end = new Date(start.getTime() + duration * 60_000);
    setAllJobs((prev) =>
      prev.map((entry) =>
        entry.id === job.id
          ? {
              ...entry,
              scheduledStart: start.toISOString(),
              scheduledEnd: end.toISOString(),
              status: 'SCHEDULED' as JobStatus,
            }
          : entry,
      ),
    );
    persistReschedule(job.id, start.toISOString(), end.toISOString());
  }

  function shiftCursor(direction: number) {
    setCursor((current) => (view === 'week' ? addWeeks(current, direction) : addDays(current, direction)));
  }

  const toolbarLabel =
    view === 'week'
      ? formatWeekRange(cursor)
      : new Intl.DateTimeFormat('en-US', {
          weekday: 'long',
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        }).format(startOfDay(cursor));

  return (
    <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[200px_1fr]">
        <TechStatusSidebar technicians={technicians} />

        <div className="min-w-0">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => shiftCursor(-1)}
                className="grid size-8 place-items-center rounded-lg border bg-panel text-muted hover:bg-background hover:text-foreground"
                aria-label={view === 'week' ? 'Previous week' : 'Previous day'}
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
              </button>
              <span className="text-[15px] font-bold">{toolbarLabel}</span>
              <button
                type="button"
                onClick={() => shiftCursor(1)}
                className="grid size-8 place-items-center rounded-lg border bg-panel text-muted hover:bg-background hover:text-foreground"
                aria-label={view === 'week' ? 'Next week' : 'Next day'}
              >
                <ChevronRight className="size-4" aria-hidden="true" />
              </button>
              <Button type="button" variant="secondary" size="sm" onClick={() => setCursor(new Date())}>
                Today
              </Button>
            </div>
            <div
              className="flex rounded-lg bg-background p-[3px]"
              role="group"
              aria-label="Calendar view"
            >
              <button
                type="button"
                onClick={() => setView('week')}
                className={cn(
                  'rounded-md px-3 py-1.5 text-xs font-semibold',
                  view === 'week' ? 'bg-panel text-foreground shadow-sm' : 'text-muted',
                )}
              >
                Week
              </button>
              <button
                type="button"
                onClick={() => setView('day')}
                className={cn(
                  'rounded-md px-3 py-1.5 text-xs font-semibold',
                  view === 'day' ? 'bg-panel text-foreground shadow-sm' : 'text-muted',
                )}
              >
                Day
              </button>
            </div>
          </div>

          <UnscheduledPool
            jobs={poolJobs}
            selectedJobId={selectedJobId}
            onSelect={setSelectedJobId}
            canDispatch={canEdit}
          />

          {/* Calendar grid */}
          <div className="mt-3.5 overflow-hidden rounded-[10px] border bg-panel">
            <div
              className="grid border-b bg-background"
              style={{ gridTemplateColumns: `52px repeat(${days.length}, minmax(0, 1fr))` }}
            >
              <div className="border-r" />
              {days.map((day) => {
                const isToday = isSameDay(day, today);
                return (
                  <div
                    key={day.toISOString()}
                    className="border-r p-2.5 text-center last:border-r-0"
                  >
                    <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
                      {weekdayLabel(day)}
                    </p>
                    {isToday ? (
                      <span className="mt-0.5 inline-grid size-[26px] place-items-center rounded-full bg-brand text-[15px] font-bold text-white">
                        {dayOfMonth(day)}
                      </span>
                    ) : (
                      <p className="mt-0.5 text-[15px] font-bold">{dayOfMonth(day)}</p>
                    )}
                  </div>
                );
              })}
            </div>

            <div
              className="grid"
              style={{ gridTemplateColumns: `52px repeat(${days.length}, minmax(0, 1fr))` }}
            >
              <div className="border-r bg-background">
                {HOURS.map((hour) => (
                  <div
                    key={hour}
                    className="flex h-[56px] items-start justify-end border-b px-1.5 pt-1 text-[10px] text-faint last:border-b-0"
                  >
                    {formatHourLabel(hour)}
                  </div>
                ))}
              </div>

              {days.map((day) => {
                const dayJobs = scheduledJobs.filter((job) =>
                  isSameDay(job.scheduledStart as string, day),
                );
                return (
                  <DayColumn
                    key={day.toISOString()}
                    day={day}
                    jobs={dayJobs}
                    selectedJobId={selectedJobId}
                    onSelect={setSelectedJobId}
                    canDispatch={canEdit}
                    isToday={isSameDay(day, today)}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <JobDetailPanel
        job={selectedJob}
        technicians={technicians}
        orgSlug={orgSlug}
        canEdit={canEdit}
        canDispatch={canDispatch}
        onClose={() => setSelectedJobId(null)}
      />
    </DndContext>
  );
}

function DayColumn({
  day,
  jobs,
  selectedJobId,
  onSelect,
  canDispatch,
  isToday,
}: {
  day: Date;
  jobs: readonly ScheduleJob[];
  selectedJobId: string | null;
  onSelect: (jobId: string) => void;
  canDispatch: boolean;
  isToday: boolean;
}) {
  return (
    <div
      className={cn(
        'relative border-r last:border-r-0',
        isToday && 'bg-brand-soft/40',
      )}
      style={{ height: COL_HEIGHT }}
      aria-label={new Intl.DateTimeFormat('en-US', {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
      }).format(day)}
    >
      {HOURS.map((hour) => (
        <HourCell key={hour} day={day} hour={hour} />
      ))}
      {jobs.map((job) => {
        const duration = jobDurationMinutes(
          job.scheduledStart,
          job.scheduledEnd,
          job.estimatedDurationMinutes,
        );
        const topPx = Math.max(0, jobTopOffset(job.scheduledStart as string));
        const rawHeight = jobHeight(duration);
        const heightPx = Math.min(rawHeight, COL_HEIGHT - topPx - 2);
        const draggable = canDispatch && !TERMINAL_JOB_STATUSES.has(job.status);
        return (
          <JobCard
            key={job.id}
            job={job}
            selected={job.id === selectedJobId}
            onSelect={onSelect}
            canDispatch={draggable}
            topPx={topPx}
            heightPx={heightPx}
          />
        );
      })}
    </div>
  );
}

function HourCell({ day, hour }: { day: Date; hour: number }) {
  const { setNodeRef, isOver } = useDroppable({ id: slotIdFor(day, hour) });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        'h-[56px] border-b border-line last:border-b-0',
        isOver && 'bg-brand-soft/70',
      )}
    />
  );
}

function UnscheduledPool({
  jobs,
  selectedJobId,
  onSelect,
  canDispatch,
}: {
  jobs: readonly ScheduleJob[];
  selectedJobId: string | null;
  onSelect: (jobId: string) => void;
  canDispatch: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: UNSCHEDULED_SLOT_ID });
  return (
    <Card className="mt-3.5" >
      <div ref={setNodeRef} className={cn('p-3.5', isOver && 'rounded-[10px] ring-2 ring-brand/40')}>
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold">Unscheduled</h2>
          <span className="text-xs text-muted">
            {jobs.length} job{jobs.length === 1 ? '' : 's'}
          </span>
        </div>
        {jobs.length === 0 ? (
          <p className="mt-2 text-xs text-muted">
            Nothing waiting to be scheduled. Drag a job here to unschedule it.
          </p>
        ) : (
          <ul className="mt-2.5 flex flex-wrap gap-2">
            {jobs.map((job) => (
              <UnscheduledChip
                key={job.id}
                job={job}
                selected={job.id === selectedJobId}
                onSelect={onSelect}
                canDispatch={canDispatch && !TERMINAL_JOB_STATUSES.has(job.status)}
              />
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

function UnscheduledChip({
  job,
  selected,
  onSelect,
  canDispatch,
}: {
  job: ScheduleJob;
  selected: boolean;
  onSelect: (jobId: string) => void;
  canDispatch: boolean;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: job.id,
    disabled: !canDispatch,
    data: { type: 'job', job },
  });
  const style: CSSProperties = { borderLeftColor: job.technicianColor ?? 'var(--brand)' };
  return (
    <li>
      <button
        type="button"
        ref={setNodeRef}
        style={style}
        {...listeners}
        {...attributes}
        onClick={() => onSelect(job.id)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onSelect(job.id);
          }
        }}
        className={cn(
          'flex w-56 cursor-grab items-start gap-2 rounded-md border border-l-[3px] border-line bg-panel px-2 py-1.5 text-left active:cursor-grabbing',
          selected && 'border-brand shadow-[0_0_0_2px_var(--brand-soft)]',
          isDragging && 'opacity-60',
        )}
        aria-label={`Unscheduled job: ${job.customerName} — ${job.serviceType ?? job.title}`}
      >
        <span
          className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold text-brand-dark"
          style={{ backgroundColor: 'var(--brand-soft)' }}
        >
          {initials(job.customerName)}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-xs font-semibold">{job.customerName}</span>
          <span className="block truncate text-[10px] text-faint">
            {job.serviceType ?? job.title}
            {job.technicianName ? ` · ${job.technicianName}` : ''}
          </span>
        </span>
      </button>
    </li>
  );
}

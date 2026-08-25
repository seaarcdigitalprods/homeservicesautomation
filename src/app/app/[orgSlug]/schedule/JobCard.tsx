'use client';

import { useDraggable } from '@dnd-kit/core';
import { AlertTriangle } from 'lucide-react';
import type { CSSProperties } from 'react';

import { cn } from '@/components/ui/cn';
import type { ScheduleJob } from '@/server/db/job-repository';

import { formatTimeRange, initials, jobDurationMinutes } from './schedule-helpers';

type JobCardProps = {
  job: ScheduleJob;
  selected: boolean;
  onSelect: (jobId: string) => void;
  canDispatch: boolean;
  topPx: number;
  heightPx: number;
};

const AVATAR_BY_INITIALS = 'grid size-[22px] shrink-0 place-items-center rounded-full text-[10px] font-bold';

export function JobCard({ job, selected, onSelect, canDispatch, topPx, heightPx }: JobCardProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: job.id,
    disabled: !canDispatch,
    data: { type: 'job', job },
  });

  const style: CSSProperties = {
    top: topPx,
    height: heightPx,
    transform: transform
      ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
      : undefined,
    borderLeftColor: job.technicianColor ?? 'var(--brand)',
    zIndex: isDragging ? 50 : selected ? 20 : 1,
  };

  const duration = jobDurationMinutes(job.scheduledStart, job.scheduledEnd, job.estimatedDurationMinutes);
  const time = formatTimeRange(job.scheduledStart, job.scheduledEnd);
  const urgent = job.priority >= 5;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      role="button"
      tabIndex={0}
      aria-label={`${job.customerName} — ${job.serviceType ?? job.title}`}
      onClick={() => onSelect(job.id)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect(job.id);
        }
      }}
      className={cn(
        'absolute left-[3px] right-[3px] cursor-grab overflow-hidden rounded-md border border-line bg-panel px-1.5 py-1 text-left transition-shadow',
        'border-l-[3px] hover:border-brand hover:shadow-md active:cursor-grabbing',
        selected && 'border-brand shadow-[0_0_0_2px_var(--brand-soft),0_2px_6px_rgba(98,87,217,0.25)]',
        isDragging && 'opacity-60',
        !job.technicianId && 'border-dashed',
      )}
    >
      <p className={cn('text-[10px] font-semibold', urgent ? 'text-danger' : 'text-muted')}>
        {time || 'Unscheduled'}
        {duration ? ` · ${duration}m` : ''}
        {urgent ? (
          <span className="ml-1 inline-flex items-center gap-0.5 align-middle">
            <AlertTriangle className="size-2.5" aria-hidden="true" />
            Urgent
          </span>
        ) : null}
      </p>
      <p className="mt-0.5 truncate text-xs font-semibold">{job.customerName}</p>
      <p className="truncate text-[10px] text-faint">{job.serviceType ?? job.title}</p>
      {job.technicianName ? (
        <div className="mt-1 flex items-center gap-1">
          <span
            className={AVATAR_BY_INITIALS}
            style={{
              backgroundColor: `${job.technicianColor ?? 'var(--brand-soft)'}22`,
              color: job.technicianColor ?? 'var(--brand-dark)',
            }}
          >
            {initials(job.technicianName)}
          </span>
          <span className="truncate text-[10px] text-muted">{job.technicianName}</span>
        </div>
      ) : null}
    </div>
  );
}

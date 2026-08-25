import { cn } from '@/components/ui/cn';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import type { TechnicianSummary } from '@/server/db/technician-repository';

import { initials, techStatusDotClass, techStatusLabel } from './schedule-helpers';

type TechStatusSidebarProps = {
  technicians: readonly TechnicianSummary[];
};

const STATUS_TEXT_CLASS: Record<string, string> = {
  success: 'text-success',
  brand: 'text-brand-dark',
  warning: 'text-warning',
  faint: 'text-faint',
};

export function TechStatusSidebar({ technicians }: TechStatusSidebarProps) {
  const onDuty = technicians.filter((tech) => tech.isActive).length;

  return (
    <Card>
      <CardHeader>
        <div>
          <h2 className="text-sm font-bold">Technicians</h2>
          <p className="mt-1 text-xs text-muted">
            {onDuty} on roster today
          </p>
        </div>
      </CardHeader>
      <CardContent className="p-3.5">
        <ul className="flex flex-col gap-2">
          {technicians.length === 0 ? (
            <li className="py-6 text-center text-sm text-muted">
              No technicians yet.
            </li>
          ) : (
            technicians.map((tech) => {
              const role = tech.skills[0] ?? 'Technician';
              return (
                <li
                  key={tech.id}
                  className={cn(
                    'flex items-center gap-2.5 rounded-lg border border-line p-2.5',
                    !tech.isActive && 'opacity-65',
                  )}
                >
                  <span className="grid size-[22px] shrink-0 place-items-center rounded-full bg-brand-soft text-[10px] font-bold text-brand-dark">
                    {initials(tech.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold">{tech.name}</p>
                    <p className="text-[11px] text-faint">{role}</p>
                  </div>
                  <div className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <span
                        className={cn('size-2 rounded-full', techStatusDotClass(tech.status))}
                        aria-hidden="true"
                      />
                      <p
                        className={cn(
                          'text-[10px] font-bold uppercase tracking-wide',
                          STATUS_TEXT_CLASS[
                            tech.status === 'AVAILABLE'
                              ? 'success'
                              : tech.status === 'OFFLINE'
                                ? 'faint'
                                : 'brand'
                          ],
                        )}
                      >
                        {techStatusLabel(tech.status)}
                      </p>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {tech.jobCountToday} today
                    </p>
                  </div>
                </li>
              );
            })
          )}
        </ul>
      </CardContent>
    </Card>
  );
}

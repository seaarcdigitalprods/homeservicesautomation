'use client';

import { Plus, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition, type FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { cn } from '@/components/ui/cn';
import { useToast } from '@/components/ui/toast';

import { createTechnicianAction, updateTechnicianAction } from './actions';

const FIELD_CLASS =
  'min-h-9 w-full rounded-lg border bg-panel px-3 text-sm text-foreground placeholder:text-faint focus:outline-none focus-visible:outline-2 focus-visible:outline-brand';

const DAY_KEYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;
type DayKey = (typeof DAY_KEYS)[number];
type DaySchedule = { enabled: boolean; start: string; end: string };
type WorkSchedule = Record<DayKey, DaySchedule>;

const DAY_LABELS: Record<DayKey, string> = {
  monday: 'Mon',
  tuesday: 'Tue',
  wednesday: 'Wed',
  thursday: 'Thu',
  friday: 'Fri',
  saturday: 'Sat',
  sunday: 'Sun',
};

function defaultWorkSchedule(): WorkSchedule {
  const weekday = (enabled: boolean): DaySchedule => ({
    enabled,
    start: '08:00',
    end: '17:00',
  });
  return {
    monday: weekday(true),
    tuesday: weekday(true),
    wednesday: weekday(true),
    thursday: weekday(true),
    friday: weekday(true),
    saturday: weekday(false),
    sunday: weekday(false),
  };
}

function parseWorkSchedule(raw: Record<string, unknown> | undefined): WorkSchedule {
  const base = defaultWorkSchedule();
  if (!raw) return base;
  for (const key of DAY_KEYS) {
    const entry = raw[key];
    if (entry && typeof entry === 'object') {
      const e = entry as Record<string, unknown>;
      base[key] = {
        enabled: e.enabled === true,
        start: typeof e.start === 'string' ? e.start : base[key].start,
        end: typeof e.end === 'string' ? e.end : base[key].end,
      };
    }
  }
  return base;
}

export type TechnicianFormValues = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  employeeId: string | null;
  skills: string[];
  serviceAreas: string[];
  isActive: boolean;
  color: string | null;
  workSchedule: Record<string, unknown>;
  membershipId: string | null;
};

type TechFormProps = {
  orgSlug: string;
  mode: 'create' | 'edit';
  technician?: TechnicianFormValues;
  canWrite: boolean;
};

export function TechForm({ orgSlug, mode, technician, canWrite }: TechFormProps) {
  const [open, setOpen] = useState(false);

  if (mode === 'create') {
    return (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button variant="primary" size="sm">
            <Plus className="size-4" aria-hidden="true" />
            Add technician
          </Button>
        </DialogTrigger>
        <DialogContent className="max-w-2xl">
          <DialogTitle>Add technician</DialogTitle>
          <DialogDescription>
            Add a technician to the roster with skills, service areas, and a work schedule.
          </DialogDescription>
          <TechFormBody
            orgSlug={orgSlug}
            mode="create"
            canWrite={canWrite}
            onSuccess={() => setOpen(false)}
          />
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <TechFormBody
      orgSlug={orgSlug}
      mode="edit"
      technician={technician}
      canWrite={canWrite}
    />
  );
}

type TechFormBodyProps = {
  orgSlug: string;
  mode: 'create' | 'edit';
  technician?: TechnicianFormValues;
  canWrite: boolean;
  onSuccess?: (technicianId?: string) => void;
};

function TechFormBody({ orgSlug, mode, technician, canWrite, onSuccess }: TechFormBodyProps) {
  const router = useRouter();
  const { notify } = useToast();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [skills, setSkills] = useState<string[]>(technician?.skills ?? []);
  const [skillInput, setSkillInput] = useState('');
  const [workSchedule, setWorkSchedule] = useState<WorkSchedule>(() =>
    parseWorkSchedule(technician?.workSchedule),
  );
  const [memberships, setMemberships] = useState<{ id: string; label: string }[]>([]);
  const [membershipId, setMembershipId] = useState<string>(technician?.membershipId ?? '');

  // Active team members are fetched from the team API to populate the
  // membership link dropdown. Viewers without team:read get an empty list and
  // the existing link is preserved via the hidden submit input below.
  useEffect(() => {
    let active = true;
    fetch(`/api/orgs/${orgSlug}/team`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const list = (data.members ?? []) as {
          id: string;
          email: string;
          name: string | null;
          status: string;
        }[];
        setMemberships(
          list
            .filter((member) => member.status === 'ACTIVE')
            .map((member) => ({ id: member.id, label: member.name ?? member.email })),
        );
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [orgSlug]);

  function addSkill() {
    const value = skillInput.trim();
    if (value && !skills.includes(value)) setSkills((prev) => [...prev, value]);
    setSkillInput('');
  }

  function removeSkill(skill: string) {
    setSkills((prev) => prev.filter((entry) => entry !== skill));
  }

  function updateDay(key: DayKey, patch: Partial<DaySchedule>) {
    setWorkSchedule((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      if (mode === 'create') {
        const res = await createTechnicianAction(formData);
        if (res.ok) {
          notify('Technician added.');
          onSuccess?.(res.technicianId);
          router.push(`/app/${orgSlug}/technicians/${res.technicianId}`);
          router.refresh();
        } else {
          setError(res.error);
        }
      } else if (technician) {
        const res = await updateTechnicianAction(technician.id, formData);
        if (res.ok) {
          notify('Technician updated.');
          onSuccess?.();
          router.refresh();
        } else {
          setError(res.error);
        }
      }
    });
  }

  const readOnly = !canWrite;

  return (
    <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="tech-name" className="text-xs font-semibold text-muted">
            Name
          </label>
          <input
            id="tech-name"
            name="name"
            required
            defaultValue={technician?.name ?? ''}
            disabled={pending || readOnly}
            className={FIELD_CLASS}
          />
        </div>
        <div>
          <label htmlFor="tech-employee-id" className="text-xs font-semibold text-muted">
            Employee ID
          </label>
          <input
            id="tech-employee-id"
            name="employeeId"
            defaultValue={technician?.employeeId ?? ''}
            disabled={pending || readOnly}
            className={FIELD_CLASS}
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="tech-phone" className="text-xs font-semibold text-muted">
            Phone
          </label>
          <input
            id="tech-phone"
            name="phone"
            type="tel"
            defaultValue={technician?.phone ?? ''}
            disabled={pending || readOnly}
            className={FIELD_CLASS}
          />
        </div>
        <div>
          <label htmlFor="tech-email" className="text-xs font-semibold text-muted">
            Email
          </label>
          <input
            id="tech-email"
            name="email"
            type="email"
            defaultValue={technician?.email ?? ''}
            disabled={pending || readOnly}
            className={FIELD_CLASS}
          />
        </div>
      </div>

      {/* Skills (multi-select chip input) */}
      <div>
        <label htmlFor="tech-skill-input" className="text-xs font-semibold text-muted">
          Skills
        </label>
        <div className="mt-1 flex gap-2">
          <input
            id="tech-skill-input"
            value={skillInput}
            onChange={(event) => setSkillInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ',') {
                event.preventDefault();
                addSkill();
              }
            }}
            placeholder="Type a skill and press Enter"
            disabled={pending || readOnly}
            className={FIELD_CLASS}
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={addSkill}
            disabled={pending || readOnly || skillInput.trim().length === 0}
          >
            Add
          </Button>
        </div>
        {skills.length > 0 ? (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {skills.map((skill) => (
              <li
                key={skill}
                className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-dark"
              >
                {skill}
                {!readOnly ? (
                  <button
                    type="button"
                    onClick={() => removeSkill(skill)}
                    className="rounded-full hover:text-brand"
                    aria-label={`Remove ${skill}`}
                  >
                    <X className="size-3" aria-hidden="true" />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-xs text-faint">No skills added yet.</p>
        )}
        <input type="hidden" name="skills" value={skills.join(',')} readOnly />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="tech-service-areas" className="text-xs font-semibold text-muted">
            Service areas
          </label>
          <input
            id="tech-service-areas"
            name="serviceAreas"
            defaultValue={technician?.serviceAreas.join(', ') ?? ''}
            disabled={pending || readOnly}
            placeholder="North, Central, Suburbs"
            className={FIELD_CLASS}
          />
          <p className="mt-1 text-xs text-faint">Comma-separated.</p>
        </div>
        <div>
          <label htmlFor="tech-color" className="text-xs font-semibold text-muted">
            Calendar color
          </label>
          <div className="mt-1 flex items-center gap-2">
            <input
              id="tech-color"
              name="color"
              type="color"
              defaultValue={technician?.color ?? '#6257d9'}
              disabled={pending || readOnly}
              className="size-9 cursor-pointer rounded-lg border bg-panel p-1"
            />
            <span className="text-xs text-faint">Used for job card borders on the schedule.</span>
          </div>
        </div>
      </div>

      {/* Linked team member */}
      {memberships.length > 0 ? (
        <div>
          <label htmlFor="tech-membership" className="text-xs font-semibold text-muted">
            Linked team member
          </label>
          <select
            id="tech-membership"
            value={membershipId}
            onChange={(event) => setMembershipId(event.target.value)}
            disabled={pending || readOnly}
            className={FIELD_CLASS}
          >
            <option value="">Not linked</option>
            {memberships.map((member) => (
              <option key={member.id} value={member.id}>
                {member.label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-faint">
            Links this profile to a signed-in teammate for status and job visibility.
          </p>
        </div>
      ) : null}
      <input type="hidden" name="membershipId" value={membershipId} readOnly />

      {/* Work schedule editor */}
      <div>
        <p className="text-xs font-semibold text-muted">Work schedule</p>
        <ul className="mt-2 flex flex-col gap-1.5">
          {DAY_KEYS.map((key) => (
            <li key={key} className="flex items-center gap-3 rounded-lg border bg-background px-3 py-2">
              <label className="flex w-12 items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={workSchedule[key].enabled}
                  onChange={(event) => updateDay(key, { enabled: event.target.checked })}
                  disabled={pending || readOnly}
                  className="size-4"
                />
                {DAY_LABELS[key]}
              </label>
              <input
                type="time"
                value={workSchedule[key].start}
                onChange={(event) => updateDay(key, { start: event.target.value })}
                disabled={pending || readOnly || !workSchedule[key].enabled}
                className={cn(FIELD_CLASS, 'w-28')}
                aria-label={`${DAY_LABELS[key]} start`}
              />
              <span className="text-xs text-faint">to</span>
              <input
                type="time"
                value={workSchedule[key].end}
                onChange={(event) => updateDay(key, { end: event.target.value })}
                disabled={pending || readOnly || !workSchedule[key].enabled}
                className={cn(FIELD_CLASS, 'w-28')}
                aria-label={`${DAY_LABELS[key]} end`}
              />
            </li>
          ))}
        </ul>
        <input
          type="hidden"
          name="workSchedule"
          value={JSON.stringify(workSchedule)}
          readOnly
        />
      </div>

      <div>
        <label className="flex items-center gap-2 text-xs font-semibold text-muted">
          <input
            type="checkbox"
            name="isActive"
            defaultChecked={technician?.isActive ?? true}
            disabled={pending || readOnly}
            className="size-4"
          />
          Active on roster
        </label>
      </div>

      {error ? (
        <p className="text-sm font-medium text-danger" role="alert">
          {error}
        </p>
      ) : null}

      {canWrite ? (
        <div className="flex items-center justify-end gap-2">
          {mode === 'create' ? (
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => onSuccess?.()}
            >
              Cancel
            </Button>
          ) : null}
          <Button type="submit" variant="primary" disabled={pending}>
            {pending
              ? 'Saving…'
              : mode === 'create'
                ? 'Add technician'
                : 'Save changes'}
          </Button>
        </div>
      ) : null}
    </form>
  );
}

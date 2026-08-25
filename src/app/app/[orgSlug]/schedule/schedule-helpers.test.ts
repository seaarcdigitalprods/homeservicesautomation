import { describe, expect, it } from 'vitest';

import type { JobStatus, TechStatus } from '@/generated/prisma/enums';

import {
  DEFAULT_JOB_MINUTES,
  END_HOUR,
  HOUR_HEIGHT,
  START_HOUR,
  addWeeks,
  dayOfMonth,
  formatHourLabel,
  formatTimeRange,
  formatWeekRange,
  initials,
  isSameDay,
  jobDurationMinutes,
  jobHeight,
  jobStatusBadgeVariant,
  jobStatusLabel,
  jobTopOffset,
  minutesFromDayStart,
  slotIdFor,
  slotIdToDate,
  startOfWeek,
  techStatusDotClass,
  techStatusLabel,
  techStatusTone,
  weekdayLabel,
  weekDays,
  WEEKDAY_LABELS,
} from './schedule-helpers';

describe('schedule-helpers', () => {
  describe('startOfWeek', () => {
    it('rolls back to Monday for a mid-week date', () => {
      // 2026-08-25 is a Tuesday.
      const wednesday = new Date(2026, 7, 26, 10, 30);
      const monday = startOfWeek(wednesday);
      expect(monday.getDay()).toBe(1); // Monday
      expect(monday.getDate()).toBe(24);
      expect(monday.getHours()).toBe(0);
    });

    it('keeps a Sunday in the week that started the previous Monday', () => {
      const sunday = new Date(2026, 7, 30, 20);
      expect(startOfWeek(sunday).getDate()).toBe(24);
    });

    it('treats Monday as the start of its own week', () => {
      const monday = new Date(2026, 7, 24, 9);
      expect(startOfWeek(monday).getDate()).toBe(24);
    });
  });

  describe('addWeeks', () => {
    it('moves forward and backward by whole weeks', () => {
      const base = new Date(2026, 7, 24);
      expect(addWeeks(base, 1).getDate()).toBe(31);
      expect(addWeeks(base, -1).getDate()).toBe(17);
    });
  });

  describe('weekDays', () => {
    it('returns seven consecutive days starting Monday', () => {
      const days = weekDays(new Date(2026, 7, 26));
      expect(days).toHaveLength(7);
      expect(days.map((day) => day.getDate())).toEqual([24, 25, 26, 27, 28, 29, 30]);
      expect(days.map((day) => day.getDay())).toEqual([1, 2, 3, 4, 5, 6, 0]);
    });

    it('always labels the first column Monday', () => {
      expect(WEEKDAY_LABELS[0]).toBe('Mon');
    });
  });

  describe('isSameDay', () => {
    it('ignores time when comparing calendar days', () => {
      expect(isSameDay(new Date(2026, 7, 26, 1), new Date(2026, 7, 26, 23))).toBe(true);
      expect(isSameDay(new Date(2026, 7, 26), new Date(2026, 7, 27))).toBe(false);
    });
  });

  describe('formatWeekRange', () => {
    it('renders "Mon D – Sun D YYYY"', () => {
      expect(formatWeekRange(new Date(2026, 7, 26))).toBe('Aug 24 – 30 2026');
    });
  });

  describe('weekdayLabel / dayOfMonth', () => {
    it('maps a day to its column label and number', () => {
      const tuesday = new Date(2026, 7, 25);
      expect(weekdayLabel(tuesday)).toBe('Tue');
      expect(dayOfMonth(tuesday)).toBe(25);
    });
  });

  describe('formatHourLabel', () => {
    it('formats 12-hour gutter labels', () => {
      expect(formatHourLabel(7)).toBe('7 AM');
      expect(formatHourLabel(12)).toBe('12 PM');
      expect(formatHourLabel(13)).toBe('1 PM');
      expect(formatHourLabel(17)).toBe('5 PM');
    });

    it('keeps the rendered window between START_HOUR and END_HOUR', () => {
      expect(END_HOUR - START_HOUR).toBe(11);
    });
  });

  describe('formatTimeRange', () => {
    it('joins start and end with an en dash in compact 12-hour form', () => {
      expect(
        formatTimeRange(
          new Date(2026, 7, 25, 8, 0),
          new Date(2026, 7, 25, 9, 30),
        ),
      ).toBe('8:00–9:30');
    });

    it('returns empty for an unscheduled job', () => {
      expect(formatTimeRange(null, null)).toBe('');
    });
  });

  describe('calendar geometry', () => {
    it('places a 7 AM job at the top of the column', () => {
      expect(minutesFromDayStart(new Date(2026, 7, 25, 7, 0))).toBe(0);
      expect(jobTopOffset(new Date(2026, 7, 25, 7, 0))).toBe(0);
    });

    it('offsets a 9:30 job by 2.5 hours of pixels', () => {
      expect(minutesFromDayStart(new Date(2026, 7, 25, 9, 30))).toBe(150);
      expect(jobTopOffset(new Date(2026, 7, 25, 9, 30))).toBe((150 / 60) * HOUR_HEIGHT);
    });

    it('scales height from duration and clamps to a minimum', () => {
      expect(jobHeight(90)).toBe((90 / 60) * HOUR_HEIGHT);
      expect(jobHeight(10)).toBe(28); // clamped up from ~9px
      expect(jobHeight(null)).toBe((DEFAULT_JOB_MINUTES / 60) * HOUR_HEIGHT);
    });

    it('derives duration from the stored estimate when ends are missing', () => {
      expect(jobDurationMinutes(null, null, 120)).toBe(120);
      expect(jobDurationMinutes(new Date(2026, 7, 25, 8), new Date(2026, 7, 25, 9, 30), 120)).toBe(90);
      expect(jobDurationMinutes(new Date(2026, 7, 25, 8), null, null)).toBe(null);
    });
  });

  describe('jobStatus helpers', () => {
    it('title-cases every job status', () => {
      expect(jobStatusLabel('ESTIMATE_PENDING' as JobStatus)).toBe('Estimate Pending');
      expect(jobStatusLabel('IN_PROGRESS' as JobStatus)).toBe('In Progress');
    });

    it('maps statuses to badge tones', () => {
      expect(jobStatusBadgeVariant('COMPLETED' as JobStatus)).toBe('success');
      expect(jobStatusBadgeVariant('IN_PROGRESS' as JobStatus)).toBe('brand');
      expect(jobStatusBadgeVariant('SCHEDULED' as JobStatus)).toBe('warning');
      expect(jobStatusBadgeVariant('CANCELLED' as JobStatus)).toBe('danger');
    });
  });

  describe('techStatus helpers', () => {
    it('renders human status labels', () => {
      expect(techStatusLabel('OFFLINE' as TechStatus)).toBe('Off duty');
      expect(techStatusLabel('EN_ROUTE' as TechStatus)).toBe('En route');
      expect(techStatusLabel('AVAILABLE' as TechStatus)).toBe('Available');
    });

    it('assigns a dot color per status', () => {
      expect(techStatusDotClass('AVAILABLE' as TechStatus)).toBe('bg-success');
      expect(techStatusDotClass('ON_SITE' as TechStatus)).toBe('bg-brand');
      expect(techStatusDotClass('OFFLINE' as TechStatus)).toBe('bg-[#c4c9d2]');
    });

    it('assigns a tone per status', () => {
      expect(techStatusTone('AVAILABLE' as TechStatus)).toBe('success');
      expect(techStatusTone('ON_BREAK' as TechStatus)).toBe('warning');
      expect(techStatusTone('OFFLINE' as TechStatus)).toBe('faint');
    });
  });

  describe('initials', () => {
    it('takes first and last initials', () => {
      expect(initials('Mike Rodriguez')).toBe('MR');
      expect(initials('Sarah Chen')).toBe('SC');
    });

    it('handles single-word names', () => {
      expect(initials('Madonna')).toBe('MA');
    });
  });

  describe('slot ids', () => {
    it('round-trips a slot id through slotIdFor and slotIdToDate', () => {
      const day = new Date(2026, 7, 25);
      const id = slotIdFor(day, 9);
      expect(slotIdToDate(id)).toEqual(new Date(2026, 7, 25, 9, 0, 0, 0));
    });

    it('returns null for a malformed slot id', () => {
      expect(slotIdToDate('not-a-slot')).toBeNull();
    });
  });
});

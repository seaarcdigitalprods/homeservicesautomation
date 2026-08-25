import { describe, expect, it } from 'vitest';

import type { LeadSource, LeadStatus } from '@/generated/prisma/enums';

import {
  LEAD_STATUS_ORDER,
  formatDuration,
  formatListDate,
  formatRelativeTime,
  sourceLabel,
  statusBadgeVariant,
  statusLabel,
  urgencyBadgeVariant,
  urgencyLabel,
} from './lead-helpers';

describe('lead-helpers', () => {
  describe('urgencyBadgeVariant', () => {
    it('color-codes urgency with danger reserved for emergencies', () => {
      expect(urgencyBadgeVariant('EMERGENCY')).toBe('danger');
      expect(urgencyBadgeVariant('HIGH')).toBe('warning');
      expect(urgencyBadgeVariant('NORMAL')).toBe('neutral');
      expect(urgencyBadgeVariant('LOW')).toBe('neutral');
    });
  });

  describe('urgencyLabel', () => {
    it('title-cases the urgency enum', () => {
      expect(urgencyLabel('EMERGENCY')).toBe('Emergency');
      expect(urgencyLabel('HIGH')).toBe('High');
      expect(urgencyLabel('NORMAL')).toBe('Normal');
    });
  });

  describe('statusBadgeVariant', () => {
    it('maps every lead status to a badge tone', () => {
      const expected: Record<LeadStatus, string> = {
        NEW: 'brand',
        QUALIFYING: 'warning',
        QUALIFIED: 'neutral',
        SCHEDULED: 'brand',
        CONVERTED: 'success',
        LOST: 'neutral',
        SPAM: 'danger',
      };
      for (const status of LEAD_STATUS_ORDER) {
        expect(statusBadgeVariant(status)).toBe(expected[status]);
      }
    });
  });

  describe('statusLabel', () => {
    it('title-cases the status enum', () => {
      expect(statusLabel('NEW')).toBe('New');
      expect(statusLabel('QUALIFYING')).toBe('Qualifying');
      expect(statusLabel('CONVERTED')).toBe('Converted');
    });
  });

  describe('sourceLabel', () => {
    it('maps every lead source to a human label', () => {
      const expected: Record<LeadSource, string> = {
        VOICE_CALL: 'Phone call',
        SMS: 'Text message',
        WEB_FORM: 'Web form',
        REFERRAL: 'Referral',
        SOCIAL: 'Social',
        OTHER: 'Other',
      };
      for (const source of Object.keys(expected) as LeadSource[]) {
        expect(sourceLabel(source)).toBe(expected[source]);
      }
    });
  });

  describe('formatDuration', () => {
    it('formats seconds as M:SS and returns empty for null', () => {
      expect(formatDuration(null)).toBe('');
      expect(formatDuration(0)).toBe('0:00');
      expect(formatDuration(75)).toBe('1:15');
      expect(formatDuration(134)).toBe('2:14');
    });
  });

  describe('formatRelativeTime', () => {
    it('formats recent timestamps relatively', () => {
      expect(formatRelativeTime(new Date(Date.now() - 12 * 60_000))).toBe('12 min ago');
      expect(formatRelativeTime(new Date(Date.now() - 2 * 60 * 60_000))).toBe('2 hr ago');
      expect(formatRelativeTime(new Date(Date.now() - 26 * 60 * 60_000))).toBe('Yesterday');
    });

    it('falls back to a calendar date for older timestamps', () => {
      expect(formatRelativeTime(new Date('2023-01-15T12:00:00Z'))).toBe('Jan 15, 2023');
    });

    it('accepts ISO strings as well as Date objects', () => {
      expect(formatRelativeTime(new Date(Date.now() - 5 * 60_000).toISOString())).toBe(
        '5 min ago',
      );
    });
  });

  describe('formatListDate', () => {
    it('formats a fixed date as "Mon D, YYYY"', () => {
      expect(formatListDate(new Date('2024-03-04T10:00:00Z'))).toBe('Mar 4, 2024');
    });
  });
});

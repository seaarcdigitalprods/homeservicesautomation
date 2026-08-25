import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { AppShell } from '@/components/layout/app-shell';

const ALL_LABELS = [
  'Dashboard',
  'Leads',
  'Schedule',
  'Estimates',
  'Customers',
  'Communications',
  'Reviews',
  'Campaigns',
  'Technicians',
  'Settings',
  'Team',
] as const;

/**
 * Finds a primary nav link by label, tolerating a trailing count badge so the
 * same helper works for "Leads" and "Leads 7".
 */
const navLink = (label: string) =>
  screen.queryByRole('link', { name: new RegExp(`^${label}`) });

/** Finds a section heading (the uppercase `<p>`), ignoring the topbar title. */
const navHeading = (name: string) =>
  screen.queryByText(
    (content, element) =>
      element?.tagName === 'P' &&
      (element.getAttribute('class') ?? '').includes('uppercase') &&
      content === name,
  );

describe('AppShell', () => {
  it('renders the full home-services navigation for an owner', () => {
    render(
      <AppShell orgSlug="abc-heating">
        <p>Workspace content</p>
      </AppShell>,
    );

    for (const label of ALL_LABELS) {
      expect(navLink(label)).toBeInTheDocument();
    }
    for (const heading of ['Workspace', 'Customers', 'Growth', 'Manage']) {
      expect(navHeading(heading)).toBeInTheDocument();
    }

    expect(screen.getByText('Workspace content')).toBeInTheDocument();
    expect(navLink('Dashboard')).toHaveAttribute(
      'href',
      '/app/abc-heating/dashboard',
    );
  });

  it('links back to onboarding when no organization is active', () => {
    render(<AppShell><p>Foundation content</p></AppShell>);
    expect(navLink('Dashboard')).toHaveAttribute('href', '/onboarding');
  });

  it('renders a new-leads badge on the Leads item', () => {
    render(
      <AppShell orgSlug="abc-heating" badgeCounts={{ newLeads: 7 }}>
        <p>Badge content</p>
      </AppShell>,
    );

    const leads = screen.getByRole('link', { name: /Leads/ });
    expect(within(leads).getByText('7')).toBeInTheDocument();
  });

  it('hides operator-only items from a dispatcher', () => {
    render(
      <AppShell role="Dispatcher" orgSlug="abc-heating">
        <p>Dispatch content</p>
      </AppShell>,
    );

    for (const label of [
      'Dashboard',
      'Leads',
      'Schedule',
      'Customers',
      'Communications',
      'Technicians',
    ]) {
      expect(navLink(label)).toBeInTheDocument();
    }
    for (const label of [
      'Estimates',
      'Reviews',
      'Campaigns',
      'Settings',
      'Team',
    ]) {
      expect(navLink(label)).not.toBeInTheDocument();
    }
    expect(navHeading('Growth')).not.toBeInTheDocument();
  });

  it('shows only their schedule to a technician', () => {
    render(
      <AppShell role="Technician" orgSlug="abc-heating" activeItem="Schedule">
        <p>My jobs</p>
      </AppShell>,
    );

    expect(navLink('Schedule')).toBeInTheDocument();
    for (const label of ALL_LABELS.filter((item) => item !== 'Schedule')) {
      expect(navLink(label)).not.toBeInTheDocument();
    }
    expect(navHeading('Workspace')).toBeInTheDocument();
    for (const heading of ['Customers', 'Growth', 'Manage']) {
      expect(navHeading(heading)).not.toBeInTheDocument();
    }
  });
});

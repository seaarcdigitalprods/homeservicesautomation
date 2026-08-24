import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { AppShell } from '@/components/layout/app-shell';

describe('AppShell', () => {
  it('renders the foundation navigation', () => {
    render(
      <AppShell>
        <p>Foundation content</p>
      </AppShell>,
    );

    for (const label of ['Dashboard', 'Leads', 'Schedule', 'Estimates', 'Settings']) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
    expect(screen.getByText('Foundation content')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Dashboard' })[0]).toHaveAttribute(
      'href',
      '/onboarding',
    );
  });
});

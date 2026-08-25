import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { OrganizationSwitcher } from '@/components/layout/organization-switcher';

describe('OrganizationSwitcher', () => {
  it('lists only the supplied active organizations with canonical dashboard links', () => {
    render(
      <OrganizationSwitcher
        organization="Evergreen Home Services"
        organizations={[
          { slug: 'evergreen-home-services', role: 'Team Member' },
          { slug: 'northwind-services', role: 'Read Only' },
        ]}
      />,
    );

    expect(screen.getByText('Team Member')).toBeInTheDocument();
    expect(screen.getByText('Read Only')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /northwind services/i })).toHaveAttribute(
      'href',
      '/app/northwind-services/dashboard',
    );
  });
});

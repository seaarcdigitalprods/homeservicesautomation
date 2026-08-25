-- The non-login function owner bypasses RLS only while executing the two narrow
-- auth functions. Grant the exact tables used by those functions, not the
-- runtime identity role.
GRANT SELECT ON TABLE organizations, memberships TO homeservices_auth_provisioner;
GRANT INSERT ON TABLE organizations, memberships, organization_settings, onboarding_progress TO homeservices_auth_provisioner;

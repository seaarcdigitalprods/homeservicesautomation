-- Authentication uses this role rather than the migration owner. It can access
-- only identity tables and two SECURITY DEFINER functions needed to provision a
-- first tenant and resolve an active membership for a JWT.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'homeservices_identity') THEN
    CREATE ROLE homeservices_identity NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  ELSIF EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = 'homeservices_identity' AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'homeservices_identity must not be a superuser or have BYPASSRLS';
  END IF;
END;
$$;
GRANT homeservices_identity TO CURRENT_USER;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'homeservices_auth_provisioner') THEN
    CREATE ROLE homeservices_auth_provisioner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT BYPASSRLS;
  END IF;
END;
$$;
GRANT homeservices_auth_provisioner TO CURRENT_USER;
GRANT USAGE ON SCHEMA public TO homeservices_identity;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE users, accounts, verification_tokens, capability_tokens TO homeservices_identity;

CREATE OR REPLACE FUNCTION auth_active_membership(target_user_id uuid)
RETURNS TABLE (organization_id uuid, organization_slug text, membership_role "MembershipRole")
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.organization_id, o.slug, m.role
  FROM memberships m
  JOIN organizations o ON o.id = m.organization_id
  WHERE m.user_id = target_user_id AND m.status = 'ACTIVE'
  ORDER BY m.created_at ASC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION auth_provision_workspace(
  target_user_id uuid,
  workspace_id uuid,
  organization_name text,
  organization_slug text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO organizations (id, slug, name, timezone, updated_at)
  VALUES (workspace_id, organization_slug, organization_name, 'UTC', now());
  INSERT INTO memberships (id, organization_id, user_id, role, status, updated_at)
  VALUES (workspace_id, workspace_id, target_user_id, 'OWNER', 'ACTIVE', now());
  INSERT INTO organization_settings (id, organization_id, timezone, updated_at)
  VALUES (workspace_id, workspace_id, 'UTC', now());
  INSERT INTO onboarding_progress (id, organization_id, current_step, completed_steps, updated_at)
  VALUES (workspace_id, workspace_id, 1, ARRAY[]::integer[], now());
  RETURN workspace_id;
END;
$$;

ALTER FUNCTION auth_active_membership(uuid) OWNER TO homeservices_auth_provisioner;
ALTER FUNCTION auth_provision_workspace(uuid, uuid, text, text) OWNER TO homeservices_auth_provisioner;

REVOKE ALL ON FUNCTION auth_active_membership(uuid), auth_provision_workspace(uuid, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_active_membership(uuid), auth_provision_workspace(uuid, uuid, text, text) TO homeservices_identity;

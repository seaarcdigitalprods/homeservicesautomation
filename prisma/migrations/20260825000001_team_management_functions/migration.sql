-- Team management reads and mutates memberships across users. The app role's
-- membership RLS policy restricts every row to user_id = app.user_id, so the
-- runtime role can only see/update its own membership. Mirror the auth
-- provisioner pattern: SECURITY DEFINER functions owned by
-- homeservices_auth_provisioner (BYPASSRLS), granted only to homeservices_app.
--
-- Each function is scoped to the caller-supplied organization_id, which the
-- route handler has already verified the signed-in user belongs to. The
-- team:read / team:write permission checks live in the API layer, exactly as
-- auth_accept_invitation trusts its caller's authorization.

CREATE OR REPLACE FUNCTION team_list_members(target_organization_id uuid)
RETURNS TABLE (
  membership_id uuid,
  user_id uuid,
  email citext,
  name text,
  membership_role "MembershipRole",
  membership_status "MembershipStatus",
  created_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.id, m.user_id, u.email, u.name, m.role AS membership_role, m.status AS membership_status, m.created_at
  FROM memberships m
  JOIN users u ON u.id = m.user_id
  WHERE m.organization_id = target_organization_id
    AND m.status IN ('ACTIVE', 'SUSPENDED')
  ORDER BY m.created_at ASC, m.id ASC;
$$;

ALTER FUNCTION team_list_members(uuid) OWNER TO homeservices_auth_provisioner;
REVOKE ALL ON FUNCTION team_list_members(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION team_list_members(uuid) TO homeservices_app;

-- Deactivate a membership by setting its status to REMOVED. A removed member
-- disappears from auth_active_membership and can no longer sign in to the
-- tenant. Guard the last remaining owner so a workspace is never orphaned.
CREATE OR REPLACE FUNCTION team_remove_member(
  target_organization_id uuid,
  target_membership_id uuid
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE target_role "MembershipRole";
DECLARE active_owners integer;
BEGIN
  SELECT role INTO target_role
  FROM memberships
  WHERE organization_id = target_organization_id AND id = target_membership_id;

  IF target_role IS NULL THEN
    RETURN false;
  END IF;

  IF target_role = 'OWNER' THEN
    SELECT count(*) INTO active_owners
    FROM memberships
    WHERE organization_id = target_organization_id
      AND role = 'OWNER'
      AND status = 'ACTIVE';
    IF active_owners <= 1 THEN
      RAISE EXCEPTION 'cannot remove the last owner' USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE memberships
  SET status = 'REMOVED', updated_at = now()
  WHERE organization_id = target_organization_id AND id = target_membership_id;

  RETURN true;
END;
$$;

ALTER FUNCTION team_remove_member(uuid, uuid) OWNER TO homeservices_auth_provisioner;
REVOKE ALL ON FUNCTION team_remove_member(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION team_remove_member(uuid, uuid) TO homeservices_app;

-- Authentication must enumerate every active workspace for the organization
-- switcher. The signed-in default remains the first row, while each route
-- resolves its selected organization explicitly from this complete set.
CREATE OR REPLACE FUNCTION auth_active_membership(target_user_id uuid)
RETURNS TABLE (organization_id uuid, organization_slug text, membership_role "MembershipRole")
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.organization_id, o.slug, m.role
  FROM memberships m
  JOIN organizations o ON o.id = m.organization_id
  WHERE m.user_id = target_user_id AND m.status = 'ACTIVE'
  ORDER BY m.created_at ASC, m.organization_id ASC;
$$;

REVOKE ALL ON FUNCTION auth_active_membership(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_active_membership(uuid) TO homeservices_identity;

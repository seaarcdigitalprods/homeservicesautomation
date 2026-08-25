CREATE OR REPLACE FUNCTION auth_accept_invitation(target_user_id uuid, invitation_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE invitation_row invitations%ROWTYPE;
DECLARE user_email citext;
BEGIN
  SELECT email INTO user_email FROM users WHERE id = target_user_id;
  SELECT * INTO invitation_row FROM invitations
  WHERE id = invitation_id AND status = 'PENDING' AND expires_at > now()
  FOR UPDATE;
  IF user_email IS NULL OR invitation_row.id IS NULL OR invitation_row.email <> user_email THEN
    RAISE EXCEPTION 'invalid invitation' USING ERRCODE = '22023';
  END IF;
  INSERT INTO memberships (id, organization_id, user_id, role, status, updated_at)
  VALUES (invitation_row.id, invitation_row.organization_id, target_user_id, invitation_row.role, 'ACTIVE', now())
  ON CONFLICT (organization_id, user_id) DO UPDATE SET status = 'ACTIVE', role = EXCLUDED.role, updated_at = now();
  UPDATE invitations SET status = 'ACCEPTED', accepted_at = now(), updated_at = now() WHERE id = invitation_row.id;
  RETURN invitation_row.organization_id;
END;
$$;
ALTER FUNCTION auth_accept_invitation(uuid, uuid) OWNER TO homeservices_auth_provisioner;
REVOKE ALL ON FUNCTION auth_accept_invitation(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_accept_invitation(uuid, uuid) TO homeservices_identity;

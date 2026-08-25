-- Add home-services dispatch and field-technician roles to the membership enum.
-- Additive only: existing tenants keep OWNER/ADMIN/MANAGER/RESPONDER/VIEWER.
ALTER TYPE "MembershipRole" ADD VALUE IF NOT EXISTS 'DISPATCHER';
ALTER TYPE "MembershipRole" ADD VALUE IF NOT EXISTS 'TECHNICIAN';

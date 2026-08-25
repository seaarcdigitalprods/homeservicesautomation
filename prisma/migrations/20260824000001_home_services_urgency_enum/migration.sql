-- Add home-services urgency levels to the existing Urgency enum.
-- Additive only: the pre-existing NONE/MEDIUM/CRITICAL values from the
-- foundation fork are retained so the leftover reputation-domain tables
-- keep compiling.
--
-- Split into its own migration (ahead of the domain table creation) because
-- PostgreSQL forbids referencing a newly-added enum value inside the same
-- transaction that added it (error 55P04). Committing the values here lets
-- the subsequent 20260824000002_home_services_domain migration use
-- `leads.urgency DEFAULT 'NORMAL'` safely.
ALTER TYPE "Urgency" ADD VALUE IF NOT EXISTS 'NORMAL';
ALTER TYPE "Urgency" ADD VALUE IF NOT EXISTS 'EMERGENCY';

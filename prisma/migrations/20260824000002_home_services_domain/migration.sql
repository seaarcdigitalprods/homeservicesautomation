-- Home services domain: leads, estimates, jobs, technicians, communications,
-- campaigns, reviews, and organization settings.
--
-- Additive-only migration; companion to 20260824000001_home_services_urgency_enum
-- (which commits the Urgency NORMAL/EMERGENCY values referenced below):
--   * Creates new enum types (LeadSource, LeadStatus, JobStatus, EstimateStatus,
--     TechStatus, CommunicationChannel/Direction/Type, ReviewSource,
--     CampaignType, CampaignStatus).
--   * Creates new tenant tables and indexes, and adds foreign keys + RLS.
--   * Adds home-services columns to the existing organization_settings table.
-- MembershipRole DISPATCHER/TECHNICIAN are added by the earlier
-- 20260824000000_membership_role_dispatcher_technician migration; Urgency
-- NORMAL/EMERGENCY by 20260824000001_home_services_urgency_enum. Existing
-- identity/auth models and the leftover reputation-domain tables/enums from
-- the foundation fork are intentionally left untouched.
-- CreateEnum
CREATE TYPE "LeadSource" AS ENUM ('VOICE_CALL', 'SMS', 'WEB_FORM', 'REFERRAL', 'SOCIAL', 'OTHER');

-- CreateEnum
CREATE TYPE "LeadStatus" AS ENUM ('NEW', 'QUALIFYING', 'QUALIFIED', 'SCHEDULED', 'CONVERTED', 'LOST', 'SPAM');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('ESTIMATE_PENDING', 'ESTIMATE_SENT', 'ESTIMATE_APPROVED', 'ESTIMATE_REJECTED', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'INVOICED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "EstimateStatus" AS ENUM ('DRAFT', 'SENT', 'VIEWED', 'APPROVED', 'REJECTED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "TechStatus" AS ENUM ('OFFLINE', 'AVAILABLE', 'EN_ROUTE', 'ON_SITE', 'ON_BREAK');

-- CreateEnum
CREATE TYPE "CommunicationChannel" AS ENUM ('SMS', 'EMAIL', 'VOICE');

-- CreateEnum
CREATE TYPE "CommunicationDirection" AS ENUM ('INBOUND', 'OUTBOUND');

-- CreateEnum
CREATE TYPE "CommunicationType" AS ENUM ('LEAD_SCREENING', 'APPOINTMENT_CONFIRMATION', 'APPOINTMENT_REMINDER', 'TECH_EN_ROUTE', 'POST_JOB_FOLLOWUP', 'REVIEW_REQUEST', 'SEASONAL_MAINTENANCE', 'RE_ENGAGEMENT', 'MANUAL');

-- CreateEnum
CREATE TYPE "ReviewSource" AS ENUM ('GOOGLE', 'YELP', 'FACEBOOK');

-- CreateEnum
CREATE TYPE "CampaignType" AS ENUM ('REVIEW_REQUEST', 'SEASONAL_MAINTENANCE', 'RE_ENGAGEMENT', 'CUSTOM');

-- CreateEnum
CREATE TYPE "CampaignStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'RUNNING', 'COMPLETED', 'PAUSED');


-- AlterTable: add home-services columns to organization_settings
ALTER TABLE "organization_settings"
  ADD COLUMN "business_hours" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN "company_name" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "default_labor_rate" DECIMAL(10,2) NOT NULL DEFAULT 100,
  ADD COLUMN "default_markup_percent" DECIMAL(5,2) NOT NULL DEFAULT 30,
  ADD COLUMN "default_tax_rate" DECIMAL(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN "email_provider" TEXT NOT NULL DEFAULT 'resend',
  ADD COLUMN "emergency_keywords" TEXT[] DEFAULT ARRAY['emergency', 'flooding', 'fire', 'gas leak']::TEXT[],
  ADD COLUMN "estimate_validity_days" INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN "from_email" TEXT,
  ADD COLUMN "from_phone" TEXT,
  ADD COLUMN "logo_url" TEXT,
  ADD COLUMN "on_call_tech_membership_id" UUID,
  ADD COLUMN "require_estimate_approval" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "service_types" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "sms_auto_reply_enabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "sms_auto_reply_message" TEXT,
  ADD COLUMN "voice_ai_enabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "voice_ai_model" TEXT NOT NULL DEFAULT 'gpt-4o-mini',
  ADD COLUMN "voice_ai_provider" TEXT NOT NULL DEFAULT 'openai',
  ADD COLUMN "voice_ai_system_prompt" TEXT,
  ADD COLUMN "voice_greeting" TEXT;
-- CreateTable
CREATE TABLE "twilio_numbers" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "phone_number" TEXT NOT NULL,
    "friendly_name" TEXT,
    "capabilities" TEXT[] DEFAULT ARRAY['voice', 'sms']::TEXT[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "twilio_numbers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_areas" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "zip_codes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_areas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leads" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "source" "LeadSource" NOT NULL DEFAULT 'VOICE_CALL',
    "status" "LeadStatus" NOT NULL DEFAULT 'NEW',
    "urgency" "Urgency" NOT NULL DEFAULT 'NORMAL',
    "customer_name" TEXT,
    "customer_phone" TEXT,
    "customer_email" TEXT,
    "customer_address" TEXT,
    "service_type" TEXT,
    "service_description" TEXT,
    "preferred_date" TIMESTAMPTZ(6),
    "preferred_time_window" TEXT,
    "qualifying_questions" JSONB NOT NULL DEFAULT '{}',
    "ai_transcript" TEXT,
    "ai_summary" TEXT,
    "converted_to_job_id" UUID,
    "converted_to_customer_id" UUID,
    "assigned_to_membership_id" UUID,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "leads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "call_logs" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "lead_id" UUID NOT NULL,
    "twilio_call_sid" TEXT NOT NULL,
    "caller_number" TEXT NOT NULL,
    "direction" "CommunicationDirection" NOT NULL,
    "duration_seconds" INTEGER,
    "transcript" TEXT,
    "recording_url" TEXT,
    "ai_handled" BOOLEAN NOT NULL DEFAULT false,
    "ai_action" TEXT,
    "outcome" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "call_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sms_logs" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "lead_id" UUID,
    "customer_id" UUID,
    "twilio_message_sid" TEXT NOT NULL,
    "from_number" TEXT NOT NULL,
    "to_number" TEXT NOT NULL,
    "direction" "CommunicationDirection" NOT NULL,
    "body" TEXT NOT NULL,
    "media_urls" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "ai_handled" BOOLEAN NOT NULL DEFAULT false,
    "ai_action" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sms_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "address_line_1" TEXT,
    "address_line_2" TEXT,
    "city" TEXT,
    "region" TEXT,
    "postal_code" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "source_lead_id" UUID,
    "notes" TEXT,
    "total_jobs" INTEGER NOT NULL DEFAULT 0,
    "last_job_date" TIMESTAMPTZ(6),
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "do_not_contact" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "estimates" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "lead_id" UUID,
    "customer_id" UUID,
    "job_id" UUID,
    "template_id" UUID,
    "status" "EstimateStatus" NOT NULL DEFAULT 'DRAFT',
    "title" TEXT NOT NULL,
    "description" TEXT,
    "notes" TEXT,
    "labor_total" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "materials_total" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "markup_percent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "discount_amount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "tax_rate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "subtotal" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "ai_generated" BOOLEAN NOT NULL DEFAULT false,
    "ai_model_version" TEXT,
    "access_token" UUID NOT NULL,
    "valid_until" TIMESTAMPTZ(6),
    "sent_at" TIMESTAMPTZ(6),
    "viewed_at" TIMESTAMPTZ(6),
    "approved_at" TIMESTAMPTZ(6),
    "rejected_at" TIMESTAMPTZ(6),
    "rejection_reason" TEXT,
    "approved_by_id" UUID,
    "created_by_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "estimates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "estimate_line_items" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "estimate_id" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "quantity" DECIMAL(8,2) NOT NULL DEFAULT 1,
    "unit_price" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "ai_generated" BOOLEAN NOT NULL DEFAULT false,
    "ai_evidence" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "estimate_line_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "estimate_photos" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "estimate_id" UUID NOT NULL,
    "storage_key" TEXT NOT NULL,
    "original_name" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "ai_analysis" JSONB,
    "uploaded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "estimate_photos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "estimate_audit_logs" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "estimate_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "actor_membership_id" UUID,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "estimate_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_templates" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT NOT NULL,
    "default_items" JSONB NOT NULL DEFAULT '[]',
    "estimated_hours" DECIMAL(5,2),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "job_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "technicians" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "membership_id" UUID,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "employee_id" TEXT,
    "skills" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "service_areas" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "status" "TechStatus" NOT NULL DEFAULT 'OFFLINE',
    "current_lat" DOUBLE PRECISION,
    "current_lng" DOUBLE PRECISION,
    "last_location_at" TIMESTAMPTZ(6),
    "color" TEXT,
    "work_schedule" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "technicians_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tech_unavailability" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "technician_id" UUID NOT NULL,
    "title" TEXT,
    "start_date" TIMESTAMPTZ(6) NOT NULL,
    "end_date" TIMESTAMPTZ(6) NOT NULL,
    "all_day" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tech_unavailability_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "jobs" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "lead_id" UUID,
    "estimate_id" UUID,
    "technician_id" UUID,
    "status" "JobStatus" NOT NULL DEFAULT 'ESTIMATE_PENDING',
    "title" TEXT NOT NULL,
    "description" TEXT,
    "service_type" TEXT,
    "scheduled_start" TIMESTAMPTZ(6),
    "scheduled_end" TIMESTAMPTZ(6),
    "estimated_duration_minutes" INTEGER,
    "actual_start" TIMESTAMPTZ(6),
    "actual_end" TIMESTAMPTZ(6),
    "address_line_1" TEXT,
    "address_line_2" TEXT,
    "city" TEXT,
    "region" TEXT,
    "postal_code" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "check_in_notes" TEXT,
    "check_out_notes" TEXT,
    "invoice_number" TEXT,
    "invoice_amount" DECIMAL(10,2),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "communications" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "customer_id" UUID,
    "job_id" UUID,
    "channel" "CommunicationChannel" NOT NULL,
    "direction" "CommunicationDirection" NOT NULL,
    "type" "CommunicationType" NOT NULL,
    "subject" TEXT,
    "body" TEXT,
    "template_used" TEXT,
    "ai_generated" BOOLEAN NOT NULL DEFAULT false,
    "external_message_id" TEXT,
    "idempotency_key" TEXT,
    "external_status" TEXT,
    "external_result" JSONB,
    "status" TEXT NOT NULL DEFAULT 'SENT',
    "status_metadata" JSONB NOT NULL DEFAULT '{}',
    "scheduled_at" TIMESTAMPTZ(6),
    "sent_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "communications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "communication_templates" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" "CommunicationType" NOT NULL,
    "channel" "CommunicationChannel" NOT NULL,
    "subject" TEXT,
    "body" TEXT NOT NULL,
    "variables" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "communication_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaigns" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "type" "CampaignType" NOT NULL,
    "status" "CampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "name" TEXT NOT NULL,
    "description" TEXT,
    "template_id" UUID,
    "filter_criteria" JSONB NOT NULL DEFAULT '{}',
    "scheduled_at" TIMESTAMPTZ(6),
    "started_at" TIMESTAMPTZ(6),
    "completed_at" TIMESTAMPTZ(6),
    "total_recipients" INTEGER NOT NULL DEFAULT 0,
    "sent_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reviews" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "customer_id" UUID,
    "source" "ReviewSource" NOT NULL,
    "external_id" TEXT NOT NULL,
    "author_name" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "body" TEXT,
    "permalink" TEXT,
    "published_at" TIMESTAMPTZ(6) NOT NULL,
    "response_draft" TEXT,
    "response_status" TEXT,
    "response_published_at" TIMESTAMPTZ(6),
    "ai_suggested_response" TEXT,
    "ai_sentiment" TEXT,
    "ai_topics" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "flagged_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_connections" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "source" "ReviewSource" NOT NULL,
    "label" TEXT NOT NULL,
    "credential_ref" TEXT,
    "state" TEXT NOT NULL DEFAULT 'DISCONNECTED',
    "last_synced_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "review_connections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "twilio_numbers_phone_number_key" ON "twilio_numbers"("phone_number");

-- CreateIndex
CREATE UNIQUE INDEX "twilio_numbers_organization_id_id_key" ON "twilio_numbers"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "service_areas_organization_id_id_key" ON "service_areas"("organization_id", "id");

-- CreateIndex
CREATE INDEX "leads_organization_id_status_created_at_idx" ON "leads"("organization_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "leads_organization_id_customer_phone_idx" ON "leads"("organization_id", "customer_phone");

-- CreateIndex
CREATE UNIQUE INDEX "leads_organization_id_id_key" ON "leads"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "call_logs_twilio_call_sid_key" ON "call_logs"("twilio_call_sid");

-- CreateIndex
CREATE INDEX "call_logs_organization_id_lead_id_idx" ON "call_logs"("organization_id", "lead_id");

-- CreateIndex
CREATE INDEX "call_logs_organization_id_created_at_idx" ON "call_logs"("organization_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "call_logs_organization_id_id_key" ON "call_logs"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "sms_logs_twilio_message_sid_key" ON "sms_logs"("twilio_message_sid");

-- CreateIndex
CREATE INDEX "sms_logs_organization_id_lead_id_idx" ON "sms_logs"("organization_id", "lead_id");

-- CreateIndex
CREATE INDEX "sms_logs_organization_id_customer_id_idx" ON "sms_logs"("organization_id", "customer_id");

-- CreateIndex
CREATE INDEX "sms_logs_organization_id_created_at_idx" ON "sms_logs"("organization_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "sms_logs_organization_id_id_key" ON "sms_logs"("organization_id", "id");

-- CreateIndex
CREATE INDEX "customers_organization_id_name_idx" ON "customers"("organization_id", "name");

-- CreateIndex
CREATE INDEX "customers_organization_id_phone_idx" ON "customers"("organization_id", "phone");

-- CreateIndex
CREATE INDEX "customers_organization_id_email_idx" ON "customers"("organization_id", "email");

-- CreateIndex
CREATE UNIQUE INDEX "customers_organization_id_id_key" ON "customers"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "estimates_lead_id_key" ON "estimates"("lead_id");

-- CreateIndex
CREATE UNIQUE INDEX "estimates_access_token_key" ON "estimates"("access_token");

-- CreateIndex
CREATE INDEX "estimates_organization_id_status_created_at_idx" ON "estimates"("organization_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "estimates_organization_id_customer_id_idx" ON "estimates"("organization_id", "customer_id");

-- CreateIndex
CREATE INDEX "estimates_organization_id_lead_id_idx" ON "estimates"("organization_id", "lead_id");

-- CreateIndex
CREATE UNIQUE INDEX "estimates_organization_id_id_key" ON "estimates"("organization_id", "id");

-- CreateIndex
CREATE INDEX "estimate_line_items_organization_id_estimate_id_idx" ON "estimate_line_items"("organization_id", "estimate_id");

-- CreateIndex
CREATE UNIQUE INDEX "estimate_line_items_organization_id_id_key" ON "estimate_line_items"("organization_id", "id");

-- CreateIndex
CREATE INDEX "estimate_photos_organization_id_estimate_id_idx" ON "estimate_photos"("organization_id", "estimate_id");

-- CreateIndex
CREATE UNIQUE INDEX "estimate_photos_organization_id_id_key" ON "estimate_photos"("organization_id", "id");

-- CreateIndex
CREATE INDEX "estimate_audit_logs_organization_id_estimate_id_created_at_idx" ON "estimate_audit_logs"("organization_id", "estimate_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "estimate_audit_logs_organization_id_id_key" ON "estimate_audit_logs"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "job_templates_organization_id_id_key" ON "job_templates"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "job_templates_organization_id_name_key" ON "job_templates"("organization_id", "name");

-- CreateIndex
CREATE INDEX "technicians_organization_id_is_active_idx" ON "technicians"("organization_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "technicians_organization_id_id_key" ON "technicians"("organization_id", "id");

-- CreateIndex
CREATE INDEX "tech_unavailability_organization_id_technician_id_start_dat_idx" ON "tech_unavailability"("organization_id", "technician_id", "start_date");

-- CreateIndex
CREATE UNIQUE INDEX "tech_unavailability_organization_id_id_key" ON "tech_unavailability"("organization_id", "id");

-- CreateIndex
CREATE INDEX "jobs_organization_id_status_scheduled_start_idx" ON "jobs"("organization_id", "status", "scheduled_start");

-- CreateIndex
CREATE INDEX "jobs_organization_id_technician_id_scheduled_start_idx" ON "jobs"("organization_id", "technician_id", "scheduled_start");

-- CreateIndex
CREATE INDEX "jobs_organization_id_customer_id_idx" ON "jobs"("organization_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "jobs_organization_id_id_key" ON "jobs"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "communications_idempotency_key_key" ON "communications"("idempotency_key");

-- CreateIndex
CREATE INDEX "communications_organization_id_customer_id_created_at_idx" ON "communications"("organization_id", "customer_id", "created_at");

-- CreateIndex
CREATE INDEX "communications_organization_id_job_id_idx" ON "communications"("organization_id", "job_id");

-- CreateIndex
CREATE INDEX "communications_organization_id_type_created_at_idx" ON "communications"("organization_id", "type", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "communications_organization_id_id_key" ON "communications"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "communication_templates_organization_id_id_key" ON "communication_templates"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "communication_templates_organization_id_name_key" ON "communication_templates"("organization_id", "name");

-- CreateIndex
CREATE INDEX "campaigns_organization_id_status_idx" ON "campaigns"("organization_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "campaigns_organization_id_id_key" ON "campaigns"("organization_id", "id");

-- CreateIndex
CREATE INDEX "reviews_organization_id_rating_idx" ON "reviews"("organization_id", "rating");

-- CreateIndex
CREATE INDEX "reviews_organization_id_published_at_idx" ON "reviews"("organization_id", "published_at");

-- CreateIndex
CREATE UNIQUE INDEX "reviews_organization_id_source_external_id_key" ON "reviews"("organization_id", "source", "external_id");

-- CreateIndex
CREATE UNIQUE INDEX "reviews_organization_id_id_key" ON "reviews"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "review_connections_organization_id_source_key" ON "review_connections"("organization_id", "source");

-- CreateIndex
CREATE UNIQUE INDEX "review_connections_organization_id_id_key" ON "review_connections"("organization_id", "id");

-- AddForeignKey
ALTER TABLE "call_logs" ADD CONSTRAINT "call_logs_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sms_logs" ADD CONSTRAINT "sms_logs_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sms_logs" ADD CONSTRAINT "sms_logs_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimates" ADD CONSTRAINT "estimates_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimates" ADD CONSTRAINT "estimates_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimate_line_items" ADD CONSTRAINT "estimate_line_items_estimate_id_fkey" FOREIGN KEY ("estimate_id") REFERENCES "estimates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimate_photos" ADD CONSTRAINT "estimate_photos_estimate_id_fkey" FOREIGN KEY ("estimate_id") REFERENCES "estimates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimate_audit_logs" ADD CONSTRAINT "estimate_audit_logs_estimate_id_fkey" FOREIGN KEY ("estimate_id") REFERENCES "estimates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "technicians"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_estimate_id_fkey" FOREIGN KEY ("estimate_id") REFERENCES "estimates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communications" ADD CONSTRAINT "communications_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communications" ADD CONSTRAINT "communications_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- AddForeignKey: organization_id -> organizations(id) ON DELETE CASCADE for each
-- new tenant table (tenant integrity; mirrors the foundation *_tenant_fkey pattern)
ALTER TABLE "twilio_numbers" ADD CONSTRAINT "twilio_numbers_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "service_areas" ADD CONSTRAINT "service_areas_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "leads" ADD CONSTRAINT "leads_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "call_logs" ADD CONSTRAINT "call_logs_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "sms_logs" ADD CONSTRAINT "sms_logs_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "customers" ADD CONSTRAINT "customers_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "estimates" ADD CONSTRAINT "estimates_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "estimate_line_items" ADD CONSTRAINT "estimate_line_items_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "estimate_photos" ADD CONSTRAINT "estimate_photos_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "estimate_audit_logs" ADD CONSTRAINT "estimate_audit_logs_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "job_templates" ADD CONSTRAINT "job_templates_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "technicians" ADD CONSTRAINT "technicians_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "tech_unavailability" ADD CONSTRAINT "tech_unavailability_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "communications" ADD CONSTRAINT "communications_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "communication_templates" ADD CONSTRAINT "communication_templates_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "review_connections" ADD CONSTRAINT "review_connections_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;

-- Row Level Security + tenant_isolation policy for new tenant tables
DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'twilio_numbers', 'service_areas', 'leads', 'call_logs', 'sms_logs', 'customers',
    'estimates', 'estimate_line_items', 'estimate_photos', 'estimate_audit_logs',
    'job_templates', 'technicians', 'tech_unavailability', 'jobs', 'communications',
    'communication_templates', 'campaigns', 'reviews', 'review_connections'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (organization_id = app_context_uuid(''app.organization_id'') AND app_has_active_membership(organization_id)) WITH CHECK (organization_id = app_context_uuid(''app.organization_id'') AND app_has_active_membership(organization_id))', table_name);
  END LOOP;
END;
$$;

-- Grant DML on new tenant tables to the runtime app role
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "twilio_numbers", "service_areas", "leads", "call_logs", "sms_logs", "customers", "estimates", "estimate_line_items", "estimate_photos", "estimate_audit_logs", "job_templates", "technicians", "tech_unavailability", "jobs", "communications", "communication_templates", "campaigns", "reviews", "review_connections" TO homeservices_app;

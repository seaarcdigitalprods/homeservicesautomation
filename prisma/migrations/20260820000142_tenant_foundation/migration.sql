/*
  Warnings:

  - You are about to drop the `prisma_placeholder` table. If the table is not empty, all the data it contains will be lost.

*/
CREATE EXTENSION IF NOT EXISTS citext;

-- CreateEnum
CREATE TYPE "MembershipRole" AS ENUM ('OWNER', 'ADMIN', 'MANAGER', 'RESPONDER', 'VIEWER');

-- CreateEnum
CREATE TYPE "MembershipStatus" AS ENUM ('ACTIVE', 'INVITED', 'SUSPENDED', 'REMOVED');

-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "FeedbackType" AS ENUM ('REVIEW', 'SOCIAL_COMMENT');

-- CreateEnum
CREATE TYPE "FeedbackSource" AS ENUM ('GOOGLE', 'FACEBOOK', 'YELP', 'INSTAGRAM', 'TRUSTPILOT');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('NEW', 'ASSIGNED', 'DRAFTING', 'AWAITING_APPROVAL', 'RESPONDED', 'ESCALATED', 'RESOLVED');

-- CreateEnum
CREATE TYPE "Urgency" AS ENUM ('NONE', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "SentimentLevel" AS ENUM ('VERY_NEGATIVE', 'NEGATIVE', 'NEUTRAL', 'POSITIVE', 'VERY_POSITIVE');

-- CreateEnum
CREATE TYPE "ResponseVariant" AS ENUM ('PROFESSIONAL', 'FRIENDLY', 'SHORT');

-- CreateEnum
CREATE TYPE "ResponseTransform" AS ENUM ('SHORTEN', 'FRIENDLIER', 'PROFESSIONAL', 'ADD_EMPATHY');

-- CreateEnum
CREATE TYPE "ManualReviewFlag" AS ENUM ('LOW_RATING', 'SAFETY_EMERGENCY', 'LEGAL_THREAT', 'DISCRIMINATION_HARASSMENT', 'PERSONAL_DATA', 'COMPENSATION_REFUND', 'THREAT_PROFANITY');

-- CreateEnum
CREATE TYPE "PublishedResponseStatus" AS ENUM ('PENDING', 'PUBLISHED', 'FAILED');

-- CreateEnum
CREATE TYPE "InsightType" AS ENUM ('STRENGTH', 'OPPORTUNITY', 'RISK', 'TREND', 'LOCATION_COMPARISON', 'EMPLOYEE_PRAISE');

-- CreateEnum
CREATE TYPE "ConnectorState" AS ENUM ('DISCONNECTED', 'AUTHENTICATING', 'SYNCING', 'CONNECTED', 'ERROR', 'COMING_SOON');

-- CreateEnum
CREATE TYPE "ConnectorSyncStatus" AS ENUM ('STARTED', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "AlertSeverity" AS ENUM ('CRITICAL', 'HIGH', 'PRIORITY', 'REVIEW_NEEDED', 'INFO');

-- CreateEnum
CREATE TYPE "AlertStatus" AS ENUM ('OPEN', 'READ', 'DISMISSED', 'RESOLVED');

-- CreateEnum
CREATE TYPE "AutomationTrigger" AS ENUM ('NEW_FEEDBACK', 'LOW_RATING', 'KEYWORD_MATCH', 'UNANSWERED_AGE');

-- CreateEnum
CREATE TYPE "AutomationAction" AS ENUM ('CREATE_ALERT', 'ASSIGN_MEMBER', 'SET_STATUS', 'CREATE_DRAFT');

-- CreateEnum
CREATE TYPE "AutomationRunStatus" AS ENUM ('SUCCEEDED', 'SKIPPED', 'FAILED');

-- CreateEnum
CREATE TYPE "ReviewRequestChannel" AS ENUM ('EMAIL', 'SMS');

-- CreateEnum
CREATE TYPE "ReviewRequestStatus" AS ENUM ('SENT', 'DELIVERED', 'CLICKED', 'REVIEW_RECEIVED');

-- CreateEnum
CREATE TYPE "CapabilityPurpose" AS ENUM ('INVITATION', 'PASSWORD_RESET', 'EMAIL_VERIFICATION');

-- DropTable
DROP TABLE "prisma_placeholder";

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" CITEXT NOT NULL,
    "name" TEXT,
    "password_hash" TEXT,
    "email_verified_at" TIMESTAMPTZ(6),
    "failed_login_count" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounts" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "provider_account_id" TEXT NOT NULL,
    "refresh_token" TEXT,
    "access_token" TEXT,
    "expires_at" INTEGER,
    "token_type" TEXT,
    "scope" TEXT,
    "id_token" TEXT,
    "session_state" TEXT,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification_tokens" (
    "identifier" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expires" TIMESTAMPTZ(6) NOT NULL
);

-- CreateTable
CREATE TABLE "capability_tokens" (
    "id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "purpose" "CapabilityPurpose" NOT NULL,
    "target_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "capability_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organizations" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "logo_url" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organization_settings" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "timezone" TEXT NOT NULL,
    "service_category" TEXT,
    "website" TEXT,
    "brand_voice" TEXT,
    "response_guidelines" TEXT,
    "words_to_use" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "words_to_avoid" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "default_sign_off" TEXT,
    "require_response_approval" BOOLEAN NOT NULL DEFAULT true,
    "employee_names" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "organization_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "onboarding_progress" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "current_step" INTEGER NOT NULL DEFAULT 1,
    "completed_steps" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "completed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "onboarding_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memberships" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "MembershipRole" NOT NULL DEFAULT 'RESPONDER',
    "status" "MembershipStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invitations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "email" CITEXT NOT NULL,
    "role" "MembershipRole" NOT NULL,
    "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING',
    "inviter_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "accepted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "locations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "address_line_1" TEXT,
    "address_line_2" TEXT,
    "city" TEXT,
    "region" TEXT,
    "postal_code" TEXT,
    "timezone" TEXT NOT NULL,
    "public_phone" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feedback_items" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "location_id" UUID,
    "type" "FeedbackType" NOT NULL,
    "source" "FeedbackSource" NOT NULL,
    "external_id" TEXT NOT NULL,
    "author_name" TEXT,
    "author_avatar_url" TEXT,
    "body" TEXT,
    "rating" INTEGER,
    "permalink" TEXT,
    "parent_external_id" TEXT,
    "thread_external_id" TEXT,
    "reviewed_at" TIMESTAMPTZ(6),
    "published_at" TIMESTAMPTZ(6) NOT NULL,
    "status" "ReviewStatus" NOT NULL DEFAULT 'NEW',
    "urgency" "Urgency" NOT NULL DEFAULT 'NONE',
    "assignee_membership_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "feedback_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feedback_assignment_events" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "feedback_item_id" UUID NOT NULL,
    "assigned_membership_id" UUID,
    "actor_membership_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "feedback_assignment_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "internal_notes" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "feedback_item_id" UUID NOT NULL,
    "author_membership_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "edited_at" TIMESTAMPTZ(6),
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "internal_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feedback_analyses" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "feedback_item_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "provider" TEXT NOT NULL,
    "model_version" TEXT NOT NULL,
    "sentiment_score" INTEGER NOT NULL,
    "sentiment_level" "SentimentLevel" NOT NULL,
    "topics" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "employee_mentions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "urgency" "Urgency" NOT NULL DEFAULT 'NONE',
    "safety_flags" "ManualReviewFlag"[] DEFAULT ARRAY[]::"ManualReviewFlag"[],
    "matched_rule_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "fallback_used" BOOLEAN NOT NULL DEFAULT false,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "feedback_analyses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "response_drafts" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "feedback_item_id" UUID NOT NULL,
    "variant" "ResponseVariant" NOT NULL,
    "transform_source" "ResponseTransform",
    "text" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "safety_flags" "ManualReviewFlag"[] DEFAULT ARRAY[]::"ManualReviewFlag"[],
    "acknowledged_at" TIMESTAMPTZ(6),
    "acknowledged_by_id" UUID,
    "author_membership_id" UUID,
    "provider" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "response_drafts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "published_responses" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "feedback_item_id" UUID NOT NULL,
    "response_draft_id" UUID,
    "idempotency_key" TEXT NOT NULL,
    "status" "PublishedResponseStatus" NOT NULL DEFAULT 'PENDING',
    "connector_result" JSONB,
    "external_response_id" TEXT,
    "error" TEXT,
    "published_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "published_responses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reputation_score_snapshots" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "location_id" UUID,
    "formula_version" TEXT NOT NULL DEFAULT 'v1',
    "window_start" TIMESTAMPTZ(6) NOT NULL,
    "window_end" TIMESTAMPTZ(6) NOT NULL,
    "raw_inputs" JSONB NOT NULL,
    "components" JSONB NOT NULL,
    "total" INTEGER NOT NULL,
    "previous_total" INTEGER,
    "provisional" BOOLEAN NOT NULL DEFAULT false,
    "calculated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reputation_score_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "insight_cards" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "location_id" UUID,
    "type" "InsightType" NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "evidence" JSONB NOT NULL,
    "recommended_action" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "insight_cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "connector_connections" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "location_id" UUID,
    "source" "FeedbackSource" NOT NULL,
    "label" TEXT NOT NULL,
    "state" "ConnectorState" NOT NULL DEFAULT 'DISCONNECTED',
    "capabilities" JSONB NOT NULL DEFAULT '{}',
    "credential_ref" TEXT,
    "config" JSONB NOT NULL DEFAULT '{}',
    "last_synced_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "connector_connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "connector_sync_runs" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "connector_connection_id" UUID NOT NULL,
    "status" "ConnectorSyncStatus" NOT NULL DEFAULT 'STARTED',
    "cursor" TEXT,
    "imported_count" INTEGER NOT NULL DEFAULT 0,
    "skipped_count" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(6),

    CONSTRAINT "connector_sync_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alert_rules" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "severity" "AlertSeverity" NOT NULL,
    "rule_version" TEXT NOT NULL,
    "definition" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "alert_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alerts" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "alert_rule_id" UUID,
    "feedback_item_id" UUID,
    "severity" "AlertSeverity" NOT NULL,
    "status" "AlertStatus" NOT NULL DEFAULT 'OPEN',
    "dedupe_key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "evidence" JSONB NOT NULL DEFAULT '{}',
    "read_at" TIMESTAMPTZ(6),
    "dismissed_at" TIMESTAMPTZ(6),
    "resolved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "automation_rules" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL,
    "trigger" "AutomationTrigger" NOT NULL,
    "conditions" JSONB NOT NULL DEFAULT '{}',
    "actions" "AutomationAction"[],
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "automation_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "automation_runs" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "automation_rule_id" UUID NOT NULL,
    "feedback_item_id" UUID NOT NULL,
    "trigger_version" TEXT NOT NULL,
    "status" "AutomationRunStatus" NOT NULL DEFAULT 'SUCCEEDED',
    "result" JSONB NOT NULL DEFAULT '{}',
    "error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "automation_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_requests" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "location_id" UUID,
    "recipient_name" TEXT NOT NULL,
    "recipient_contact" TEXT NOT NULL,
    "channel" "ReviewRequestChannel" NOT NULL,
    "message" TEXT NOT NULL,
    "consent_confirmed_at" TIMESTAMPTZ(6) NOT NULL,
    "status" "ReviewRequestStatus" NOT NULL DEFAULT 'SENT',
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "review_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_request_status_events" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "review_request_id" UUID NOT NULL,
    "status" "ReviewRequestStatus" NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "review_request_status_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_preferences" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "membership_id" UUID NOT NULL,
    "preferences" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_events" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "actor_user_id" UUID,
    "action" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" UUID,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "request_id" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "accounts_user_id_idx" ON "accounts"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "accounts_provider_provider_account_id_key" ON "accounts"("provider", "provider_account_id");

-- CreateIndex
CREATE UNIQUE INDEX "verification_tokens_token_key" ON "verification_tokens"("token");

-- CreateIndex
CREATE UNIQUE INDEX "verification_tokens_identifier_token_key" ON "verification_tokens"("identifier", "token");

-- CreateIndex
CREATE UNIQUE INDEX "capability_tokens_token_hash_key" ON "capability_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "capability_tokens_purpose_target_id_idx" ON "capability_tokens"("purpose", "target_id");

-- CreateIndex
CREATE UNIQUE INDEX "organizations_slug_key" ON "organizations"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "organization_settings_organization_id_key" ON "organization_settings"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "organization_settings_organization_id_id_key" ON "organization_settings"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "onboarding_progress_organization_id_key" ON "onboarding_progress"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "onboarding_progress_organization_id_id_key" ON "onboarding_progress"("organization_id", "id");

-- CreateIndex
CREATE INDEX "memberships_user_id_status_idx" ON "memberships"("user_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "memberships_organization_id_user_id_key" ON "memberships"("organization_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "memberships_organization_id_id_key" ON "memberships"("organization_id", "id");

-- CreateIndex
CREATE INDEX "invitations_organization_id_status_expires_at_idx" ON "invitations"("organization_id", "status", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "invitations_organization_id_email_status_key" ON "invitations"("organization_id", "email", "status");

-- CreateIndex
CREATE UNIQUE INDEX "invitations_organization_id_id_key" ON "invitations"("organization_id", "id");

-- CreateIndex
CREATE INDEX "locations_organization_id_is_active_name_idx" ON "locations"("organization_id", "is_active", "name");

-- CreateIndex
CREATE UNIQUE INDEX "locations_organization_id_id_key" ON "locations"("organization_id", "id");

-- CreateIndex
CREATE INDEX "feedback_items_organization_id_status_published_at_idx" ON "feedback_items"("organization_id", "status", "published_at");

-- CreateIndex
CREATE INDEX "feedback_items_organization_id_location_id_published_at_idx" ON "feedback_items"("organization_id", "location_id", "published_at");

-- CreateIndex
CREATE INDEX "feedback_items_organization_id_assignee_membership_id_statu_idx" ON "feedback_items"("organization_id", "assignee_membership_id", "status");

-- CreateIndex
CREATE INDEX "feedback_items_organization_id_type_source_published_at_idx" ON "feedback_items"("organization_id", "type", "source", "published_at");

-- CreateIndex
CREATE UNIQUE INDEX "feedback_items_organization_id_source_external_id_key" ON "feedback_items"("organization_id", "source", "external_id");

-- CreateIndex
CREATE UNIQUE INDEX "feedback_items_organization_id_id_key" ON "feedback_items"("organization_id", "id");

-- CreateIndex
CREATE INDEX "feedback_assignment_events_organization_id_feedback_item_id_idx" ON "feedback_assignment_events"("organization_id", "feedback_item_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "feedback_assignment_events_organization_id_id_key" ON "feedback_assignment_events"("organization_id", "id");

-- CreateIndex
CREATE INDEX "internal_notes_organization_id_feedback_item_id_created_at_idx" ON "internal_notes"("organization_id", "feedback_item_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "internal_notes_organization_id_id_key" ON "internal_notes"("organization_id", "id");

-- CreateIndex
CREATE INDEX "feedback_analyses_organization_id_sentiment_level_created_a_idx" ON "feedback_analyses"("organization_id", "sentiment_level", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "feedback_analyses_organization_id_feedback_item_id_version_key" ON "feedback_analyses"("organization_id", "feedback_item_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "feedback_analyses_organization_id_id_key" ON "feedback_analyses"("organization_id", "id");

-- CreateIndex
CREATE INDEX "response_drafts_organization_id_feedback_item_id_variant_re_idx" ON "response_drafts"("organization_id", "feedback_item_id", "variant", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "response_drafts_organization_id_feedback_item_id_revision_key" ON "response_drafts"("organization_id", "feedback_item_id", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "response_drafts_organization_id_id_key" ON "response_drafts"("organization_id", "id");

-- CreateIndex
CREATE INDEX "published_responses_organization_id_feedback_item_id_status_idx" ON "published_responses"("organization_id", "feedback_item_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "published_responses_organization_id_idempotency_key_key" ON "published_responses"("organization_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "published_responses_organization_id_id_key" ON "published_responses"("organization_id", "id");

-- CreateIndex
CREATE INDEX "reputation_score_snapshots_organization_id_location_id_calc_idx" ON "reputation_score_snapshots"("organization_id", "location_id", "calculated_at");

-- CreateIndex
CREATE UNIQUE INDEX "reputation_score_snapshots_organization_id_location_id_form_key" ON "reputation_score_snapshots"("organization_id", "location_id", "formula_version", "window_start", "window_end");

-- CreateIndex
CREATE UNIQUE INDEX "reputation_score_snapshots_organization_id_id_key" ON "reputation_score_snapshots"("organization_id", "id");

-- CreateIndex
CREATE INDEX "insight_cards_organization_id_location_id_type_is_active_idx" ON "insight_cards"("organization_id", "location_id", "type", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "insight_cards_organization_id_id_key" ON "insight_cards"("organization_id", "id");

-- CreateIndex
CREATE INDEX "connector_connections_organization_id_state_idx" ON "connector_connections"("organization_id", "state");

-- CreateIndex
CREATE UNIQUE INDEX "connector_connections_organization_id_source_label_key" ON "connector_connections"("organization_id", "source", "label");

-- CreateIndex
CREATE UNIQUE INDEX "connector_connections_organization_id_id_key" ON "connector_connections"("organization_id", "id");

-- CreateIndex
CREATE INDEX "connector_sync_runs_organization_id_connector_connection_id_idx" ON "connector_sync_runs"("organization_id", "connector_connection_id", "started_at");

-- CreateIndex
CREATE UNIQUE INDEX "connector_sync_runs_organization_id_id_key" ON "connector_sync_runs"("organization_id", "id");

-- CreateIndex
CREATE INDEX "alert_rules_organization_id_enabled_severity_idx" ON "alert_rules"("organization_id", "enabled", "severity");

-- CreateIndex
CREATE UNIQUE INDEX "alert_rules_organization_id_name_key" ON "alert_rules"("organization_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "alert_rules_organization_id_id_key" ON "alert_rules"("organization_id", "id");

-- CreateIndex
CREATE INDEX "alerts_organization_id_status_severity_created_at_idx" ON "alerts"("organization_id", "status", "severity", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "alerts_organization_id_dedupe_key_key" ON "alerts"("organization_id", "dedupe_key");

-- CreateIndex
CREATE UNIQUE INDEX "alerts_organization_id_id_key" ON "alerts"("organization_id", "id");

-- CreateIndex
CREATE INDEX "automation_rules_organization_id_enabled_position_idx" ON "automation_rules"("organization_id", "enabled", "position");

-- CreateIndex
CREATE UNIQUE INDEX "automation_rules_organization_id_position_key" ON "automation_rules"("organization_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "automation_rules_organization_id_id_key" ON "automation_rules"("organization_id", "id");

-- CreateIndex
CREATE INDEX "automation_runs_organization_id_feedback_item_id_created_at_idx" ON "automation_runs"("organization_id", "feedback_item_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "automation_runs_organization_id_automation_rule_id_feedback_key" ON "automation_runs"("organization_id", "automation_rule_id", "feedback_item_id", "trigger_version");

-- CreateIndex
CREATE UNIQUE INDEX "automation_runs_organization_id_id_key" ON "automation_runs"("organization_id", "id");

-- CreateIndex
CREATE INDEX "review_requests_organization_id_status_created_at_idx" ON "review_requests"("organization_id", "status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "review_requests_organization_id_id_key" ON "review_requests"("organization_id", "id");

-- CreateIndex
CREATE INDEX "review_request_status_events_organization_id_review_request_idx" ON "review_request_status_events"("organization_id", "review_request_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "review_request_status_events_organization_id_review_request_key" ON "review_request_status_events"("organization_id", "review_request_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "review_request_status_events_organization_id_id_key" ON "review_request_status_events"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "notification_preferences_organization_id_membership_id_key" ON "notification_preferences"("organization_id", "membership_id");

-- CreateIndex
CREATE UNIQUE INDEX "notification_preferences_organization_id_id_key" ON "notification_preferences"("organization_id", "id");

-- CreateIndex
CREATE INDEX "audit_events_organization_id_created_at_idx" ON "audit_events"("organization_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_events_organization_id_target_type_target_id_idx" ON "audit_events"("organization_id", "target_type", "target_id");

-- CreateIndex
CREATE UNIQUE INDEX "audit_events_organization_id_id_key" ON "audit_events"("organization_id", "id");

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Tenant integrity, runtime role, and RLS are intentionally hand-authored. Prisma
-- does not model PostgreSQL RLS policies or composite foreign keys.

ALTER TABLE "organization_settings" ADD CONSTRAINT "organization_settings_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "onboarding_progress" ADD CONSTRAINT "onboarding_progress_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "locations" ADD CONSTRAINT "locations_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "feedback_items" ADD CONSTRAINT "feedback_items_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "feedback_items" ADD CONSTRAINT "feedback_items_location_tenant_fkey" FOREIGN KEY ("organization_id", "location_id") REFERENCES "locations"("organization_id", "id") ON DELETE RESTRICT;
ALTER TABLE "feedback_items" ADD CONSTRAINT "feedback_items_assignee_tenant_fkey" FOREIGN KEY ("organization_id", "assignee_membership_id") REFERENCES "memberships"("organization_id", "id") ON DELETE RESTRICT;
ALTER TABLE "feedback_assignment_events" ADD CONSTRAINT "assignment_event_feedback_tenant_fkey" FOREIGN KEY ("organization_id", "feedback_item_id") REFERENCES "feedback_items"("organization_id", "id") ON DELETE CASCADE;
ALTER TABLE "feedback_assignment_events" ADD CONSTRAINT "assignment_event_assignee_tenant_fkey" FOREIGN KEY ("organization_id", "assigned_membership_id") REFERENCES "memberships"("organization_id", "id") ON DELETE RESTRICT;
ALTER TABLE "feedback_assignment_events" ADD CONSTRAINT "assignment_event_actor_tenant_fkey" FOREIGN KEY ("organization_id", "actor_membership_id") REFERENCES "memberships"("organization_id", "id") ON DELETE RESTRICT;
ALTER TABLE "internal_notes" ADD CONSTRAINT "internal_notes_feedback_tenant_fkey" FOREIGN KEY ("organization_id", "feedback_item_id") REFERENCES "feedback_items"("organization_id", "id") ON DELETE CASCADE;
ALTER TABLE "internal_notes" ADD CONSTRAINT "internal_notes_author_tenant_fkey" FOREIGN KEY ("organization_id", "author_membership_id") REFERENCES "memberships"("organization_id", "id") ON DELETE RESTRICT;
ALTER TABLE "feedback_analyses" ADD CONSTRAINT "feedback_analyses_feedback_tenant_fkey" FOREIGN KEY ("organization_id", "feedback_item_id") REFERENCES "feedback_items"("organization_id", "id") ON DELETE CASCADE;
ALTER TABLE "response_drafts" ADD CONSTRAINT "response_drafts_feedback_tenant_fkey" FOREIGN KEY ("organization_id", "feedback_item_id") REFERENCES "feedback_items"("organization_id", "id") ON DELETE CASCADE;
ALTER TABLE "response_drafts" ADD CONSTRAINT "response_drafts_author_tenant_fkey" FOREIGN KEY ("organization_id", "author_membership_id") REFERENCES "memberships"("organization_id", "id") ON DELETE RESTRICT;
ALTER TABLE "published_responses" ADD CONSTRAINT "published_responses_feedback_tenant_fkey" FOREIGN KEY ("organization_id", "feedback_item_id") REFERENCES "feedback_items"("organization_id", "id") ON DELETE RESTRICT;
ALTER TABLE "published_responses" ADD CONSTRAINT "published_responses_draft_tenant_fkey" FOREIGN KEY ("organization_id", "response_draft_id") REFERENCES "response_drafts"("organization_id", "id") ON DELETE RESTRICT;
ALTER TABLE "reputation_score_snapshots" ADD CONSTRAINT "score_snapshots_location_tenant_fkey" FOREIGN KEY ("organization_id", "location_id") REFERENCES "locations"("organization_id", "id") ON DELETE RESTRICT;
ALTER TABLE "insight_cards" ADD CONSTRAINT "insight_cards_location_tenant_fkey" FOREIGN KEY ("organization_id", "location_id") REFERENCES "locations"("organization_id", "id") ON DELETE RESTRICT;
ALTER TABLE "connector_connections" ADD CONSTRAINT "connector_connections_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "connector_connections" ADD CONSTRAINT "connector_connections_location_tenant_fkey" FOREIGN KEY ("organization_id", "location_id") REFERENCES "locations"("organization_id", "id") ON DELETE RESTRICT;
ALTER TABLE "connector_sync_runs" ADD CONSTRAINT "connector_sync_runs_connection_tenant_fkey" FOREIGN KEY ("organization_id", "connector_connection_id") REFERENCES "connector_connections"("organization_id", "id") ON DELETE CASCADE;
ALTER TABLE "alert_rules" ADD CONSTRAINT "alert_rules_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_rule_tenant_fkey" FOREIGN KEY ("organization_id", "alert_rule_id") REFERENCES "alert_rules"("organization_id", "id") ON DELETE RESTRICT;
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_feedback_tenant_fkey" FOREIGN KEY ("organization_id", "feedback_item_id") REFERENCES "feedback_items"("organization_id", "id") ON DELETE RESTRICT;
ALTER TABLE "automation_rules" ADD CONSTRAINT "automation_rules_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_rule_tenant_fkey" FOREIGN KEY ("organization_id", "automation_rule_id") REFERENCES "automation_rules"("organization_id", "id") ON DELETE CASCADE;
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_feedback_tenant_fkey" FOREIGN KEY ("organization_id", "feedback_item_id") REFERENCES "feedback_items"("organization_id", "id") ON DELETE CASCADE;
ALTER TABLE "review_requests" ADD CONSTRAINT "review_requests_location_tenant_fkey" FOREIGN KEY ("organization_id", "location_id") REFERENCES "locations"("organization_id", "id") ON DELETE RESTRICT;
ALTER TABLE "review_request_status_events" ADD CONSTRAINT "request_status_events_request_tenant_fkey" FOREIGN KEY ("organization_id", "review_request_id") REFERENCES "review_requests"("organization_id", "id") ON DELETE CASCADE;
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_member_tenant_fkey" FOREIGN KEY ("organization_id", "membership_id") REFERENCES "memberships"("organization_id", "id") ON DELETE CASCADE;
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_organization_tenant_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;

ALTER TABLE "users" ADD CONSTRAINT "users_failed_login_count_nonnegative" CHECK ("failed_login_count" >= 0);
ALTER TABLE "onboarding_progress" ADD CONSTRAINT "onboarding_progress_step_range" CHECK ("current_step" BETWEEN 1 AND 6);
ALTER TABLE "feedback_items" ADD CONSTRAINT "feedback_items_rating_by_type" CHECK (("type" = 'REVIEW' AND "rating" BETWEEN 1 AND 5) OR ("type" = 'SOCIAL_COMMENT' AND "rating" IS NULL));
ALTER TABLE "feedback_items" ADD CONSTRAINT "feedback_items_version_nonnegative" CHECK ("version" >= 0);
ALTER TABLE "feedback_analyses" ADD CONSTRAINT "feedback_analyses_sentiment_range" CHECK ("sentiment_score" BETWEEN -100 AND 100);
ALTER TABLE "feedback_analyses" ADD CONSTRAINT "feedback_analyses_sentiment_level_consistent" CHECK (("sentiment_score" BETWEEN -100 AND -60 AND "sentiment_level" = 'VERY_NEGATIVE') OR ("sentiment_score" BETWEEN -59 AND -20 AND "sentiment_level" = 'NEGATIVE') OR ("sentiment_score" BETWEEN -19 AND 19 AND "sentiment_level" = 'NEUTRAL') OR ("sentiment_score" BETWEEN 20 AND 59 AND "sentiment_level" = 'POSITIVE') OR ("sentiment_score" BETWEEN 60 AND 100 AND "sentiment_level" = 'VERY_POSITIVE'));
ALTER TABLE "response_drafts" ADD CONSTRAINT "response_drafts_revision_positive" CHECK ("revision" > 0);
ALTER TABLE "reputation_score_snapshots" ADD CONSTRAINT "score_snapshots_window_order" CHECK ("window_end" > "window_start");
ALTER TABLE "reputation_score_snapshots" ADD CONSTRAINT "score_snapshots_total_range" CHECK ("total" BETWEEN 0 AND 100 AND ("previous_total" IS NULL OR "previous_total" BETWEEN 0 AND 100));
ALTER TABLE "connector_sync_runs" ADD CONSTRAINT "connector_sync_runs_counts_nonnegative" CHECK ("imported_count" >= 0 AND "skipped_count" >= 0);
ALTER TABLE "automation_rules" ADD CONSTRAINT "automation_rules_position_nonnegative" CHECK ("position" >= 0);
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_expiry_after_creation" CHECK ("expires_at" > "created_at");
ALTER TABLE "capability_tokens" ADD CONSTRAINT "capability_tokens_expiry_after_creation" CHECK ("expires_at" > "created_at");

CREATE OR REPLACE FUNCTION "enforce_review_status_transition"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status <> OLD.status AND NOT (
    (OLD.status = 'NEW' AND NEW.status IN ('ASSIGNED', 'DRAFTING', 'ESCALATED', 'RESOLVED')) OR
    (OLD.status = 'ASSIGNED' AND NEW.status IN ('DRAFTING', 'ESCALATED', 'RESOLVED')) OR
    (OLD.status = 'DRAFTING' AND NEW.status IN ('AWAITING_APPROVAL', 'RESPONDED', 'ESCALATED')) OR
    (OLD.status = 'AWAITING_APPROVAL' AND NEW.status IN ('DRAFTING', 'RESPONDED', 'ESCALATED')) OR
    (OLD.status = 'RESPONDED' AND NEW.status IN ('RESOLVED', 'ESCALATED')) OR
    (OLD.status = 'ESCALATED' AND NEW.status IN ('ASSIGNED', 'DRAFTING', 'RESOLVED'))
  ) THEN
    RAISE EXCEPTION 'invalid review status transition: % -> %', OLD.status, NEW.status USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "feedback_items_status_transition" BEFORE UPDATE OF "status" ON "feedback_items" FOR EACH ROW EXECUTE FUNCTION "enforce_review_status_transition"();

CREATE OR REPLACE FUNCTION "enforce_request_status_transition"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE old_order integer; new_order integer;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status <> OLD.status THEN
    old_order := array_position(ARRAY['SENT', 'DELIVERED', 'CLICKED', 'REVIEW_RECEIVED'], OLD.status::text);
    new_order := array_position(ARRAY['SENT', 'DELIVERED', 'CLICKED', 'REVIEW_RECEIVED'], NEW.status::text);
    IF new_order <> old_order + 1 THEN
      RAISE EXCEPTION 'invalid review request status transition: % -> %', OLD.status, NEW.status USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "review_requests_status_transition" BEFORE UPDATE OF "status" ON "review_requests" FOR EACH ROW EXECUTE FUNCTION "enforce_request_status_transition"();

CREATE OR REPLACE FUNCTION "enforce_published_response_acknowledgement"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'PUBLISHED' AND NEW.response_draft_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM response_drafts
    WHERE organization_id = NEW.organization_id
      AND id = NEW.response_draft_id
      AND cardinality(safety_flags) > 0
      AND acknowledged_at IS NULL
  ) THEN
    RAISE EXCEPTION 'flagged response drafts require acknowledgement before publishing' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "published_responses_require_acknowledgement" BEFORE INSERT OR UPDATE OF "status", "response_draft_id" ON "published_responses" FOR EACH ROW EXECUTE FUNCTION "enforce_published_response_acknowledgement"();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'homeservices_app') THEN
    CREATE ROLE homeservices_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  ELSIF EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = 'homeservices_app' AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'homeservices_app must not be a superuser or have BYPASSRLS';
  END IF;
END;
$$;
GRANT homeservices_app TO CURRENT_USER;
GRANT USAGE ON SCHEMA public TO homeservices_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO homeservices_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "organizations", "organization_settings", "onboarding_progress", "memberships", "invitations", "locations", "feedback_items", "feedback_assignment_events", "internal_notes", "feedback_analyses", "response_drafts", "published_responses", "reputation_score_snapshots", "insight_cards", "connector_connections", "connector_sync_runs", "alert_rules", "alerts", "automation_rules", "automation_runs", "review_requests", "review_request_status_events", "notification_preferences", "audit_events" TO homeservices_app;
REVOKE ALL ON TABLE "users", "accounts", "verification_tokens", "capability_tokens" FROM homeservices_app;

CREATE OR REPLACE FUNCTION "app_context_uuid"(setting_name text) RETURNS uuid
LANGUAGE plpgsql STABLE AS $$
BEGIN
  RETURN NULLIF(current_setting(setting_name, true), '')::uuid;
EXCEPTION WHEN invalid_text_representation THEN
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION "app_has_active_membership"(target_organization_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM memberships
    WHERE organization_id = target_organization_id
      AND user_id = app_context_uuid('app.user_id')
      AND status = 'ACTIVE'
  );
$$;
GRANT EXECUTE ON FUNCTION "app_context_uuid"(text), "app_has_active_membership"(uuid) TO homeservices_app;

ALTER TABLE "organizations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "organizations" FORCE ROW LEVEL SECURITY;
CREATE POLICY "organization_tenant_isolation" ON "organizations"
  USING (id = app_context_uuid('app.organization_id') AND app_has_active_membership(id))
  WITH CHECK (id = app_context_uuid('app.organization_id') AND app_context_uuid('app.user_id') IS NOT NULL);

DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'organization_settings', 'onboarding_progress', 'memberships', 'invitations', 'locations',
    'feedback_items', 'feedback_assignment_events', 'internal_notes', 'feedback_analyses',
    'response_drafts', 'published_responses', 'reputation_score_snapshots', 'insight_cards',
    'connector_connections', 'connector_sync_runs', 'alert_rules', 'alerts', 'automation_rules',
    'automation_runs', 'review_requests', 'review_request_status_events', 'notification_preferences',
    'audit_events'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);
    IF table_name = 'memberships' THEN
      EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (organization_id = app_context_uuid(''app.organization_id'') AND user_id = app_context_uuid(''app.user_id'')) WITH CHECK (organization_id = app_context_uuid(''app.organization_id'') AND user_id = app_context_uuid(''app.user_id''))', table_name);
    ELSE
      EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (organization_id = app_context_uuid(''app.organization_id'') AND app_has_active_membership(organization_id)) WITH CHECK (organization_id = app_context_uuid(''app.organization_id'') AND app_has_active_membership(organization_id))', table_name);
    END IF;
  END LOOP;
END;
$$;

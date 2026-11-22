CREATE TYPE "public"."approval_status" AS ENUM('active', 'expired', 'renewed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."catalog_status" AS ENUM('draft', 'published', 'archived');--> statement-breakpoint
CREATE TYPE "public"."claim_channel" AS ENUM('personal_area', 'email', 'mail', 'district_clinic', 'shikum_me', 'other');--> statement-breakpoint
CREATE TYPE "public"."claim_status" AS ENUM('draft', 'ready', 'submitted', 'in_review', 'needs_completion', 'approved', 'partially_paid', 'paid', 'closed', 'rejected', 'appealed');--> statement-breakpoint
CREATE TYPE "public"."contact_kind" AS ENUM('phone', 'fax', 'email', 'url', 'address');--> statement-breakpoint
CREATE TYPE "public"."document_kind" AS ENUM('receipt', 'approval', 'payslip', 'letter', 'form', 'other');--> statement-breakpoint
CREATE TYPE "public"."expected_status" AS ENUM('known', 'unknown', 'over_quota', 'over_cap');--> statement-breakpoint
CREATE TYPE "public"."expense_status" AS ENUM('pending_submission', 'in_claim', 'not_for_submission', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."family_relation" AS ENUM('self', 'spouse', 'child', 'parent', 'sibling', 'other');--> statement-breakpoint
CREATE TYPE "public"."gap_reason" AS ENUM('rate_cap', 'annual_cap', 'over_quota', 'in_transit', 'missing_document', 'wrong_classification', 'unknown');--> statement-breakpoint
CREATE TYPE "public"."household_entitlement_state" AS ENUM('active', 'inactive', 'to_check', 'dismissed');--> statement-breakpoint
CREATE TYPE "public"."inquiry_channel" AS ENUM('phone', 'email', 'visit', 'personal_area');--> statement-breakpoint
CREATE TYPE "public"."payment_model" AS ENUM('claim_refund', 'direct_provider', 'annual_wallet', 'automatic_grant', 'passive_discount', 'loan_or_large_grant', 'event_grant');--> statement-breakpoint
CREATE TYPE "public"."payment_source" AS ENUM('payslip', 'bank_transfer', 'direct_provider', 'wallet');--> statement-breakpoint
CREATE TYPE "public"."provider_kind" AS ENUM('therapist', 'daycare', 'afterschool', 'camp', 'clinic', 'pharmacy', 'supplier', 'other');--> statement-breakpoint
CREATE TYPE "public"."rate_unit" AS ENUM('per_session', 'per_hour', 'per_month', 'per_year', 'one_time', 'percent', 'per_day', 'per_night');--> statement-breakpoint
CREATE TYPE "public"."review_kind" AS ENUM('changed', 'new', 'missing');--> statement-breakpoint
CREATE TYPE "public"."review_status" AS ENUM('open', 'resolved');--> statement-breakpoint
CREATE TYPE "public"."task_priority" AS ENUM('low', 'normal', 'high');--> statement-breakpoint
CREATE TYPE "public"."task_source" AS ENUM('manual', 'system');--> statement-breakpoint
CREATE TYPE "public"."task_status" AS ENUM('open', 'done', 'snoozed');--> statement-breakpoint
CREATE TYPE "public"."vat_mode" AS ENUM('included', 'excluded', 'unknown');--> statement-breakpoint
CREATE TABLE "eligibility_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"disability_percent" integer,
	"special_rating_100plus" boolean DEFAULT false NOT NULL,
	"injury_types" text[] DEFAULT '{}' NOT NULL,
	"recognized_at" date,
	"recognized_before_1996" boolean DEFAULT false NOT NULL,
	"benefit_types" text[] DEFAULT '{}' NOT NULL,
	"district" text,
	"is_single_parent" boolean DEFAULT false NOT NULL,
	"notes" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "family_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"name" text NOT NULL,
	"relation" "family_relation" NOT NULL,
	"birth_date" date,
	"school_grade_override" integer,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "catalog_review_queue" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_id" uuid,
	"kind" "review_kind" NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" "review_status" DEFAULT 'open' NOT NULL,
	"resolved_by" text,
	"resolved_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "entitlement_citations" (
	"entitlement_id" uuid NOT NULL,
	"citation_id" uuid NOT NULL,
	CONSTRAINT "entitlement_citations_entitlement_id_citation_id_pk" PRIMARY KEY("entitlement_id","citation_id")
);
--> statement-breakpoint
CREATE TABLE "entitlement_rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entitlement_id" uuid NOT NULL,
	"label_he" text NOT NULL,
	"amount_agorot" bigint,
	"unit" "rate_unit" NOT NULL,
	"vat" "vat_mode" DEFAULT 'unknown' NOT NULL,
	"subcategory" text,
	"valid_from" date,
	"valid_to" date,
	"citation_id" uuid,
	"created_by" text DEFAULT 'import' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "entitlements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name_he" text NOT NULL,
	"area" text NOT NULL,
	"payment_model" "payment_model" NOT NULL,
	"summary_he" text DEFAULT '' NOT NULL,
	"eligibility_he" text DEFAULT '' NOT NULL,
	"eligibility_rules" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"required_documents_he" text[] DEFAULT '{}' NOT NULL,
	"how_to_apply_he" text DEFAULT '' NOT NULL,
	"submission_channel" text,
	"deadline_he" text,
	"deadline_rule" jsonb,
	"pays_in_month" integer,
	"payslip_code" text,
	"prior_approval_required" boolean,
	"status" "catalog_status" DEFAULT 'draft' NOT NULL,
	"verified" boolean DEFAULT false NOT NULL,
	"notes_he" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "official_contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"label_he" text NOT NULL,
	"kind" "contact_kind" NOT NULL,
	"value" text NOT NULL,
	"hours_he" text,
	"district" text,
	"citation_id" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "official_sources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"url" text NOT NULL,
	"title" text,
	"type" text,
	"fetched_at" timestamp,
	"content_sha256" text,
	"text_path" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payslip_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"label_he" text NOT NULL,
	"description_he" text,
	"citation_id" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "source_citations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_id" uuid NOT NULL,
	"quote_he" text NOT NULL,
	"quote_key" text NOT NULL,
	"fetched_at" timestamp,
	"content_sha256" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "approvals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"entitlement_id" uuid NOT NULL,
	"provider_id" uuid,
	"family_member_id" uuid,
	"approval_number" text,
	"issued_at" date,
	"valid_until" date,
	"quota_units" integer,
	"quota_amount_agorot" bigint,
	"status" "approval_status" DEFAULT 'active' NOT NULL,
	"notes" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "claim_expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"claim_id" uuid NOT NULL,
	"expense_id" uuid NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "claim_status_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"claim_id" uuid NOT NULL,
	"from_status" "claim_status",
	"to_status" "claim_status" NOT NULL,
	"at" timestamp DEFAULT now() NOT NULL,
	"actor_user_id" text,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "claims" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"provider_id" uuid,
	"entitlement_id" uuid,
	"period_label" text,
	"channel" "claim_channel",
	"mod_reference_number" text,
	"submitted_at" timestamp,
	"status" "claim_status" DEFAULT 'draft' NOT NULL,
	"status_changed_at" timestamp DEFAULT now() NOT NULL,
	"requested_agorot" bigint DEFAULT 0 NOT NULL,
	"expected_agorot" bigint,
	"gap_reason" "gap_reason",
	"gap_note" text,
	"notes" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"kind" "document_kind" DEFAULT 'other' NOT NULL,
	"storage_key" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer DEFAULT 0 NOT NULL,
	"sha256" text NOT NULL,
	"original_name" text,
	"encrypted" boolean DEFAULT true NOT NULL,
	"entity_type" text,
	"entity_id" uuid,
	"uploaded_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"family_member_id" uuid NOT NULL,
	"provider_id" uuid NOT NULL,
	"entitlement_id" uuid NOT NULL,
	"service_date" date NOT NULL,
	"period_from" date,
	"period_to" date,
	"units" integer DEFAULT 1 NOT NULL,
	"session_dates" date[] DEFAULT '{}' NOT NULL,
	"amount_paid_agorot" bigint NOT NULL,
	"vat_included" boolean DEFAULT true NOT NULL,
	"receipt_number" text,
	"expected_refund_agorot" bigint,
	"expected_status" "expected_status" DEFAULT 'unknown' NOT NULL,
	"expected_explanation_he" text,
	"expected_breakdown" jsonb,
	"status" "expense_status" DEFAULT 'pending_submission' NOT NULL,
	"notes" text,
	"ocr_raw" jsonb,
	"dedupe_hash" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "household_entitlements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"entitlement_id" uuid NOT NULL,
	"state" "household_entitlement_state" DEFAULT 'to_check' NOT NULL,
	"wallet_balance_agorot" bigint,
	"wallet_year" integer,
	"notes" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inquiries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"claim_id" uuid,
	"topic" text NOT NULL,
	"channel" "inquiry_channel" DEFAULT 'phone' NOT NULL,
	"occurred_at" timestamp DEFAULT now() NOT NULL,
	"contact_name" text,
	"summary" text,
	"follow_up_on" date,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment_allocations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"payment_id" uuid NOT NULL,
	"claim_id" uuid,
	"entitlement_id" uuid,
	"amount_agorot" bigint NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "payment_allocations_target" CHECK ("payment_allocations"."claim_id" is not null or "payment_allocations"."entitlement_id" is not null),
	CONSTRAINT "payment_allocations_amount_positive" CHECK ("payment_allocations"."amount_agorot" > 0)
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"received_on" date NOT NULL,
	"payslip_month" date,
	"amount_agorot" bigint NOT NULL,
	"source" "payment_source" DEFAULT 'payslip' NOT NULL,
	"payslip_line_id" uuid,
	"description" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "payments_amount_positive" CHECK ("payments"."amount_agorot" > 0)
);
--> statement-breakpoint
CREATE TABLE "payslip_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"payslip_id" uuid NOT NULL,
	"code" text,
	"label" text NOT NULL,
	"current_agorot" bigint DEFAULT 0 NOT NULL,
	"diff_agorot" bigint DEFAULT 0 NOT NULL,
	"matched" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payslips" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"month" date NOT NULL,
	"document_id" uuid,
	"parsed" boolean DEFAULT false NOT NULL,
	"total_agorot" bigint,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "providers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" "provider_kind" DEFAULT 'other' NOT NULL,
	"subcategory" text,
	"entitlement_id" uuid,
	"business_number" text,
	"price_per_unit_agorot" bigint,
	"charges_vat" boolean DEFAULT false NOT NULL,
	"learned_rate_agorot" bigint,
	"learned_rate_confirmed_at" timestamp,
	"phone" text,
	"email" text,
	"address" text,
	"notes" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"due_on" date,
	"status" "task_status" DEFAULT 'open' NOT NULL,
	"priority" "task_priority" DEFAULT 'normal' NOT NULL,
	"related_type" text,
	"related_id" uuid,
	"source" "task_source" DEFAULT 'manual' NOT NULL,
	"system_key" text,
	"completed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"actor_user_id" text,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text,
	"before" jsonb,
	"after" jsonb,
	"at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "household_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"email" text NOT NULL,
	"role" "membership_role" DEFAULT 'helper_view' NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"accepted_at" timestamp,
	"invited_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_prefs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"channels" text[] DEFAULT '{"in_app"}' NOT NULL,
	"quiet_hours_start" time DEFAULT '21:00' NOT NULL,
	"quiet_hours_end" time DEFAULT '08:00' NOT NULL,
	"weekly_digest_day" integer DEFAULT 0 NOT NULL,
	"submission_day" integer DEFAULT 23 NOT NULL,
	"muted_kinds" text[] DEFAULT '{}' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"link" text,
	"dedupe_key" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"read_at" timestamp,
	"delivered_channels" text[] DEFAULT '{}' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"user_agent" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "eligibility_profiles" ADD CONSTRAINT "eligibility_profiles_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "family_members" ADD CONSTRAINT "family_members_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_review_queue" ADD CONSTRAINT "catalog_review_queue_source_id_official_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."official_sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entitlement_citations" ADD CONSTRAINT "entitlement_citations_entitlement_id_entitlements_id_fk" FOREIGN KEY ("entitlement_id") REFERENCES "public"."entitlements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entitlement_citations" ADD CONSTRAINT "entitlement_citations_citation_id_source_citations_id_fk" FOREIGN KEY ("citation_id") REFERENCES "public"."source_citations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entitlement_rates" ADD CONSTRAINT "entitlement_rates_entitlement_id_entitlements_id_fk" FOREIGN KEY ("entitlement_id") REFERENCES "public"."entitlements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entitlement_rates" ADD CONSTRAINT "entitlement_rates_citation_id_source_citations_id_fk" FOREIGN KEY ("citation_id") REFERENCES "public"."source_citations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "official_contacts" ADD CONSTRAINT "official_contacts_citation_id_source_citations_id_fk" FOREIGN KEY ("citation_id") REFERENCES "public"."source_citations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payslip_codes" ADD CONSTRAINT "payslip_codes_citation_id_source_citations_id_fk" FOREIGN KEY ("citation_id") REFERENCES "public"."source_citations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_citations" ADD CONSTRAINT "source_citations_source_id_official_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."official_sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_entitlement_id_entitlements_id_fk" FOREIGN KEY ("entitlement_id") REFERENCES "public"."entitlements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_provider_id_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."providers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_family_member_id_family_members_id_fk" FOREIGN KEY ("family_member_id") REFERENCES "public"."family_members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claim_expenses" ADD CONSTRAINT "claim_expenses_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claim_expenses" ADD CONSTRAINT "claim_expenses_claim_id_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."claims"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claim_expenses" ADD CONSTRAINT "claim_expenses_expense_id_expenses_id_fk" FOREIGN KEY ("expense_id") REFERENCES "public"."expenses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claim_status_events" ADD CONSTRAINT "claim_status_events_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claim_status_events" ADD CONSTRAINT "claim_status_events_claim_id_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."claims"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claim_status_events" ADD CONSTRAINT "claim_status_events_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claims" ADD CONSTRAINT "claims_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claims" ADD CONSTRAINT "claims_provider_id_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."providers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claims" ADD CONSTRAINT "claims_entitlement_id_entitlements_id_fk" FOREIGN KEY ("entitlement_id") REFERENCES "public"."entitlements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_uploaded_by_user_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_family_member_id_family_members_id_fk" FOREIGN KEY ("family_member_id") REFERENCES "public"."family_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_provider_id_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."providers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_entitlement_id_entitlements_id_fk" FOREIGN KEY ("entitlement_id") REFERENCES "public"."entitlements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_entitlements" ADD CONSTRAINT "household_entitlements_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_entitlements" ADD CONSTRAINT "household_entitlements_entitlement_id_entitlements_id_fk" FOREIGN KEY ("entitlement_id") REFERENCES "public"."entitlements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inquiries" ADD CONSTRAINT "inquiries_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inquiries" ADD CONSTRAINT "inquiries_claim_id_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."claims"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_claim_id_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."claims"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_entitlement_id_entitlements_id_fk" FOREIGN KEY ("entitlement_id") REFERENCES "public"."entitlements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_payslip_line_id_payslip_lines_id_fk" FOREIGN KEY ("payslip_line_id") REFERENCES "public"."payslip_lines"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payslip_lines" ADD CONSTRAINT "payslip_lines_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payslip_lines" ADD CONSTRAINT "payslip_lines_payslip_id_payslips_id_fk" FOREIGN KEY ("payslip_id") REFERENCES "public"."payslips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payslips" ADD CONSTRAINT "payslips_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payslips" ADD CONSTRAINT "payslips_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "providers" ADD CONSTRAINT "providers_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "providers" ADD CONSTRAINT "providers_entitlement_id_entitlements_id_fk" FOREIGN KEY ("entitlement_id") REFERENCES "public"."entitlements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_invitations" ADD CONSTRAINT "household_invitations_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_invitations" ADD CONSTRAINT "household_invitations_invited_by_user_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_prefs" ADD CONSTRAINT "notification_prefs_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_prefs" ADD CONSTRAINT "notification_prefs_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "eligibility_profiles_household_uq" ON "eligibility_profiles" USING btree ("household_id");--> statement-breakpoint
CREATE INDEX "family_members_household_idx" ON "family_members" USING btree ("household_id","is_active");--> statement-breakpoint
CREATE INDEX "catalog_review_queue_status_idx" ON "catalog_review_queue" USING btree ("status");--> statement-breakpoint
CREATE INDEX "entitlement_rates_entitlement_idx" ON "entitlement_rates" USING btree ("entitlement_id","valid_from");--> statement-breakpoint
CREATE UNIQUE INDEX "entitlements_code_uq" ON "entitlements" USING btree ("code");--> statement-breakpoint
CREATE INDEX "entitlements_area_idx" ON "entitlements" USING btree ("area","status");--> statement-breakpoint
CREATE UNIQUE INDEX "official_contacts_kind_value_uq" ON "official_contacts" USING btree ("kind","value");--> statement-breakpoint
CREATE UNIQUE INDEX "official_sources_url_uq" ON "official_sources" USING btree ("url");--> statement-breakpoint
CREATE UNIQUE INDEX "payslip_codes_code_uq" ON "payslip_codes" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX "source_citations_source_quote_uq" ON "source_citations" USING btree ("source_id","quote_key");--> statement-breakpoint
CREATE INDEX "approvals_household_idx" ON "approvals" USING btree ("household_id","status","valid_until");--> statement-breakpoint
CREATE UNIQUE INDEX "claim_expenses_expense_uq" ON "claim_expenses" USING btree ("expense_id");--> statement-breakpoint
CREATE INDEX "claim_expenses_claim_idx" ON "claim_expenses" USING btree ("claim_id");--> statement-breakpoint
CREATE INDEX "claim_status_events_claim_idx" ON "claim_status_events" USING btree ("claim_id","at");--> statement-breakpoint
CREATE INDEX "claims_household_status_idx" ON "claims" USING btree ("household_id","status");--> statement-breakpoint
CREATE INDEX "claims_provider_idx" ON "claims" USING btree ("provider_id");--> statement-breakpoint
CREATE INDEX "documents_household_idx" ON "documents" USING btree ("household_id","kind");--> statement-breakpoint
CREATE INDEX "documents_entity_idx" ON "documents" USING btree ("household_id","entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "expenses_household_status_idx" ON "expenses" USING btree ("household_id","status");--> statement-breakpoint
CREATE INDEX "expenses_household_service_date_idx" ON "expenses" USING btree ("household_id","service_date");--> statement-breakpoint
CREATE INDEX "expenses_provider_idx" ON "expenses" USING btree ("provider_id");--> statement-breakpoint
CREATE INDEX "expenses_member_idx" ON "expenses" USING btree ("family_member_id");--> statement-breakpoint
CREATE UNIQUE INDEX "expenses_household_dedupe_uq" ON "expenses" USING btree ("household_id","dedupe_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "household_entitlements_uq" ON "household_entitlements" USING btree ("household_id","entitlement_id");--> statement-breakpoint
CREATE INDEX "inquiries_household_idx" ON "inquiries" USING btree ("household_id","occurred_at");--> statement-breakpoint
CREATE INDEX "payment_allocations_payment_idx" ON "payment_allocations" USING btree ("payment_id");--> statement-breakpoint
CREATE INDEX "payment_allocations_claim_idx" ON "payment_allocations" USING btree ("claim_id");--> statement-breakpoint
CREATE INDEX "payments_household_received_idx" ON "payments" USING btree ("household_id","received_on");--> statement-breakpoint
CREATE INDEX "payslip_lines_payslip_idx" ON "payslip_lines" USING btree ("payslip_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payslips_household_month_uq" ON "payslips" USING btree ("household_id","month");--> statement-breakpoint
CREATE INDEX "providers_household_idx" ON "providers" USING btree ("household_id","is_active");--> statement-breakpoint
CREATE INDEX "tasks_household_status_idx" ON "tasks" USING btree ("household_id","status","due_on");--> statement-breakpoint
CREATE UNIQUE INDEX "tasks_household_system_key_uq" ON "tasks" USING btree ("household_id","system_key");--> statement-breakpoint
CREATE INDEX "audit_log_household_idx" ON "audit_log" USING btree ("household_id","at");--> statement-breakpoint
CREATE INDEX "audit_log_entity_idx" ON "audit_log" USING btree ("household_id","entity_type","entity_id");--> statement-breakpoint
CREATE UNIQUE INDEX "household_invitations_token_uq" ON "household_invitations" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "household_invitations_household_idx" ON "household_invitations" USING btree ("household_id");--> statement-breakpoint
CREATE UNIQUE INDEX "notification_prefs_user_household_uq" ON "notification_prefs" USING btree ("household_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_user_dedupe_uq" ON "notifications" USING btree ("household_id","user_id","dedupe_key");--> statement-breakpoint
CREATE INDEX "notifications_user_idx" ON "notifications" USING btree ("user_id","read_at","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "push_subscriptions_endpoint_uq" ON "push_subscriptions" USING btree ("endpoint");--> statement-breakpoint
CREATE INDEX "push_subscriptions_user_idx" ON "push_subscriptions" USING btree ("user_id");
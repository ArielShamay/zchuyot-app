CREATE TABLE "platform_audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" text NOT NULL,
	"actor_role" text,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text,
	"details" jsonb,
	"at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "entitlements" ADD COLUMN "verified_by" text;--> statement-breakpoint
ALTER TABLE "entitlements" ADD COLUMN "verified_at" timestamp;--> statement-breakpoint
CREATE INDEX "platform_audit_entity_idx" ON "platform_audit_log" USING btree ("entity_type","entity_id","at");--> statement-breakpoint
CREATE INDEX "platform_audit_at_idx" ON "platform_audit_log" USING btree ("at");--> statement-breakpoint
ALTER TABLE "entitlements" ADD CONSTRAINT "entitlements_verified_by_user_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
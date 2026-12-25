ALTER TABLE "appointments" ADD COLUMN "override_reason" text;--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "overridden_rules" text[];--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "overridden_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_override_columns_check" CHECK (("appointments"."override_reason" IS NULL) = ("appointments"."overridden_rules" IS NULL) AND ("appointments"."override_reason" IS NULL) = ("appointments"."overridden_at" IS NULL));
ALTER TABLE "appointments" ADD COLUMN "override_reason" text;--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "overridden_rules" text[];--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "overridden_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_override_columns_check" CHECK (("appointments"."override_reason" IS NULL) = ("appointments"."overridden_rules" IS NULL) AND ("appointments"."override_reason" IS NULL) = ("appointments"."overridden_at" IS NULL));--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_overridden_rules_check" CHECK ("appointments"."overridden_rules" <@ ARRAY['TOO_SOON', 'BEYOND_HORIZON', 'CLINIC_BLOCKED', 'PROFESSIONAL_BLOCKED', 'OUTSIDE_WORKING_HOURS']::text[]);--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_override_reason_check" CHECK (char_length(btrim("appointments"."override_reason", E' \t\n\x0B\f\r')) BETWEEN 3 AND 200);

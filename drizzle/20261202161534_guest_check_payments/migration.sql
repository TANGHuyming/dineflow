ALTER TABLE "bill_payments" ADD COLUMN "tax_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bill_payments" ADD COLUMN "balance_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bill_payments" ADD COLUMN "guest_checks" jsonb;--> statement-breakpoint
ALTER TABLE "bill_payments" ADD COLUMN "split_mode" text DEFAULT 'even' NOT NULL;
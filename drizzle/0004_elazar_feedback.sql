ALTER TABLE "expenses" ADD COLUMN "serial" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "from_status_change" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "estimated_minutes" integer;--> statement-breakpoint
UPDATE "expenses" AS e SET "serial" = n.rn
FROM (
  SELECT "id", row_number() OVER (PARTITION BY "household_id" ORDER BY "created_at", "id") AS rn
  FROM "expenses"
) AS n
WHERE e."id" = n."id";--> statement-breakpoint
CREATE UNIQUE INDEX "expenses_household_serial_uq" ON "expenses" USING btree ("household_id","serial");--> statement-breakpoint
CREATE OR REPLACE FUNCTION "expenses_assign_serial"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."serial" IS NULL OR NEW."serial" <= 0 THEN
    -- One running number per household; the advisory lock serialises concurrent inserts of the same household.
    PERFORM pg_advisory_xact_lock(hashtext(NEW."household_id"::text));
    SELECT coalesce(max("serial"), 0) + 1 INTO NEW."serial" FROM "expenses" WHERE "household_id" = NEW."household_id";
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "expenses_assign_serial_trg" BEFORE INSERT ON "expenses" FOR EACH ROW EXECUTE FUNCTION "expenses_assign_serial"();

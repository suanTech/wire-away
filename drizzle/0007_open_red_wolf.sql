DO $$
BEGIN
	IF EXISTS (
		SELECT 1 FROM "workshops" GROUP BY lower(btrim("name")) HAVING count(*) > 1
	) THEN
		RAISE EXCEPTION 'Workshops with the same name exist. Rename the duplicates before migrating.';
	END IF;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX "workshops_name_normalized_key" ON "workshops" USING btree (lower(btrim("name")));

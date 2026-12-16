ALTER TABLE "ai_parts" DROP CONSTRAINT "ai_parts_box_range";--> statement-breakpoint
ALTER TABLE "analysis_runs" DROP CONSTRAINT "analysis_runs_pages_total_nonneg";--> statement-breakpoint
ALTER TABLE "part_decisions" DROP CONSTRAINT "part_decisions_locatable";--> statement-breakpoint
ALTER TABLE "part_decisions" DROP CONSTRAINT "part_decisions_box_range";--> statement-breakpoint
ALTER TABLE "part_decisions" DROP CONSTRAINT "part_decisions_correct_needs_field_value";--> statement-breakpoint
ALTER TABLE "ai_parts" ADD CONSTRAINT "ai_parts_box_range" CHECK ((
	"ai_parts"."box" is null or case
		when jsonb_typeof("ai_parts"."box") = 'object'
			and jsonb_typeof("ai_parts"."box" -> 'x') = 'number' and jsonb_typeof("ai_parts"."box" -> 'y') = 'number'
			and jsonb_typeof("ai_parts"."box" -> 'w') = 'number' and jsonb_typeof("ai_parts"."box" -> 'h') = 'number'
		then (
			("ai_parts"."box" ->> 'x')::numeric between 0 and 1
			and ("ai_parts"."box" ->> 'y')::numeric between 0 and 1
			and ("ai_parts"."box" ->> 'w')::numeric > 0 and ("ai_parts"."box" ->> 'w')::numeric <= 1
			and ("ai_parts"."box" ->> 'h')::numeric > 0 and ("ai_parts"."box" ->> 'h')::numeric <= 1
		)
		else false
	end
));--> statement-breakpoint
ALTER TABLE "part_decisions" ADD CONSTRAINT "part_decisions_locatable" CHECK (coalesce("part_decisions"."tag" ~ '[^[:space:]]', false) or "part_decisions"."box" is not null);--> statement-breakpoint
ALTER TABLE "part_decisions" ADD CONSTRAINT "part_decisions_box_range" CHECK ((
	"part_decisions"."box" is null or case
		when jsonb_typeof("part_decisions"."box") = 'object'
			and jsonb_typeof("part_decisions"."box" -> 'x') = 'number' and jsonb_typeof("part_decisions"."box" -> 'y') = 'number'
			and jsonb_typeof("part_decisions"."box" -> 'w') = 'number' and jsonb_typeof("part_decisions"."box" -> 'h') = 'number'
		then (
			("part_decisions"."box" ->> 'x')::numeric between 0 and 1
			and ("part_decisions"."box" ->> 'y')::numeric between 0 and 1
			and ("part_decisions"."box" ->> 'w')::numeric > 0 and ("part_decisions"."box" ->> 'w')::numeric <= 1
			and ("part_decisions"."box" ->> 'h')::numeric > 0 and ("part_decisions"."box" ->> 'h')::numeric <= 1
		)
		else false
	end
));--> statement-breakpoint
ALTER TABLE "part_decisions" ADD CONSTRAINT "part_decisions_correct_needs_field_value" CHECK ("part_decisions"."action" <> 'correct' or (coalesce("part_decisions"."field" ~ '[^[:space:]]', false) and coalesce("part_decisions"."value" ~ '[^[:space:]]', false)));
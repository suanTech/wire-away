ALTER TABLE "part_decisions" DROP CONSTRAINT "part_decisions_ai_part_job_fkey";--> statement-breakpoint
ALTER TABLE "part_decisions" DROP CONSTRAINT "part_decisions_page_job_fkey";--> statement-breakpoint
ALTER TABLE "part_decisions" ADD CONSTRAINT "part_decisions_ai_part_job_fkey" FOREIGN KEY ("ai_part_id","job_id") REFERENCES "public"."ai_parts"("id","job_id") ON DELETE set null ("ai_part_id");--> statement-breakpoint
ALTER TABLE "part_decisions" ADD CONSTRAINT "part_decisions_page_job_fkey" FOREIGN KEY ("page_id","job_id") REFERENCES "public"."pages"("id","job_id") ON DELETE set null ("page_id");

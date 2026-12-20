CREATE TYPE "public"."decision_action" AS ENUM('confirm', 'correct', 'add', 'remove');--> statement-breakpoint
CREATE TYPE "public"."role" AS ENUM('reviewer', 'approver');--> statement-breakpoint
CREATE TYPE "public"."run_status" AS ENUM('queued', 'running', 'completed', 'partial', 'failed');--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"provider_id" text NOT NULL,
	"account_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounts_provider_id_account_id_key" UNIQUE("provider_id","account_id")
);
--> statement-breakpoint
CREATE TABLE "ai_parts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"page_id" uuid NOT NULL,
	"tag" text,
	"kind" text NOT NULL,
	"description" text NOT NULL,
	"specs" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"box" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_parts_id_job_id_key" UNIQUE("id","job_id"),
	CONSTRAINT "ai_parts_box_range" CHECK ((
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
))
);
--> statement-breakpoint
CREATE TABLE "analysis_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"status" "run_status" DEFAULT 'queued' NOT NULL,
	"pages_total" integer DEFAULT 0 NOT NULL,
	"pages_done" integer DEFAULT 0 NOT NULL,
	"model" text,
	"error" text,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "analysis_runs_id_job_id_key" UNIQUE("id","job_id"),
	CONSTRAINT "analysis_runs_pages_done_range" CHECK ("analysis_runs"."pages_done" between 0 and "analysis_runs"."pages_total")
);
--> statement-breakpoint
CREATE TABLE "assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"filename" text NOT NULL,
	"content_type" text NOT NULL,
	"byte_size" bigint NOT NULL,
	"storage_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assets_storage_key_unique" UNIQUE("storage_key"),
	CONSTRAINT "assets_id_job_id_key" UNIQUE("id","job_id"),
	CONSTRAINT "assets_byte_size_nonneg" CHECK ("assets"."byte_size" >= 0)
);
--> statement-breakpoint
CREATE TABLE "invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workshop_id" uuid NOT NULL,
	"email" text NOT NULL,
	"role" "role" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"accepted_at" timestamp with time zone,
	CONSTRAINT "invites_email_lowercase" CHECK ("invites"."email" = lower("invites"."email")),
	CONSTRAINT "invites_email_not_blank" CHECK ("invites"."email" ~ '[^[:space:]]')
);
--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workshop_id" uuid NOT NULL,
	"name" text NOT NULL,
	"customer" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "list_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"list_version_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"description" text NOT NULL,
	"spec" text,
	"quantity" integer NOT NULL,
	"source_tags" text[] DEFAULT '{}'::text[] NOT NULL,
	CONSTRAINT "list_items_list_version_id_position_key" UNIQUE("list_version_id","position"),
	CONSTRAINT "list_items_quantity_positive" CHECK ("list_items"."quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "list_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "list_versions_job_id_version_key" UNIQUE("job_id","version"),
	CONSTRAINT "list_versions_version_min" CHECK ("list_versions"."version" >= 1),
	CONSTRAINT "list_versions_approval_pair" CHECK (("list_versions"."approved_by" is null) = ("list_versions"."approved_at" is null))
);
--> statement-breakpoint
CREATE TABLE "memberships" (
	"user_id" uuid NOT NULL,
	"workshop_id" uuid NOT NULL,
	"role" "role" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "memberships_user_id_workshop_id_pk" PRIMARY KEY("user_id","workshop_id")
);
--> statement-breakpoint
CREATE TABLE "pages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"asset_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"page_number" integer NOT NULL,
	"width" integer,
	"height" integer,
	"storage_key" text NOT NULL,
	CONSTRAINT "pages_asset_id_page_number_key" UNIQUE("asset_id","page_number"),
	CONSTRAINT "pages_id_job_id_key" UNIQUE("id","job_id"),
	CONSTRAINT "pages_page_number_min" CHECK ("pages"."page_number" >= 1)
);
--> statement-breakpoint
CREATE TABLE "part_decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"tag" text,
	"ai_part_id" uuid,
	"page_id" uuid,
	"box" jsonb,
	"ai_snapshot" jsonb,
	"payload" jsonb,
	"action" "decision_action" NOT NULL,
	"field" text,
	"value" text,
	"reason" text,
	"decided_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "part_decisions_locatable" CHECK (coalesce("part_decisions"."tag" ~ '[^[:space:]]', false) or "part_decisions"."box" is not null),
	CONSTRAINT "part_decisions_box_range" CHECK ((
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
)),
	CONSTRAINT "part_decisions_snapshot_required" CHECK ("part_decisions"."action" not in ('confirm', 'correct', 'remove') or "part_decisions"."ai_snapshot" is not null),
	CONSTRAINT "part_decisions_correct_needs_field_value" CHECK ("part_decisions"."action" <> 'correct' or (coalesce("part_decisions"."field" ~ '[^[:space:]]', false) and coalesce("part_decisions"."value" ~ '[^[:space:]]', false))),
	CONSTRAINT "part_decisions_add_needs_payload" CHECK ("part_decisions"."action" <> 'add' or "part_decisions"."payload" is not null),
	CONSTRAINT "part_decisions_no_field_value_on_confirm_remove" CHECK ("part_decisions"."action" not in ('confirm', 'remove') or ("part_decisions"."field" is null and "part_decisions"."value" is null))
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_lowercase" CHECK ("users"."email" = lower("users"."email"))
);
--> statement-breakpoint
CREATE TABLE "verifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workshops" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_parts" ADD CONSTRAINT "ai_parts_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_parts" ADD CONSTRAINT "ai_parts_run_job_fkey" FOREIGN KEY ("run_id","job_id") REFERENCES "public"."analysis_runs"("id","job_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_parts" ADD CONSTRAINT "ai_parts_page_job_fkey" FOREIGN KEY ("page_id","job_id") REFERENCES "public"."pages"("id","job_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analysis_runs" ADD CONSTRAINT "analysis_runs_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_items" ADD CONSTRAINT "list_items_list_version_id_list_versions_id_fk" FOREIGN KEY ("list_version_id") REFERENCES "public"."list_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_versions" ADD CONSTRAINT "list_versions_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_versions" ADD CONSTRAINT "list_versions_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_asset_job_fkey" FOREIGN KEY ("asset_id","job_id") REFERENCES "public"."assets"("id","job_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "part_decisions" ADD CONSTRAINT "part_decisions_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "part_decisions" ADD CONSTRAINT "part_decisions_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "part_decisions" ADD CONSTRAINT "part_decisions_ai_part_job_fkey" FOREIGN KEY ("ai_part_id","job_id") REFERENCES "public"."ai_parts"("id","job_id") ON DELETE set null ("ai_part_id");--> statement-breakpoint
ALTER TABLE "part_decisions" ADD CONSTRAINT "part_decisions_page_job_fkey" FOREIGN KEY ("page_id","job_id") REFERENCES "public"."pages"("id","job_id") ON DELETE set null ("page_id");--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "accounts_user_id_key" ON "accounts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "ai_parts_job_id_idx" ON "ai_parts" USING btree ("job_id");--> statement-breakpoint
CREATE INDEX "ai_parts_page_id_idx" ON "ai_parts" USING btree ("page_id");--> statement-breakpoint
CREATE INDEX "analysis_runs_job_id_created_at_idx" ON "analysis_runs" USING btree ("job_id","created_at");--> statement-breakpoint
CREATE INDEX "assets_job_id_idx" ON "assets" USING btree ("job_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invites_workshop_id_email_pending_key" ON "invites" USING btree ("workshop_id","email") WHERE "invites"."accepted_at" is null;--> statement-breakpoint
CREATE INDEX "invites_email_idx" ON "invites" USING btree ("email");--> statement-breakpoint
CREATE INDEX "jobs_workshop_id_idx" ON "jobs" USING btree ("workshop_id");--> statement-breakpoint
CREATE INDEX "memberships_workshop_id_idx" ON "memberships" USING btree ("workshop_id");--> statement-breakpoint
CREATE INDEX "pages_job_id_idx" ON "pages" USING btree ("job_id");--> statement-breakpoint
CREATE INDEX "part_decisions_ai_part_id_idx" ON "part_decisions" USING btree ("ai_part_id");--> statement-breakpoint
CREATE INDEX "part_decisions_job_id_tag_idx" ON "part_decisions" USING btree ("job_id","tag");--> statement-breakpoint
CREATE INDEX "sessions_user_id_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_lower_key" ON "users" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "verifications_identifier_idx" ON "verifications" USING btree ("identifier");--> statement-breakpoint
CREATE UNIQUE INDEX "workshops_name_normalized_key" ON "workshops" USING btree (lower(btrim("name")));
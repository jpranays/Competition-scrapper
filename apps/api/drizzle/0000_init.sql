CREATE TABLE "admin_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"competition_id" uuid,
	"candidate_competition_id" uuid,
	"announcement_id" uuid,
	"similarity" real,
	"reasons" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"submitted_by_user_id" uuid,
	"resolved_by_user_id" uuid,
	"resolution" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "ai_extraction_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"announcement_id" uuid,
	"provider" text NOT NULL,
	"model" text,
	"prompt_version" text NOT NULL,
	"input_kind" text NOT NULL,
	"raw_output" jsonb,
	"validated" boolean NOT NULL,
	"validation_issues" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"confidence" real,
	"duration_ms" integer,
	"input_tokens" integer,
	"output_tokens" integer,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "application_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"competition_id" uuid NOT NULL,
	"status" text NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sha256" text NOT NULL,
	"mime_type" text NOT NULL,
	"bytes" integer NOT NULL,
	"width" integer,
	"height" integer,
	"data" "bytea" NOT NULL,
	"original_filename" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"slug" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "competition_categories" (
	"competition_id" uuid NOT NULL,
	"category_slug" text NOT NULL,
	CONSTRAINT "competition_categories_competition_id_category_slug_pk" PRIMARY KEY("competition_id","category_slug")
);
--> statement-breakpoint
CREATE TABLE "competition_eligibility" (
	"competition_id" uuid PRIMARY KEY NOT NULL,
	"min_age" integer,
	"max_age" integer,
	"gender_restriction" text,
	"student_status" text,
	"experience_requirement" text,
	"participation_types" text[] DEFAULT '{}'::text[] NOT NULL,
	"other_restrictions" text[] DEFAULT '{}'::text[] NOT NULL
);
--> statement-breakpoint
CREATE TABLE "competition_registrations" (
	"competition_id" uuid PRIMARY KEY NOT NULL,
	"opens_on" date,
	"deadline" date,
	"fee_inr" integer,
	"fee_text" text,
	"url" text,
	"phones" text[] DEFAULT '{}'::text[] NOT NULL,
	"emails" text[] DEFAULT '{}'::text[] NOT NULL,
	"instructions" text
);
--> statement-breakpoint
CREATE TABLE "competition_rounds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"competition_id" uuid NOT NULL,
	"round_number" integer,
	"name" text,
	"kind" text,
	"mode" text,
	"start_date" date,
	"end_date" date,
	"venue" text,
	"city" text,
	"online_platform" text,
	"submission_requirements" text,
	"song_duration" text,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "competition_sources" (
	"competition_id" uuid NOT NULL,
	"announcement_id" uuid NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"matched_by" text NOT NULL,
	"similarity" real,
	"linked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "competition_sources_competition_id_announcement_id_pk" PRIMARY KEY("competition_id","announcement_id")
);
--> statement-breakpoint
CREATE TABLE "competitions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"normalized_title" text NOT NULL,
	"organizer_id" uuid,
	"description" text,
	"competition_type" text,
	"languages" text[] DEFAULT '{}'::text[] NOT NULL,
	"mode" text,
	"city" text,
	"state" text,
	"venue" text,
	"finale_date" date,
	"finale_venue" text,
	"total_prize_inr" bigint,
	"prize_text" text,
	"certificates" boolean,
	"benefits" text[] DEFAULT '{}'::text[] NOT NULL,
	"poster_asset_id" uuid,
	"poster_hash" text,
	"status" text DEFAULT 'discovered' NOT NULL,
	"verification_status" text DEFAULT 'needs_verification' NOT NULL,
	"confidence" real,
	"provenance" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"original_text" text,
	"embedding" jsonb,
	"merged_into_id" uuid,
	"last_extracted_at" timestamp with time zone,
	"first_discovered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"search_vector" "tsvector" GENERATED ALWAYS AS (setweight(to_tsvector('simple', coalesce(title, '')), 'A') || setweight(to_tsvector('simple', coalesce(city, '') || ' ' || coalesce(state, '') || ' ' || coalesce(venue, '')), 'B') || setweight(to_tsvector('simple', coalesce(description, '')), 'C') || setweight(to_tsvector('simple', coalesce(original_text, '')), 'D')) STORED,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "discovery_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trigger" text NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"source_keys" text[] DEFAULT '{}'::text[] NOT NULL,
	"candidates_found" integer DEFAULT 0 NOT NULL,
	"new_announcements" integer DEFAULT 0 NOT NULL,
	"queries_run" integer DEFAULT 0 NOT NULL,
	"errors" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"log" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "discovery_sources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"type" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"health" text DEFAULT 'not_configured' NOT NULL,
	"health_detail" text,
	"last_run_at" timestamp with time zone,
	"last_success_at" timestamp with time zone,
	"last_error" text,
	"consecutive_failures" integer DEFAULT 0 NOT NULL,
	"total_candidates" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "field_corrections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"competition_id" uuid NOT NULL,
	"user_id" uuid,
	"field" text NOT NULL,
	"previous_value" jsonb,
	"proposed_value" text NOT NULL,
	"note" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "notification_preferences" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"telegram_enabled" boolean DEFAULT true NOT NULL,
	"email_enabled" boolean DEFAULT false NOT NULL,
	"notify_new_matches" boolean DEFAULT true NOT NULL,
	"min_match_score" integer DEFAULT 60 NOT NULL,
	"reminder_days" integer[] DEFAULT '{7,3,1}'::int[] NOT NULL,
	"audition_day_reminder" boolean DEFAULT true NOT NULL,
	"remind_for_strong_matches" boolean DEFAULT false NOT NULL,
	"notify_updates" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"competition_id" uuid,
	"type" text NOT NULL,
	"channel" text NOT NULL,
	"dedupe_key" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"scheduled_for" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"sent_at" timestamp with time zone,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organizers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"normalized_name" text NOT NULL,
	"website" text,
	"phones" text[] DEFAULT '{}'::text[] NOT NULL,
	"emails" text[] DEFAULT '{}'::text[] NOT NULL,
	"instagram_handle" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "search_keywords" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"query" text NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"region" text,
	"enabled" boolean DEFAULT true NOT NULL,
	"generated" boolean DEFAULT false NOT NULL,
	"last_run_at" timestamp with time zone,
	"last_result_count" integer,
	"total_relevant" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"user_agent" text,
	"ip" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "source_announcements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_id" uuid,
	"discovery_job_id" uuid,
	"platform" text NOT NULL,
	"url" text,
	"normalized_url" text,
	"title" text,
	"raw_text" text,
	"image_asset_id" uuid,
	"image_hash" text,
	"media_url" text,
	"reply_chat_id" text,
	"content_hash" text NOT NULL,
	"published_at" timestamp with time zone,
	"submitted_by_user_id" uuid,
	"submitted_via" text DEFAULT 'discovery' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"status_detail" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"discovered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "user_competitions" (
	"user_id" uuid NOT NULL,
	"competition_id" uuid NOT NULL,
	"saved" boolean DEFAULT false NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'none' NOT NULL,
	"notes" text,
	"reminder_at" timestamp with time zone,
	"reminder_note" text,
	"saved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_competitions_user_id_competition_id_pk" PRIMARY KEY("user_id","competition_id")
);
--> statement-breakpoint
CREATE TABLE "user_matches" (
	"user_id" uuid NOT NULL,
	"competition_id" uuid NOT NULL,
	"score" integer NOT NULL,
	"eligibility" text NOT NULL,
	"reasons" jsonb NOT NULL,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_matches_user_id_competition_id_pk" PRIMARY KEY("user_id","competition_id")
);
--> statement-breakpoint
CREATE TABLE "user_preferences" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"preferred_cities" text[] DEFAULT '{}'::text[] NOT NULL,
	"preferred_states" text[] DEFAULT '{}'::text[] NOT NULL,
	"all_india" boolean DEFAULT false NOT NULL,
	"online_only" boolean DEFAULT false NOT NULL,
	"include_international_online" boolean DEFAULT true NOT NULL,
	"willing_to_travel" boolean DEFAULT false NOT NULL,
	"styles" text[] DEFAULT '{}'::text[] NOT NULL,
	"all_styles" boolean DEFAULT true NOT NULL,
	"participation_types" text[] DEFAULT '{}'::text[] NOT NULL,
	"fee_preference" text DEFAULT 'any' NOT NULL,
	"min_prize_inr" integer,
	"audition_mode" text DEFAULT 'any' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"birth_date" date,
	"city" text,
	"state" text,
	"experience_level" text,
	"is_student" boolean,
	"gender" text,
	"bio" text,
	"onboarded_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"display_name" text NOT NULL,
	"role" text DEFAULT 'user' NOT NULL,
	"telegram_chat_id" text,
	"telegram_username" text,
	"telegram_link_code" text,
	"telegram_link_code_expires_at" timestamp with time zone,
	"disabled_at" timestamp with time zone,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "admin_reviews" ADD CONSTRAINT "admin_reviews_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_reviews" ADD CONSTRAINT "admin_reviews_candidate_competition_id_competitions_id_fk" FOREIGN KEY ("candidate_competition_id") REFERENCES "public"."competitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_reviews" ADD CONSTRAINT "admin_reviews_announcement_id_source_announcements_id_fk" FOREIGN KEY ("announcement_id") REFERENCES "public"."source_announcements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_reviews" ADD CONSTRAINT "admin_reviews_submitted_by_user_id_users_id_fk" FOREIGN KEY ("submitted_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_reviews" ADD CONSTRAINT "admin_reviews_resolved_by_user_id_users_id_fk" FOREIGN KEY ("resolved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_extraction_logs" ADD CONSTRAINT "ai_extraction_logs_announcement_id_source_announcements_id_fk" FOREIGN KEY ("announcement_id") REFERENCES "public"."source_announcements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_events" ADD CONSTRAINT "application_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_events" ADD CONSTRAINT "application_events_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competition_categories" ADD CONSTRAINT "competition_categories_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competition_categories" ADD CONSTRAINT "competition_categories_category_slug_categories_slug_fk" FOREIGN KEY ("category_slug") REFERENCES "public"."categories"("slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competition_eligibility" ADD CONSTRAINT "competition_eligibility_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competition_registrations" ADD CONSTRAINT "competition_registrations_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competition_rounds" ADD CONSTRAINT "competition_rounds_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competition_sources" ADD CONSTRAINT "competition_sources_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competition_sources" ADD CONSTRAINT "competition_sources_announcement_id_source_announcements_id_fk" FOREIGN KEY ("announcement_id") REFERENCES "public"."source_announcements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competitions" ADD CONSTRAINT "competitions_organizer_id_organizers_id_fk" FOREIGN KEY ("organizer_id") REFERENCES "public"."organizers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competitions" ADD CONSTRAINT "competitions_poster_asset_id_assets_id_fk" FOREIGN KEY ("poster_asset_id") REFERENCES "public"."assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competitions" ADD CONSTRAINT "competitions_merged_into_id_competitions_id_fk" FOREIGN KEY ("merged_into_id") REFERENCES "public"."competitions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "field_corrections" ADD CONSTRAINT "field_corrections_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "field_corrections" ADD CONSTRAINT "field_corrections_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_announcements" ADD CONSTRAINT "source_announcements_source_id_discovery_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."discovery_sources"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_announcements" ADD CONSTRAINT "source_announcements_discovery_job_id_discovery_jobs_id_fk" FOREIGN KEY ("discovery_job_id") REFERENCES "public"."discovery_jobs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_announcements" ADD CONSTRAINT "source_announcements_image_asset_id_assets_id_fk" FOREIGN KEY ("image_asset_id") REFERENCES "public"."assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_announcements" ADD CONSTRAINT "source_announcements_submitted_by_user_id_users_id_fk" FOREIGN KEY ("submitted_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_competitions" ADD CONSTRAINT "user_competitions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_competitions" ADD CONSTRAINT "user_competitions_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_matches" ADD CONSTRAINT "user_matches_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_matches" ADD CONSTRAINT "user_matches_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_reviews_status_idx" ON "admin_reviews" USING btree ("status","type");--> statement-breakpoint
CREATE INDEX "admin_reviews_competition_idx" ON "admin_reviews" USING btree ("competition_id");--> statement-breakpoint
CREATE INDEX "ai_extraction_logs_announcement_idx" ON "ai_extraction_logs" USING btree ("announcement_id");--> statement-breakpoint
CREATE INDEX "ai_extraction_logs_created_idx" ON "ai_extraction_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "application_events_user_comp_idx" ON "application_events" USING btree ("user_id","competition_id");--> statement-breakpoint
CREATE UNIQUE INDEX "assets_sha256_uq" ON "assets" USING btree ("sha256");--> statement-breakpoint
CREATE INDEX "competition_categories_slug_idx" ON "competition_categories" USING btree ("category_slug");--> statement-breakpoint
CREATE INDEX "competition_registrations_deadline_idx" ON "competition_registrations" USING btree ("deadline");--> statement-breakpoint
CREATE INDEX "competition_registrations_url_idx" ON "competition_registrations" USING btree ("url");--> statement-breakpoint
CREATE INDEX "competition_rounds_competition_idx" ON "competition_rounds" USING btree ("competition_id");--> statement-breakpoint
CREATE INDEX "competition_rounds_start_idx" ON "competition_rounds" USING btree ("start_date");--> statement-breakpoint
CREATE UNIQUE INDEX "competition_sources_announcement_uq" ON "competition_sources" USING btree ("announcement_id");--> statement-breakpoint
CREATE UNIQUE INDEX "competitions_slug_uq" ON "competitions" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "competitions_status_idx" ON "competitions" USING btree ("status");--> statement-breakpoint
CREATE INDEX "competitions_normalized_title_idx" ON "competitions" USING btree ("normalized_title");--> statement-breakpoint
CREATE INDEX "competitions_city_idx" ON "competitions" USING btree ("city");--> statement-breakpoint
CREATE INDEX "competitions_finale_idx" ON "competitions" USING btree ("finale_date");--> statement-breakpoint
CREATE INDEX "competitions_discovered_idx" ON "competitions" USING btree ("first_discovered_at");--> statement-breakpoint
CREATE INDEX "competitions_search_idx" ON "competitions" USING gin ("search_vector");--> statement-breakpoint
CREATE INDEX "discovery_jobs_started_idx" ON "discovery_jobs" USING btree ("started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "discovery_sources_key_uq" ON "discovery_sources" USING btree ("key");--> statement-breakpoint
CREATE INDEX "field_corrections_competition_idx" ON "field_corrections" USING btree ("competition_id");--> statement-breakpoint
CREATE INDEX "field_corrections_status_idx" ON "field_corrections" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_dedupe_uq" ON "notifications" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "notifications_due_idx" ON "notifications" USING btree ("status","scheduled_for");--> statement-breakpoint
CREATE INDEX "notifications_user_idx" ON "notifications" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "organizers_normalized_idx" ON "organizers" USING btree ("normalized_name");--> statement-breakpoint
CREATE UNIQUE INDEX "search_keywords_query_uq" ON "search_keywords" USING btree (lower("query"));--> statement-breakpoint
CREATE INDEX "search_keywords_last_run_idx" ON "search_keywords" USING btree ("last_run_at");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "source_announcements_content_hash_uq" ON "source_announcements" USING btree ("content_hash");--> statement-breakpoint
CREATE INDEX "source_announcements_normalized_url_idx" ON "source_announcements" USING btree ("normalized_url");--> statement-breakpoint
CREATE INDEX "source_announcements_status_idx" ON "source_announcements" USING btree ("status");--> statement-breakpoint
CREATE INDEX "source_announcements_submitter_idx" ON "source_announcements" USING btree ("submitted_by_user_id");--> statement-breakpoint
CREATE INDEX "user_competitions_competition_idx" ON "user_competitions" USING btree ("competition_id");--> statement-breakpoint
CREATE INDEX "user_matches_user_score_idx" ON "user_matches" USING btree ("user_id","score");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_uq" ON "users" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "users_telegram_chat_uq" ON "users" USING btree ("telegram_chat_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_telegram_link_code_uq" ON "users" USING btree ("telegram_link_code");
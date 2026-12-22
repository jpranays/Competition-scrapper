-- Defence in depth for Supabase deployments.
--
-- The SurTaal API is the only database client: it connects as the table owner,
-- which bypasses RLS. Enabling RLS with no policies means Supabase's public
-- PostgREST roles (anon / authenticated) cannot read or write any table even if
-- the anon key leaks. On plain PostgreSQL this is harmless.
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sessions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user_preferences" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "notification_preferences" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "organizers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "categories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "competitions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "competition_categories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "competition_eligibility" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "competition_registrations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "competition_rounds" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "discovery_sources" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "search_keywords" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "discovery_jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "source_announcements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "competition_sources" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ai_extraction_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "admin_reviews" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user_competitions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "application_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user_matches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "field_corrections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app_settings" ENABLE ROW LEVEL SECURITY;

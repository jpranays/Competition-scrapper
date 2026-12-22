CREATE TABLE "search_usage" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"keyword_id" uuid,
	"ok" boolean NOT NULL,
	"cost" double precision DEFAULT 0 NOT NULL,
	"results" integer DEFAULT 0 NOT NULL,
	"relevant" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "search_usage" ADD CONSTRAINT "search_usage_keyword_id_search_keywords_id_fk" FOREIGN KEY ("keyword_id") REFERENCES "public"."search_keywords"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "search_usage_provider_idx" ON "search_usage" USING btree ("provider","created_at");--> statement-breakpoint
CREATE INDEX "search_usage_keyword_idx" ON "search_usage" USING btree ("keyword_id","created_at");--> statement-breakpoint
ALTER TABLE "search_usage" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
INSERT INTO "discovery_sources" ("key", "type", "name", "description") VALUES
  ('serper', 'serper', 'Google results via Serper', 'Google search results from a one-time allowance, spread out over several months.'),
  ('tavily', 'tavily', 'Tavily web search', 'General web search. Handles most English searches.'),
  ('exa', 'exa', 'Exa search by meaning', 'Finds pages that describe a competition without using the exact search words.')
ON CONFLICT DO NOTHING;

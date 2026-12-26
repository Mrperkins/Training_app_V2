CREATE TABLE "site_stats" (
	"day" text NOT NULL,
	"event" text NOT NULL,
	"source" text DEFAULT 'direct' NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "site_stats_day_event_source_pk" PRIMARY KEY("day","event","source")
);

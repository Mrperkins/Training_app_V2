/** The steps the site counts (server/site-stats.ts). Totals only, never who. */
export const SITE_EVENTS = ["landing_view", "pricing_view", "signup_open", "signup_done", "setup_done", "checkout_open"] as const;
export type SiteEvent = (typeof SITE_EVENTS)[number];

# VOLT — Top 10 Launch Risks

> **Audience:** you, the founder. One page. Read before launch and again at the end of week 1.
> **Companion:** `LAUNCH_CHECKLIST.md` · `deploy/gcp/RUNBOOK.md` · `deploy/gcp/MIGRATION.md` · `AUDIT_REPORT.md`

Each risk is rated **Likelihood × Impact** (Low/Med/High). The mitigation is the *single most important* action — not the only one.

| # | Risk | L × I | One-line mitigation |
|---|------|-------|---------------------|
| 1 | **Cloud SQL bill blows past forecast** (one runaway query, oversized instance, or unbounded log table) | Med × High | Set a GCP billing alert at 1.5× your monthly forecast and a hard cap at 3×; start on the terraform default tier (currently `db-custom-2-7680` — see `deploy/gcp/terraform/variables.tf`, treat as an example, not a fixed value) and only scale up after you see real load. |
| 2 | **Stripe goes into "live mode" before business verification clears, breaking checkout on launch day** | Med × High | Submit Stripe business verification in week 1 — not week 7 — and confirm "Live mode enabled" appears on the dashboard before week 6. |
| 3 | **Database migration loses or corrupts user data during the cutover** | Low × High | Do two full dry-runs in week 5 against staging; keep the pre-cutover backup for 30 days minimum; never delete the old Replit DB until week 4 post-launch. |
| 4 | **AI vendor (OpenAI/Anthropic) cost spike from a runaway loop or abuse** | Med × High | Set per-vendor monthly hard limits in their dashboards; add a per-user daily AI quota in app config; alert in Sentry on any single user >100 AI calls/day. |
| 5 | **Email deliverability tanked because DMARC/SPF/DKIM aren't configured** — welcome emails land in spam, signups stall | High × Med | Verify the domain in Resend in week 2 and re-test with mail-tester.com; target a score ≥9/10 before week 7. |
| 6 | **Wearable OAuth approvals (WHOOP, Garmin) don't come through in time**, so wearable sync is broken at launch | Med × Med | Submit both developer applications in week 1; have a graceful "wearables coming soon" banner ready as a backup. |
| 7 | **HIPAA / health-data legal exposure** because VOLT stores HRV, sleep, body fat, PAR-Q+ answers without a clear posture | Med × High | Get a written legal opinion in week 1 on whether HIPAA applies; if it does, sign Business Associate Agreements with every vendor that touches PHI; if it doesn't, publish that posture in the privacy policy so users (and enterprise buyers) know. |
| 8 | **Cloud Run cold starts cause a bad first impression** — users see a 5-second spinner on the first request after a quiet period | High × Low | Set a minimum of 1 idle instance on the production Cloud Run service; bump to 2 during launch week; revisit after observing real traffic. |
| 9 | **Stripe webhook outage silently breaks subscription state** (renewals don't apply, cancels don't take effect) | Low × High | Add a Stripe webhook health check that alerts in Sentry if no event arrives in 24h on a paying account; reconcile via Stripe API on a daily cron as a backstop. |
| 10 | **Founder burnout** — launch week is intense and one person trying to do support + ops + bug fixes at 2am makes bad decisions | High × High | Recruit one trusted helper *before* week 7 to share the on-call pager; pre-write canned support replies; commit to a 9pm cutoff every night of launch week. |

---

## Honorable mentions (not in the top 10 but worth a glance)

- **Domain DNS propagation** is slow if TTLs weren't lowered the day before — drop to 60s in week 7.
- **Forgotten secrets** (e.g. `AFFILIATE_TAX_ENCRYPTION_KEY`) crash the app on first boot — verify every entry in the Week 3 secrets table is present in Secret Manager before deploying.
- **Backup-restore never tested** — the only thing worse than no backups is backups you discover are corrupt during an outage. Restore one into a throwaway instance during week 6.
- **Affiliate program abuse** — gate `AFFILIATE_PROGRAM_ENABLED=true` behind a manual review until you've watched it for a week.
- **Support inbox not monitored on weekends** — at minimum, an auto-reply that sets expectations.

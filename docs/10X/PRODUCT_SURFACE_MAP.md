# Aithos.Fit Wave 0 — Product Surface Map

## Canonical product intent

Athlete: Today, Train, Recovery, Progress, Coach.

Coach: Command, Athletes, Programming, Communication, Schedule, Business.

## Verified current athlete surfaces

- Today/home experiences across Atlas, Ember and Clinic skins
- Training plan and active workout execution
- Recovery Hub, readiness and sleep
- Progress, records, body composition and analytics
- Nutrition, supplements and meal logging
- AI Coach / coaching team
- Inbox, reminders and notifications
- Profile, goals, pathway and appearance controls
- Labs, biomarker and healthspan surfaces
- Schedule and upcoming sessions
- Specialty health/performance pathways, including cycle-aware training, pelvic-floor, postpartum, pain, clean-sport and competition-related features referenced in repository history

## Verified current coach surfaces

- Coach Command Center
- Client roster and athlete detail
- Alerts, triage and approvals
- Programming and progression suggestions
- Messaging and outreach
- Billing, tiers, subscriptions and usage
- AI Video Coach and form-related workflows
- Scheduling and coach operations

## Public/shared surfaces

- Marketing landing pages
- Authentication and registration
- Pricing and checkout entry points
- Privacy and terms
- Invite and magic-link entry points
- Shared notifications, uploads and communications

## Known convergence issues

- Multiple visual skins implement the same five primary athlete screens.
- Redesigned and classic/legacy destinations coexist for some workflows.
- Historical PRs document orphaned or shadowed routes that were later repaired, proving route reachability requires continuing regression coverage.
- A large slide menu exposes many secondary tools beyond the intended five-item athlete navigation.
- AI coaching is represented through more than one specialist or hub concept.
- Nutrition and supplement actions have both redesigned and classic pathways.

## Required Wave 1 disposition model

Every surface must be classified as Keep, Strengthen, Consolidate, Replace, Hide behind pathway, Feature-flag, Deprecate or Remove.

Removal requires route redirects, data-impact review and owner approval.

## Current recommended disposition

- Primary athlete screens: Keep and strengthen.
- Primary coach screens: Keep and consolidate.
- Visual skins: Keep as presentation options; do not duplicate business logic.
- Classic pages: Preserve until feature parity and redirects are proven.
- Specialty pathways: Hide behind explicit activation and consent.
- AI specialist surfaces: Consolidate behind one governed context and provider boundary.
- Deep operational/admin tools: Progressive disclosure by role and entitlement.

## Completion limitation

This map is a verified handoff-level inventory, not a line-by-line route register. Claude Code must generate the exact route inventory from `client/src/App.tsx`, route modules and navigation components before Wave 1 deletes or redirects any surface.

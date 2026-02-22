# LiftIQ - Fitness Tracking App

## Overview
A comprehensive fitness tracking app built around Jeff Nippard's Powerbuilding 4x/week and Fundamentals programs. Users can select programs, log workouts with weights/reps/RPE, receive progressive overload suggestions, and track body composition.

## Recent Changes
- **Feb 22 2026 (Session 10)**: Added 6 new features - Custom Program Builder, Recovery & Wellness Score, Gamified Challenges, Dynamic Workout Music, AI Spotter Mode, Progress Comparison:
  - Program Builder (/program-builder): Create custom workout programs with exercise selection, sets/reps/RPE/rest config, reorderable exercises, multi-day support, saved via /api/custom-program with Zod validation
  - Recovery & Wellness Score (/recovery-score): Daily wellness check-in with sliders for sleep/soreness/stress/energy/mood, computed readiness score (0-100) with circular gauge, training recommendations, history chart
  - Gamified Challenges (/challenges): Weekly/monthly/streak challenges with progress bars, join/complete flow, badge collection, auto-updated from adherence API, localStorage persistence
  - Dynamic Workout Music (/workout-music): Tempo-matched playlist suggestions (100-180 BPM), animated equalizer, mood-based quick select, Spotify/Apple Music links, exercise-type recommendations
  - AI Spotter Mode (/ai-spotter): Simulated real-time spotting with rep counter, form quality traffic light, safety alerts, post-set AI analysis via /api/video-coach/analyze, session history
  - Progress Comparison: Added to analytics page - compare volume/workouts/e1RM between time periods (week/month/30-day), side-by-side bar visualization with % change
  - Dashboard: Added quick access links for all new features
  - API: /api/custom-program endpoint with full Zod schema validation
- **Feb 22 2026 (Session 9)**: Added 10 features - Calendar View, Exercise Swap, Workout Notes, Confetti, Streak Freeze, Warm-up/Cool-down, Voice Coach, Form Cues, Workout Share
- **Feb 22 2026 (Session 8)**: Added 8 new features - Rest Timer Enhancement, Personal Records Board, Report Cards, Exercise Library Enhancement, Social Sharing, Superset Support, Nutrition Logging:
  - Rest Timer: Sound alerts (triple beep via Web Audio API), smart rest defaults by exercise type (compound=180s, major muscle=150s, isolation=90s), parsed from programExercise.restTime
  - Personal Records Board (/records): Scans all set logs for best e1RM, 3RM, 5RM, volume per exercise; muscle group filtering; trophy/crown icons; CSS glow animations
  - Report Card (/report-card): Weekly/monthly toggle, overall grade (A-F) with circular ring, 4 grade cards (adherence, set completion, volume trend, body comp change)
  - Exercise Library Enhancement: Form cues from instructions, alternative exercises list, video guide button, muscle group indicator SVG, exercise set history viewer, colored muscle group dots, smooth expand/collapse animation
  - Social Sharing Cards (/share/:id): Canvas-rendered workout summary card (dark gradient, LiftIQ branding, stats grid, top exercises), PNG download, Web Share API support; auto-redirect after workout completion
  - Superset & Circuit Support: supersetGroup column on programExercises, superset label + indented display in workout exercise list, visual grouping with border-left indicator
  - Nutrition Log (/nutrition): Daily macro tracker with date navigation, progress bars for calories/protein/carbs/fat against profile targets, add food form with meal type, grouped entries by meal, delete support
  - Dashboard: Added quick-link cards for PRs, Nutrition, Report Card
  - Database: nutrition_logs table, supersetGroup column on program_exercises
  - API: /api/nutrition-logs, /api/personal-records, /api/report-card endpoints
- **Feb 22 2026 (Session 7)**: Renamed app to LiftIQ, improved body silhouette posture, added AI Program Builder, added Analytics page:
  - Renamed app from NippardTracker to LiftIQ (header, branding)
  - Redesigned SVG body silhouette with natural athletic posture (wider shoulders, relaxed arms, balanced legs)
  - AI Program Builder: multi-step quiz (experience, goals, schedule, equipment, lifts, cardio, details)
  - OpenAI generates complete structured programs with exercises, sets, reps, RPE, cardio sessions
  - Generated programs saved as real DB programs (exercises, program_workouts, program_exercises)
  - Program preview UI with expandable days, cardio section, progression notes
  - Save & start program flow navigates to program detail page
  - Accessible from Programs page via prominent AI-powered card
  - Analytics page: volume progression charts (stacked bar by muscle group, total area chart), strength curves (e1RM line charts per exercise)
  - API endpoint /api/analytics/overview aggregates workout data into weekly volume history and per-exercise strength curves
  - Muscle group filtering, expandable exercise cards with e1RM progression, stat summary cards
  - Replaced "Volume" in bottom nav with "Analytics" (volume tracker still accessible at /volume)
- **Feb 21 2026 (Session 6)**: Added Body Recomp Quest - gamified body composition analyzer:
  - SVG body silhouette with 6 muscle regions (shoulders, chest, arms, core, back, legs) that glow/scale based on workout XP
  - RPG-style muscle XP system computed from actual workout volume (weight × reps × 0.1)
  - Recomp Level, streak multiplier, and 10 achievement badges with unlock conditions
  - Progress photo upload with pose type selection and week labeling
  - Photo gallery timeline with before/after comparison slider
  - OpenAI GPT-4o Vision integration for AI-powered progress photo analysis
  - AI maps visible changes to body silhouette regions with per-region change indicators
  - Character sheet stats cards (workouts, streak bonus, weight, lean mass)
  - Dark gradient premium aesthetic matching Nike Training Club style
  - Navigation: Added to bottom nav bar as "Recomp" tab
  - Database: progress_photos and recomp_snapshots tables
  - OpenAI: Uses Replit AI Integrations (openai package via AI_INTEGRATIONS_OPENAI_API_KEY)
- **Feb 21 2026 (Session 5)**: Added Profile page with guided questionnaire:
  - UserProfile table with personal info, goals, macros, recommended program
  - Step-by-step onboarding: About You → Measurements → Activity Level → Goals → Personalized Plan
  - Macro calculator using Mifflin-St Jeor TDEE formula with goal-based calorie adjustments
  - Program recommendation engine based on goal type
  - Profile dashboard showing personal info, goal progress bar, daily macros with visual breakdown, body comp summary, creatine status
  - Navigation: Profile icon in header, Profile card on Dashboard, back links from Profile page
  - Cleared all dummy/test data from database
- **Feb 15 2026 (Session 4)**: Added Creatine Saturation Tracker:
  - Gamified creatine tracking with muscle (fast) and brain (slow) saturation gauges
  - Exponential approach-to-ceiling model with dose-dependent rate constants
  - Quick-log buttons (3g/5g/10g/20g) + custom dose, upserts by date
  - 30-day saturation history chart (muscle area + brain line)
  - Loading protocol preview (7-day loading + 21-day maintenance simulation)
  - Dose history log with delete support
  - Accessible from Dashboard quick-links grid
- **Feb 15 2026 (Session 2)**: Added 4 major coaching features:
  - Smart Progression Engine: RPE-based auto weight suggestions (+2.5-5% increase, hold, deload), plateau detection (3+ weeks), shown inline during workout logging
  - Fatigue & Recovery Dashboard: Daily check-in (sleep, stress, soreness, HR, mood, energy), readiness score 0-100 with training recommendations, 7-day trend charts
  - Muscle Volume Tracker: Weekly sets per muscle group vs evidence-based hypertrophy ranges, color-coded progress bars (under/optimal/over-trained)
  - Habit & Adherence Score: Session/exercise completion %, consistency streaks, effort score, 8 achievement badges
- **Feb 15 2026**: Expanded body composition tracker with Recharts graphs (muscle/fat trend lines, weight, body fat %, skinfold, measurements, mood & energy), time period filters (Week/Month/Quarter/Year), delta summary cards, tabbed input form (Basic/Skinfold/Measurements/Wellness), 7-site skinfold caliper tracking, clothing sizes, mood & energy scales
- **Feb 2026**: Initial build - database schema, dark theme, all 4 programs seeded with 103 exercises, workout logging, body composition tracking, progressive overload suggestions

## Project Architecture
- **Frontend**: React + Vite + TanStack Query + Wouter + Shadcn UI
- **Backend**: Express + Drizzle ORM + PostgreSQL
- **Styling**: Tailwind CSS with dark/light theme via ThemeProvider

### Key Files
- `shared/schema.ts` - Database schema (exercises, programs, workout logs, body composition, daily check-ins)
- `server/seed.ts` - Seeds all Jeff Nippard exercises and 4 programs
- `server/routes.ts` - API routes including progression, recovery-status, volume-analytics, adherence
- `server/storage.ts` - Database storage layer
- `client/src/App.tsx` - App layout with bottom navigation (Home, Workouts, Activity, Programs, Recovery)
- `client/src/pages/dashboard.tsx` - Home dashboard with adherence summary
- `client/src/pages/programs.tsx` - Program selection
- `client/src/pages/workout.tsx` - Workout logging with smart progression engine
- `client/src/pages/body-composition.tsx` - Body stats tracking with charts
- `client/src/pages/recovery.tsx` - Recovery dashboard with readiness score
- `client/src/pages/volume.tsx` - Muscle volume tracker
- `client/src/pages/activity.tsx` - Activity history with adherence stats and badges
- `client/src/pages/creatine.tsx` - Creatine saturation tracker with gauges and charts
- `server/creatine-engine.ts` - Creatine saturation simulation model
- `client/src/pages/cardio.tsx` - VO2max cardio training system
- `client/src/pages/profile.tsx` - Profile page with guided questionnaire and dashboard
- `client/src/pages/recomp.tsx` - Body Recomp Quest with SVG silhouette, gamification, photo upload, AI analysis
- `client/src/pages/ai-program.tsx` - AI Program Builder with multi-step quiz and program preview
- `client/src/pages/analytics.tsx` - Analytics with volume progression charts and strength curves
- `server/replit_integrations/image/client.ts` - OpenAI client for AI integrations

### Programs
1. Powerbuilding 4x/Week (10 weeks, 4 days/week)
2. Fundamentals Full Body (8 weeks, 3 days/week)
3. Fundamentals Upper/Lower (8 weeks, 4 days/week)
4. Fundamentals Body Part Split (8 weeks, 5 days/week)

## User Preferences
- Dark-themed, premium aesthetic for gym use
- Large touch targets for mobile gym use
- Simple navigation with bottom nav bar

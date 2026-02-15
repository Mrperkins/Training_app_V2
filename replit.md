# NippardTracker - Fitness Tracking App

## Overview
A comprehensive fitness tracking app built around Jeff Nippard's Powerbuilding 4x/week and Fundamentals programs. Users can select programs, log workouts with weights/reps/RPE, receive progressive overload suggestions, and track body composition.

## Recent Changes
- **Feb 15 2026**: Expanded body composition tracker with Recharts graphs (muscle/fat trend lines, weight, body fat %, skinfold, measurements, mood & energy), time period filters (Week/Month/Quarter/Year), delta summary cards, tabbed input form (Basic/Skinfold/Measurements/Wellness), 7-site skinfold caliper tracking, clothing sizes, mood & energy scales
- **Feb 2026**: Initial build - database schema, dark theme, all 4 programs seeded with 103 exercises, workout logging, body composition tracking, progressive overload suggestions

## Project Architecture
- **Frontend**: React + Vite + TanStack Query + Wouter + Shadcn UI
- **Backend**: Express + Drizzle ORM + PostgreSQL
- **Styling**: Tailwind CSS with dark/light theme via ThemeProvider

### Key Files
- `shared/schema.ts` - Database schema (exercises, programs, workout logs, body composition)
- `server/seed.ts` - Seeds all Jeff Nippard exercises and 4 programs
- `server/routes.ts` - API routes
- `server/storage.ts` - Database storage layer
- `client/src/App.tsx` - App layout with bottom navigation
- `client/src/pages/dashboard.tsx` - Home dashboard
- `client/src/pages/programs.tsx` - Program selection
- `client/src/pages/workout.tsx` - Workout logging with set tracking
- `client/src/pages/body-composition.tsx` - Body stats tracking

### Programs
1. Powerbuilding 4x/Week (10 weeks, 4 days/week)
2. Fundamentals Full Body (8 weeks, 3 days/week)
3. Fundamentals Upper/Lower (8 weeks, 4 days/week)
4. Fundamentals Body Part Split (8 weeks, 5 days/week)

## User Preferences
- Dark-themed, premium aesthetic for gym use
- Large touch targets for mobile gym use
- Simple navigation with bottom nav bar

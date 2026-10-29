# Train With and Battle Buddies

## Battle buddies (free)
- Up to 5 buddies per person (`MAX_BUDDIES`). Add by username or an invite link (`/buddies/join/:token`, valid 14 days).
- A buddy sees when you trained, session length and your week's progress. Lift numbers are shown only if you allow it (on by default, toggle on `/buddies`). Body weight is never shared.
- Weekly score = % of your own plan done (no program counts as 3 sessions a week) + 10 per PR (max +30). Streak = consecutive weeks where both hit their plan.
- Nudge: one per buddy per 20 hours; sends an in-app and push notification.

## Train With creator channels
- A creator sets up a channel at `/studio`: name, link (`/with/:slug`), member name, price ($2.99–$19.99/month), a base program, and whether to show their real weights.
- Each finished workout is published as a session ("drop") automatically, or by hand from the studio. Members are notified.
- Members see each drop with loads scaled to their own estimated maxes, and fewer sets on low-readiness days. They run it in the normal workout screen without changing their own plan (`/workout?up=&pw=`).
- Meal plan: members get the creator's meals sized to their own calorie target (never below 1,200 kcal). Hidden for members under 18.
- Challenges: "do N of my sessions" or "any N workouts" over 3–90 days, with a leaderboard.

## Live training
- Auto-live (on by default, `/studio`): when a live-channel creator starts a workout, their channel goes live and members who follow their workouts get a notification.
- With auto-live off, the creator presses **Go live** on their workout screen or in the studio; **End live** stops it. Finishing the workout also ends it, and a live session nobody ended expires after 4 hours.
- Members see a LIVE card on the channel (and a LIVE tag in the directory and on Today) with what the creator is doing set by set; weights only if the creator shows weights.
- **Train along** starts the same planned workout in the member's workout screen. When the creator finishes and the session publishes, members who finished alongside them are credited on its board.
- Train along needs the creator's workout to come from a program; a freeform session can be watched, not joined.

## Money
- Add-on billing uses Stripe Connect destination charges: the creator is paid directly, Aithōs keeps a 30% application fee (`PLATFORM_FEE_PERCENT`) and the card fee comes out of that.
- Fans who join through a channel are attributed to the creator's referral code, so the creator also earns the existing affiliate commission on the fan's main subscription.
- Without `STRIPE_SECRET_KEY`, channels can go live and members join free (status `comp`). With Stripe on, a creator must finish payout setup before going live.

## Owner to-dos
- Turn on Stripe Connect (Express) in the Stripe dashboard and set the platform branding.
- Have a signed agreement with every creator before their name or likeness goes live, and require #ad disclosure in their promotion.
- Decide whether the 30% fee should differ for headline creators (change per creator later if needed).

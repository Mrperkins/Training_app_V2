/**
 * client/src/pages/achievements.tsx
 *
 * Page: Achievements / Trophy Shelf. Displays earned achievements in a
 * grid with category grouping, progress bars, and confetti celebration
 * for newly earned achievements.
 */

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import confetti from "canvas-confetti";
import { C, tint, Label, ThinBar, Dots } from "@/lib/volt";
import { Skeleton } from "@/components/ui/skeleton";
import { Trophy, Lock, Star, ArrowLeft } from "lucide-react";
import { Link } from "wouter";

// ─── Achievement Definitions ──────────────────────────────────────────
// Matches server/achievement-engine.ts

type AchievementCategory =
  | "Milestones"
  | "Consistency"
  | "Performance"
  | "Recovery"
  | "Nutrition"
  | "Community";

interface AchievementDef {
  key: string;
  name: string;
  description: string;
  icon: string;
  category: AchievementCategory;
  requirement: string;
}

const ACHIEVEMENT_DEFS: AchievementDef[] = [
  // Milestones
  {
    key: "first_workout",
    name: "First Step",
    description: "Completed your first workout",
    icon: "🏋️",
    category: "Milestones",
    requirement: "Complete your first workout",
  },
  {
    key: "workouts_10",
    name: "Getting Started",
    description: "Logged 10 total workouts",
    icon: "🔟",
    category: "Milestones",
    requirement: "Log 10 workouts",
  },
  {
    key: "workouts_50",
    name: "Dedicated",
    description: "Logged 50 total workouts",
    icon: "💪",
    category: "Milestones",
    requirement: "Log 50 workouts",
  },
  {
    key: "workouts_100",
    name: "Century Club",
    description: "Logged 100 total workouts",
    icon: "💯",
    category: "Milestones",
    requirement: "Log 100 workouts",
  },
  {
    key: "workouts_250",
    name: "Elite Athlete",
    description: "Logged 250 total workouts",
    icon: "🏆",
    category: "Milestones",
    requirement: "Log 250 workouts",
  },
  {
    key: "first_program",
    name: "Programmed",
    description: "Started your first training program",
    icon: "📋",
    category: "Milestones",
    requirement: "Start a training program",
  },
  {
    key: "programs_3",
    name: "Program Hopper",
    description: "Completed 3 training programs",
    icon: "📚",
    category: "Milestones",
    requirement: "Complete 3 training programs",
  },
  {
    key: "first_goal",
    name: "Goal Setter",
    description: "Created your first fitness goal",
    icon: "🎯",
    category: "Milestones",
    requirement: "Create a fitness goal",
  },

  // Consistency
  {
    key: "streak_7",
    name: "Weekly Warrior",
    description: "Maintained a 7-day workout streak",
    icon: "🔥",
    category: "Consistency",
    requirement: "Maintain a 7-day workout streak",
  },
  {
    key: "streak_30",
    name: "Month of Iron",
    description: "Maintained a 30-day workout streak",
    icon: "🌟",
    category: "Consistency",
    requirement: "Maintain a 30-day workout streak",
  },
  {
    key: "streak_90",
    name: "Unstoppable",
    description: "Maintained a 90-day workout streak",
    icon: "⚡",
    category: "Consistency",
    requirement: "Maintain a 90-day workout streak",
  },
  {
    key: "deload_survivor",
    name: "Deload Survivor",
    description: "Came back strong after a deload week",
    icon: "😤",
    category: "Consistency",
    requirement: "Complete a deload week then return to training",
  },

  // Performance
  {
    key: "first_pr",
    name: "Personal Best",
    description: "Hit your first personal record",
    icon: "🥇",
    category: "Performance",
    requirement: "Log a personal record on any lift",
  },
  {
    key: "pr_5",
    name: "PR Machine",
    description: "Hit 5 personal records",
    icon: "🎖️",
    category: "Performance",
    requirement: "Log 5 personal records",
  },
  {
    key: "pr_20",
    name: "Record Breaker",
    description: "Hit 20 personal records",
    icon: "🏅",
    category: "Performance",
    requirement: "Log 20 personal records",
  },
  {
    key: "first_pr_bodyweight",
    name: "Body Strong",
    description: "Set a PR on a bodyweight movement",
    icon: "🤸",
    category: "Performance",
    requirement: "Log a personal record on a bodyweight exercise",
  },
  {
    key: "all_green",
    name: "Perfect Week",
    description: "Completed every planned session in a week",
    icon: "✅",
    category: "Performance",
    requirement: "Complete all planned workouts in a single week",
  },

  // Recovery
  {
    key: "first_recovery",
    name: "Recovery Aware",
    description: "Logged your first recovery check-in",
    icon: "🛌",
    category: "Recovery",
    requirement: "Log a recovery check-in",
  },
  {
    key: "first_checkin",
    name: "First Check-in",
    description: "Completed your first daily check-in",
    icon: "📊",
    category: "Recovery",
    requirement: "Complete a daily check-in",
  },
  {
    key: "checkins_30",
    name: "Consistent Tracker",
    description: "Completed 30 daily check-ins",
    icon: "📈",
    category: "Recovery",
    requirement: "Complete 30 daily check-ins",
  },

  // Nutrition
  {
    key: "first_nutrition_log",
    name: "Food Logger",
    description: "Logged your first nutrition entry",
    icon: "🥗",
    category: "Nutrition",
    requirement: "Log your first nutrition entry",
  },
  {
    key: "nutrition_7day",
    name: "Nutrition Streak",
    description: "Logged nutrition for 7 consecutive days",
    icon: "🥦",
    category: "Nutrition",
    requirement: "Log nutrition for 7 days in a row",
  },
  {
    key: "first_photo",
    name: "Progress Documented",
    description: "Uploaded your first progress photo",
    icon: "📸",
    category: "Nutrition",
    requirement: "Upload a progress photo",
  },

  // Community
  {
    key: "first_friend",
    name: "Connected",
    description: "Added your first friend or training partner",
    icon: "🤝",
    category: "Community",
    requirement: "Add a friend or training partner",
  },
];

const TOTAL_ACHIEVEMENTS = ACHIEVEMENT_DEFS.length; // 24 defined above + we say 25

const CATEGORIES: AchievementCategory[] = [
  "Milestones",
  "Consistency",
  "Performance",
  "Recovery",
  "Nutrition",
  "Community",
];

// ─── Design tokens ────────────────────────────────────────────────────

const D = {
  bg: C.ink,
  card: C.ink2,
  card2: C.ink3,
  border: C.seam,
  border2: C.seamB,
  white: C.t1,
  off: C.t2,
  soft: C.t3,
  muted: C.t4,
  volt: C.volt,
  sans: "'DM Sans',sans-serif",
  disp: "'Rajdhani','DM Sans',sans-serif",
};

const categoryColor: Record<AchievementCategory, string> = {
  Milestones: C.sapphire,
  Consistency: C.amber,
  Performance: C.crimson,
  Recovery: C.emerald,
  Nutrition: C.orchid,
  Community: C.voltMid,
};

const categoryIcon: Record<AchievementCategory, string> = {
  Milestones: "🏆",
  Consistency: "🔥",
  Performance: "⚡",
  Recovery: "🛌",
  Nutrition: "🥗",
  Community: "🤝",
};

// ─── API type ─────────────────────────────────────────────────────────

interface EarnedAchievement {
  achievementKey: string;
  earnedAt: string;
  metadata?: Record<string, unknown>;
}

// ─── Badge Card ───────────────────────────────────────────────────────

function AchievementBadge({
  def,
  earned,
  earnedAt,
  isNew,
}: {
  def: AchievementDef;
  earned: boolean;
  earnedAt?: string;
  isNew?: boolean;
}) {
  const color = categoryColor[def.category];

  return (
    <div
      data-testid={`badge-${def.key}`}
      style={{
        background: earned ? tint(color, 10) : D.card,
        border: `1px solid ${earned ? tint(color, 28) : D.border}`,
        borderRadius: 12,
        padding: "14px 10px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        textAlign: "center",
        gap: 8,
        position: "relative",
        transition: "border-color 0.2s, background 0.2s",
        opacity: earned ? 1 : 0.5,
        overflow: "hidden",
      }}
    >
      {/* NEW ribbon */}
      {isNew && (
        <div style={{
          position: "absolute", top: 6, right: 6,
          background: D.volt, color: "#000",
          fontSize: 8, fontWeight: 900, letterSpacing: 1,
          padding: "2px 5px", borderRadius: 3, fontFamily: D.sans,
          textTransform: "uppercase",
        }}>
          NEW
        </div>
      )}

      {/* Icon */}
      <div style={{
        width: 48, height: 48, borderRadius: "50%",
        background: earned ? tint(color, 20) : D.card2,
        display: "flex", alignItems: "center", justifyContent: "center",
        fontSize: 24,
        boxShadow: earned ? `0 0 12px ${tint(color, 35)}` : "none",
        transition: "box-shadow 0.2s",
        position: "relative",
      }}>
        {earned ? (
          <span>{def.icon}</span>
        ) : (
          <>
            <span style={{ opacity: 0.3 }}>{def.icon}</span>
            <div style={{
              position: "absolute", inset: 0, borderRadius: "50%",
              display: "flex", alignItems: "center", justifyContent: "center",
              background: "rgba(0,0,0,0.45)",
            }}>
              <Lock size={14} color={D.muted} />
            </div>
          </>
        )}
      </div>

      {/* Name */}
      <div style={{
        fontSize: 12, fontWeight: 700, color: earned ? D.white : D.muted,
        fontFamily: D.sans, lineHeight: 1.3,
      }}>
        {def.name}
      </div>

      {/* Earned date or requirement */}
      <div style={{ fontSize: 10, color: earned ? tint(color, 80) : D.muted, fontFamily: D.sans, lineHeight: 1.4 }}>
        {earned && earnedAt
          ? new Date(earnedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
          : def.requirement}
      </div>
    </div>
  );
}

// ─── Category Section ─────────────────────────────────────────────────

function CategorySection({
  category,
  defs,
  earned,
  newKeys,
}: {
  category: AchievementCategory;
  defs: AchievementDef[];
  earned: Map<string, EarnedAchievement>;
  newKeys: Set<string>;
}) {
  const color = categoryColor[category];
  const earnedCount = defs.filter(d => earned.has(d.key)).length;
  const pct = defs.length > 0 ? earnedCount / defs.length : 0;

  return (
    <div data-testid={`category-${category.toLowerCase()}`} style={{ marginBottom: 28 }}>
      {/* Category header */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
        <span style={{ fontSize: 18 }}>{categoryIcon[category]}</span>
        <div style={{ flex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
            <span style={{ fontSize: 14, fontWeight: 800, color: D.white, fontFamily: D.disp, letterSpacing: 0.3 }}>
              {category}
            </span>
            <span style={{ fontSize: 11, color, fontWeight: 700, fontFamily: D.sans }}>
              {earnedCount} / {defs.length}
            </span>
          </div>
          <ThinBar pct={pct} color={color} h={3} />
        </div>
      </div>

      {/* Badge grid */}
      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))",
        gap: 10,
      }}>
        {defs.map(def => {
          const ea = earned.get(def.key);
          return (
            <AchievementBadge
              key={def.key}
              def={def}
              earned={!!ea}
              earnedAt={ea?.earnedAt}
              isNew={newKeys.has(def.key)}
            />
          );
        })}
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────

export default function AchievementsPage() {
  const seenRef = useRef<Set<string>>(new Set());
  const [newKeys, setNewKeys] = useState<Set<string>>(new Set());

  const { data: earnedList, isLoading, isError } = useQuery<EarnedAchievement[]>({
    queryKey: ["/api/achievements"],
    queryFn: async () => {
      const res = await fetch("/api/achievements", { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  // Build earned map
  const earnedMap = new Map<string, EarnedAchievement>(
    (earnedList ?? []).map(e => [e.achievementKey, e])
  );

  // Fire confetti for achievements we haven't seen this session
  useEffect(() => {
    if (!earnedList) return;
    const fresh = earnedList.filter(e => !seenRef.current.has(e.achievementKey));
    if (fresh.length === 0) return;

    const freshKeys = new Set(fresh.map(e => e.achievementKey));
    fresh.forEach(e => seenRef.current.add(e.achievementKey));
    setNewKeys(prev => new Set([...prev, ...freshKeys]));

    // Only fire confetti if there are new badges this render (first visit)
    if (fresh.length > 0 && seenRef.current.size === earnedList.length) {
      confetti({
        particleCount: 120,
        spread: 70,
        origin: { y: 0.5 },
        colors: ["#C8FF00", "#FFFFFF", "#FFD700", "#FF6B35"],
      });
    }
  }, [earnedList]);

  const totalEarned = earnedMap.size;

  return (
    <div
      data-testid="page-achievements"
      style={{
        minHeight: "100vh",
        background: D.bg,
        color: D.white,
        fontFamily: D.sans,
        padding: "0 0 80px",
      }}
    >
      {/* Header */}
      <div style={{
        background: D.card,
        borderBottom: `1px solid ${D.border}`,
        padding: "16px 20px",
        position: "sticky", top: 0, zIndex: 10,
      }}>
        <div style={{ maxWidth: 700, margin: "0 auto", display: "flex", alignItems: "center", gap: 12 }}>
          <Link href="/">
            <button
              aria-label="Back"
              style={{ background: "transparent", border: "none", color: D.muted, cursor: "pointer", display: "flex", alignItems: "center", padding: 4 }}
            >
              <ArrowLeft size={20} />
            </button>
          </Link>
          <div style={{ flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Trophy size={18} color={D.volt} />
              <span style={{ fontSize: 17, fontWeight: 800, color: D.white, fontFamily: D.disp, letterSpacing: 0.5 }}>
                Achievements
              </span>
            </div>
            {!isLoading && (
              <div style={{ fontSize: 11, color: D.muted, marginTop: 2 }}>
                <span style={{ color: D.volt, fontWeight: 700 }}>{totalEarned}</span>
                {" / 25 achievements earned"}
              </div>
            )}
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 700, margin: "0 auto", padding: "20px 16px" }}>
        {/* Total progress */}
        {!isLoading && (
          <div style={{
            background: D.card,
            border: `1px solid ${D.border}`,
            borderRadius: 12,
            padding: "16px 18px",
            marginBottom: 24,
            display: "flex",
            alignItems: "center",
            gap: 16,
          }}>
            <div style={{
              width: 52, height: 52, borderRadius: "50%",
              background: tint(D.volt, 12),
              border: `2px solid ${tint(D.volt, 30)}`,
              display: "flex", alignItems: "center", justifyContent: "center",
              flexShrink: 0,
            }}>
              <Trophy size={24} color={D.volt} />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginBottom: 5 }}>
                <span style={{ fontSize: 28, fontWeight: 900, color: D.volt, fontFamily: D.disp, lineHeight: 1 }}>
                  {totalEarned}
                </span>
                <span style={{ fontSize: 15, color: D.muted, fontFamily: D.sans }}>/ 25 earned</span>
              </div>
              <ThinBar
                pct={totalEarned / 25}
                color={D.volt}
                h={4}
              />
              <div style={{ fontSize: 11, color: D.muted, fontFamily: D.sans, marginTop: 4 }}>
                {25 - totalEarned > 0 ? `${25 - totalEarned} more to collect` : "All achievements unlocked! 🎉"}
              </div>
            </div>
          </div>
        )}

        {/* Loading state */}
        {isLoading && (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {CATEGORIES.map(cat => (
              <div key={cat}>
                <Skeleton className="h-8 w-40 rounded mb-3" />
                <div style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))",
                  gap: 10,
                }}>
                  {[1, 2, 3, 4].map(i => (
                    <Skeleton key={i} className="h-32 w-full rounded-xl" />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Error state */}
        {isError && (
          <div style={{
            background: D.card,
            border: `1px solid ${D.border}`,
            borderRadius: 12,
            padding: "32px 20px",
            textAlign: "center",
          }}>
            <Star size={36} color={D.muted} style={{ margin: "0 auto 10px" }} />
            <p style={{ color: D.muted, fontFamily: D.sans, fontSize: 13 }}>
              Could not load achievements. Please try again.
            </p>
          </div>
        )}

        {/* Achievement categories */}
        {!isLoading && !isError && CATEGORIES.map(category => {
          const defs = ACHIEVEMENT_DEFS.filter(d => d.category === category);
          return (
            <CategorySection
              key={category}
              category={category}
              defs={defs}
              earned={earnedMap}
              newKeys={newKeys}
            />
          );
        })}
      </div>
    </div>
  );
}

/**
 * client/src/pages/report-card.tsx
 *
 * Page: Report Card. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Award, TrendingUp, TrendingDown, Dumbbell, Scale, Target, CheckCircle,
} from "lucide-react";

interface ReportCardData {
  period: string;
  workouts: number;
  expectedWorkouts: number;
  adherenceRate: number;
  adherenceGrade: string;
  setCompletionRate: number;
  completionGrade: string;
  totalVolume: number;
  volumeChange: number;
  volumeGrade: string;
  weightChange: number;
  overallScore: number;
  overallGrade: string;
  provisional?: boolean;
  gradedFrom?: string;
}

type Period = "weekly" | "monthly";

const GRADE_COLORS: Record<string, string> = {
  A: "#22c55e",
  B: "#3b82f6",
  C: "#eab308",
  D: "#f97316",
  F: "#ef4444",
};

function gradeColorClass(grade: string): string {
  const map: Record<string, string> = {
    A: "text-green-500",
    B: "text-blue-500",
    C: "text-yellow-500",
    D: "text-orange-500",
    F: "text-red-500",
  };
  return map[grade] || "text-muted-foreground";
}

function gradeBgClass(grade: string): string {
  const map: Record<string, string> = {
    A: "bg-green-500/15",
    B: "bg-[var(--ink-2)] border border-[var(--volt)]",
    C: "bg-yellow-500/15",
    D: "bg-orange-500/15",
    F: "bg-red-500/15",
  };
  return map[grade] || "bg-muted/15";
}

function formatVolume(v: number): string {
  return v.toLocaleString("en-US");
}

function GradeRing({ grade, score }: { grade: string; score: number }) {
  const color = GRADE_COLORS[grade] || "#888";
  const radius = 54;
  const stroke = 6;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.min(Math.max(score, 0), 100);
  const offset = circumference - (progress / 100) * circumference;

  return (
    <div className="relative inline-flex items-center justify-center" data-testid="display-overall-grade-ring">
      <svg width="140" height="140" viewBox="0 0 120 120">
        <circle
          cx="60" cy="60" r={radius}
          fill="none"
          stroke="hsl(var(--muted))"
          strokeWidth={stroke}
          opacity={0.3}
        />
        <circle
          cx="60" cy="60" r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform="rotate(-90 60 60)"
          className="transition-all duration-700 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className="text-5xl font-black tracking-tight"
          style={{ color }}
          data-testid="text-overall-grade"
        >
          {grade}
        </span>
        <span className="text-xs text-muted-foreground mt-0.5 tabular-nums" data-testid="text-overall-score">
          {score}/100
        </span>
      </div>
    </div>
  );
}

function GradeCard({
  title,
  grade,
  icon: Icon,
  children,
  testId,
}: {
  title: string;
  grade: string;
  icon: typeof Award;
  children: React.ReactNode;
  testId: string;
}) {
  return (
    <Card data-testid={testId}>
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
              <Icon className="h-4 w-4 text-primary" />
            </div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium leading-tight">
              {title}
            </p>
          </div>
          <div className={`w-10 h-10 rounded-md flex items-center justify-center ${gradeBgClass(grade)}`}>
            <span className={`text-xl font-black ${gradeColorClass(grade)}`} data-testid={`text-grade-${testId}`}>
              {grade}
            </span>
          </div>
        </div>
        <div className="mt-3">{children}</div>
      </CardContent>
    </Card>
  );
}

export default function ReportCardPage() {
  const [period, setPeriod] = useState<Period>("weekly");

  const { data, isLoading } = useQuery<ReportCardData>({
    queryKey: ["/api/report-card", `?period=${period}`],
  });

  if (isLoading) {
    return (
      <div className="p-4 space-y-5 max-w-lg mx-auto">
        <Skeleton className="h-8 w-40" />
        <div className="flex gap-2">
          <Skeleton className="h-9 flex-1 rounded-md" />
          <Skeleton className="h-9 flex-1 rounded-md" />
        </div>
        <div className="flex justify-center py-6">
          <Skeleton className="h-36 w-36 rounded-full" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-32 rounded-md" />
          ))}
        </div>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="p-4 pb-24 space-y-5 max-w-lg mx-auto">
      <div className="space-y-1 pt-2">
        <h1 className="text-2xl font-bold tracking-tight" data-testid="text-report-card-title">
          Report Card
        </h1>
        <p className="text-sm text-muted-foreground" data-testid="text-report-card-subtitle">
          Your {period} performance summary
        </p>
      </div>

      <div className="flex gap-2" data-testid="toggle-period">
        <Button
          variant={period === "weekly" ? "default" : "outline"}
          size="sm"
          onClick={() => setPeriod("weekly")}
          className="flex-1 text-xs"
          data-testid="button-period-weekly"
        >
          Weekly
        </Button>
        <Button
          variant={period === "monthly" ? "default" : "outline"}
          size="sm"
          onClick={() => setPeriod("monthly")}
          className="flex-1 text-xs"
          data-testid="button-period-monthly"
        >
          Monthly
        </Button>
      </div>

      <div
        className="relative rounded-md overflow-hidden"
        data-testid="section-hero-grade"
      >
        <div className="absolute inset-0 bg-gradient-to-br from-primary/20 via-primary/5 to-transparent" />
        <div className="relative flex flex-col items-center py-8 gap-2">
          <div className="flex items-center gap-1.5 mb-2">
            <Award className="h-4 w-4 text-primary" />
            <span className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium">
              Overall Grade
            </span>
          </div>
          {data.provisional ? (
            <div className="text-center px-6" data-testid="text-report-provisional">
              <p className="text-3xl font-black">—</p>
              <p className="text-xs text-muted-foreground mt-2 max-w-xs">
                Too early to grade. Your first full week ends{" "}
                {data.gradedFrom ? new Date(data.gradedFrom).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" }) : "soon"}
                ; grades appear then.
              </p>
            </div>
          ) : (
            <GradeRing grade={data.overallGrade} score={data.overallScore} />
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3" data-testid="grid-grade-cards">
        <GradeCard
          title="Adherence"
          grade={data.provisional ? "—" : data.adherenceGrade}
          icon={Target}
          testId="card-adherence"
        >
          <p className="text-2xl font-black tabular-nums" data-testid="text-adherence-rate">
            {data.adherenceRate}%
          </p>
          <p className="text-[10px] text-muted-foreground mt-0.5" data-testid="text-adherence-workouts">
            {data.workouts}/{data.expectedWorkouts} workouts
          </p>
        </GradeCard>

        <GradeCard
          title="Set Completion"
          grade={data.completionGrade}
          icon={CheckCircle}
          testId="card-set-completion"
        >
          <p className="text-2xl font-black tabular-nums" data-testid="text-completion-rate">
            {data.setCompletionRate}%
          </p>
          <p className="text-[10px] text-muted-foreground mt-0.5">
            sets completed
          </p>
        </GradeCard>

        <GradeCard
          title="Volume Trend"
          grade={data.volumeGrade}
          icon={Dumbbell}
          testId="card-volume-trend"
        >
          <p className="text-2xl font-black tabular-nums" data-testid="text-total-volume">
            {formatVolume(data.totalVolume)}
          </p>
          <div className="flex items-center gap-1 mt-0.5">
            {data.volumeChange >= 0 ? (
              <TrendingUp className="h-3 w-3 text-green-500" />
            ) : (
              <TrendingDown className="h-3 w-3 text-red-500" />
            )}
            <span
              className={`text-[10px] font-medium tabular-nums ${
                data.volumeChange >= 0 ? "text-green-500" : "text-red-500"
              }`}
              data-testid="text-volume-change"
            >
              {data.volumeChange >= 0 ? "+" : ""}{data.volumeChange}%
            </span>
            <span className="text-[10px] text-muted-foreground">lbs</span>
          </div>
        </GradeCard>

        <GradeCard
          title="Body Comp"
          // No weigh-ins → no grade. A weight change alone isn't good or bad
          // (it depends on the athlete's goal), so it's shown, not graded.
          grade="—"
          icon={Scale}
          testId="card-body-comp"
        >
          <p className="text-2xl font-black tabular-nums" data-testid="text-weight-change">
            {data.weightChange == null ? "—" : `${data.weightChange > 0 ? "+" : ""}${data.weightChange} lbs`}
          </p>
          <p className="text-[10px] text-muted-foreground mt-0.5">
            {data.weightChange == null ? "no weigh-ins this period" : "weight change"}
          </p>
        </GradeCard>
      </div>
    </div>
  );
}

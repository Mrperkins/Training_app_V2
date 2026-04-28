// Task #300 — Sub-program card for the athlete dashboard.
//
// Renders the engine's current "active block" with its rationale,
// intensity / volume bands, and the locked-out exercise categories. The
// data comes from /api/state-machine/me which now embeds the
// SUB_PROGRAM_METADATA registry fields. Falls back gracefully when the
// engine hasn't seeded a key yet (brand-new account, never evaluated).

import { Activity, Lock, AlertTriangle, ShieldCheck } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export interface SubProgramSnapshot {
  activeSubProgramKey: string | null;
  activeSubProgramLabel: string | null;
  activeSubProgramRationale?: string | null;
  activeSubProgramLockedExercises?: string[];
  activeSubProgramIntensityBand?: string | null;
  activeSubProgramVolumeBand?: string | null;
  activeSubProgramGates?: string[];
  activeSubProgramTags?: string[];
  subProgramTrigger?: string | null;
  coachOverrideSubProgramKey?: string | null;
  coachBlockedTransitions?: boolean;
}

interface SubProgramCardProps {
  snapshot: SubProgramSnapshot | null | undefined;
}

export function SubProgramCard({ snapshot }: SubProgramCardProps) {
  if (!snapshot?.activeSubProgramKey) return null;
  const label = snapshot.activeSubProgramLabel ?? snapshot.activeSubProgramKey;
  const rationale = snapshot.activeSubProgramRationale ?? null;
  const locked = snapshot.activeSubProgramLockedExercises ?? [];
  const intensity = snapshot.activeSubProgramIntensityBand;
  const volume = snapshot.activeSubProgramVolumeBand;
  const tags = snapshot.activeSubProgramTags ?? [];
  const overridden = !!snapshot.coachOverrideSubProgramKey;

  return (
    <Card data-testid="card-sub-program">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-primary" />
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Active block
              </span>
              {overridden && (
                <Badge variant="outline" className="text-[10px]" data-testid="badge-coach-override">
                  Coach pinned
                </Badge>
              )}
              {snapshot.coachBlockedTransitions && (
                <Badge variant="outline" className="text-[10px]" data-testid="badge-transitions-blocked">
                  Transitions paused
                </Badge>
              )}
            </div>
            <h3
              className="text-base font-semibold leading-tight"
              data-testid="text-sub-program-label"
            >
              {label}
            </h3>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {rationale && (
          <p
            className="text-xs leading-relaxed text-muted-foreground"
            data-testid="text-sub-program-rationale"
          >
            {rationale}
          </p>
        )}
        {(intensity || volume) && (
          <div className="grid grid-cols-2 gap-2">
            {intensity && (
              <div
                className="rounded-md border border-border bg-muted/30 px-2 py-1.5"
                data-testid="text-sub-program-intensity"
              >
                <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  Intensity
                </div>
                <div className="text-xs font-semibold">{intensity}</div>
              </div>
            )}
            {volume && (
              <div
                className="rounded-md border border-border bg-muted/30 px-2 py-1.5"
                data-testid="text-sub-program-volume"
              >
                <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  Volume
                </div>
                <div className="text-xs font-semibold">{volume}</div>
              </div>
            )}
          </div>
        )}
        {locked.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <Lock className="h-3 w-3 text-amber-500" />
              <span className="text-[10px] font-medium uppercase tracking-wider text-amber-500">
                Locked out
              </span>
            </div>
            <div className="flex flex-wrap gap-1" data-testid="list-sub-program-locked">
              {locked.map((item) => (
                <Badge
                  key={item}
                  variant="secondary"
                  className="text-[10px] font-normal"
                  data-testid={`chip-locked-${item.replace(/\s+/g, "-").toLowerCase()}`}
                >
                  {item}
                </Badge>
              ))}
            </div>
          </div>
        )}
        {tags.length > 0 && (
          <div className="flex flex-wrap gap-1" data-testid="list-sub-program-tags">
            {tags.map((tag) => (
              <Badge
                key={tag}
                variant="outline"
                className="text-[10px] font-normal"
                data-testid={`chip-tag-${tag.replace(/\s+/g, "-").toLowerCase()}`}
              >
                {tag}
              </Badge>
            ))}
          </div>
        )}
        {snapshot.subProgramTrigger && (
          <div className="flex items-center gap-1.5 border-t border-border pt-2">
            {snapshot.subProgramTrigger === "pain24h" || snapshot.subProgramTrigger === "domingDetected" ? (
              <AlertTriangle className="h-3 w-3 text-destructive" />
            ) : (
              <ShieldCheck className="h-3 w-3 text-emerald-500" />
            )}
            <span
              className="text-[10px] text-muted-foreground"
              data-testid="text-sub-program-trigger"
            >
              Last transition: {snapshot.subProgramTrigger}
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

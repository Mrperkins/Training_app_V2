/**
 * client/src/pages/recomp.tsx
 *
 * Page: Recomp. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { Card as SurfaceCard, Kicker, Title } from "@/components/community-ui";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useState, useRef, useCallback } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useUnits } from "@/hooks/use-units";
import { lbToKg } from "@/lib/units";
import { BodyMap, bodyMapSex, type MuscleGroup } from "@/components/muscle-map/BodyMap";
import {
  Camera, Sparkles, Trophy, Flame, Zap, Shield, Swords,
  TrendingUp, Star, ChevronDown, ChevronUp, Upload,
  Brain, Target, Award, Crown, Trash2, Eye
} from "lucide-react";

interface MuscleXP {
  shoulders: number;
  chest: number;
  arms: number;
  core: number;
  back: number;
  legs: number;
}

interface Achievement {
  id: string;
  name: string;
  description: string;
  unlocked: boolean;
}

interface RecompStats {
  muscleXP: MuscleXP;
  totalXP: number;
  recompLevel: number;
  streakDays: number;
  streakMultiplier: number;
  achievements: Achievement[];
  photoCount: number;
  workoutCount: number;
  latestSnapshot: {
    weightLb: number | null;
    leanMassLb: number | null;
    fatMassLb: number | null;
    waterPercent: number | null;
    recordedAt: string;
  } | null;
}

interface ProgressPhoto {
  id: number;
  photoData: string;
  poseType: string;
  weekLabel: string | null;
  recordedAt: string;
  notes: string | null;
  aiAnalysis: string | null;
  aiRegionHighlights: Record<string, { change: string; detail: string }> | null;
}

interface AIAnalysis {
  summary: string;
  regionHighlights: Record<string, { change: string; detail: string }>;
  overallScore: number;
  motivationalNote: string;
}

const MUSCLE_REGIONS: Array<{ id: keyof MuscleXP; label: string; icon: typeof Shield }> = [
  { id: "shoulders", label: "Shoulders", icon: Shield },
  { id: "chest", label: "Chest", icon: Target },
  { id: "arms", label: "Arms", icon: Swords },
  { id: "back", label: "Back", icon: Shield },
  { id: "core", label: "Core", icon: Flame },
  { id: "legs", label: "Legs", icon: Zap },
];

const POSE_TYPES = ["Front Relaxed", "Front Double Bicep", "Side Chest", "Back Lat Spread", "Back Double Bicep", "Side Tricep"];

function getXPLevel(xp: number): number {
  return Math.floor(Math.sqrt(xp / 50)) + 1;
}

function getXPProgress(xp: number): number {
  const level = getXPLevel(xp);
  const currentLevelXP = ((level - 1) ** 2) * 50;
  const nextLevelXP = (level ** 2) * 50;
  return Math.min(100, ((xp - currentLevelXP) / (nextLevelXP - currentLevelXP)) * 100);
}

function getRegionColor(xp: number): string {
  // One accent that fills in as she builds, not six unrelated colours.
  if (xp >= 2000) return "var(--volt)";
  if (xp >= 500) return "color-mix(in srgb, var(--volt) 78%, var(--ink-3))";
  if (xp >= 100) return "color-mix(in srgb, var(--volt) 55%, var(--ink-3))";
  return "var(--t3)";
}

function getRegionGlow(xp: number): number {
  if (xp >= 5000) return 0.9;
  if (xp >= 2000) return 0.7;
  if (xp >= 1000) return 0.5;
  if (xp >= 500) return 0.35;
  if (xp >= 100) return 0.2;
  return 0.05;
}

const REGION_TO_GROUPS: Record<keyof MuscleXP, MuscleGroup[]> = {
  shoulders: ["SHOULDERS_FRONT", "SHOULDERS_SIDE", "SHOULDERS_REAR"],
  chest: ["CHEST"],
  arms: ["BICEPS", "TRICEPS", "FOREARMS"],
  back: ["TRAPEZIUS", "RHOMBOIDS", "LATS", "BACK_LOWER"],
  core: ["CORE", "OBLIQUES"],
  legs: ["QUADS", "HAMSTRINGS", "GLUTES", "CALVES", "ADDUCTORS", "ABDUCTORS"],
};
const GROUP_TO_REGION: Partial<Record<MuscleGroup, keyof MuscleXP>> = Object.fromEntries(
  (Object.entries(REGION_TO_GROUPS) as Array<[keyof MuscleXP, MuscleGroup[]]>).flatMap(([r, gs]) => gs.map((g) => [g, r])),
);

// Muscle Power Map: the shared MuscleMap body, each region tinted by its XP.
function BodySilhouette({ muscleXP, selectedRegion, onSelectRegion }: {
  muscleXP: MuscleXP;
  selectedRegion: keyof MuscleXP | null;
  onSelectRegion: (region: keyof MuscleXP) => void;
}) {
  const { data: profile } = useQuery<{ sex?: string | null } | null>({ queryKey: ["/api/profile"], staleTime: 60_000 });
  const values: Partial<Record<MuscleGroup, number>> = {};
  const labels: Partial<Record<MuscleGroup, string>> = {};
  for (const { id, label } of MUSCLE_REGIONS) {
    for (const g of REGION_TO_GROUPS[id]) {
      const xp = muscleXP[id] || 0;
      // Untrained regions stay as bare photo; trained ones tint by tier.
      values[g] = xp >= 100 ? getRegionGlow(xp) : 0;
      labels[g] = label;
    }
  }
  const highlight = selectedRegion ? REGION_TO_GROUPS[selectedRegion].map((group) => ({ group })) : [];
  return (
    <div data-testid="svg-body-silhouette">
      <BodyMap
        view="both"
        sex={bodyMapSex(profile?.sex)}
        variant="photo"
        height={300}
        values={values}
        highlight={highlight}
        groupLabels={labels}
        onSelect={(g) => { const r = GROUP_TO_REGION[g]; if (r) onSelectRegion(r); }}
        ariaLabel="Muscle power map"
        testIdPrefix="region"
      />
    </div>
  );
}

function HeroSection({ stats }: { stats: RecompStats }) {
  const levelProgress = stats.recompLevel > 0
    ? ((stats.totalXP - ((stats.recompLevel - 1) ** 2 * 100)) / (stats.recompLevel ** 2 * 100 - (stats.recompLevel - 1) ** 2 * 100)) * 100
    : 0;

  return (
    <section data-testid="hero-recomp" style={{ display: "grid", gap: 18 }}>
      <Title sub="Every session and photo adds up here.">Recomp quest</Title>
      <SurfaceCard>
        <div className="grid grid-cols-3" style={{ marginBottom: 16 }}>
          {[
            { label: "Level", value: stats.recompLevel, id: "text-recomp-level" },
            { label: "Total XP", value: stats.totalXP.toLocaleString(), id: "text-total-xp" },
            { label: "Streak", value: `${stats.streakDays}d`, id: "text-streak" },
          ].map((m) => (
            <div key={m.id} style={{ display: "grid", gap: 4 }}>
              <Kicker>{m.label}</Kicker>
              <div className="text-2xl font-medium tabular-nums text-foreground" data-testid={m.id}>{m.value}</div>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between text-xs" style={{ marginBottom: 8, color: "var(--t2)" }}>
          <span>Level {stats.recompLevel} to {stats.recompLevel + 1}</span>
          <span>{stats.streakMultiplier}x streak bonus</span>
        </div>
        <div className="h-[4px] rounded-full bg-[var(--ink-5)] overflow-hidden">
          <div
            className="h-full rounded-full bg-[var(--volt)] transition-all duration-700"
            style={{ width: `${Math.min(100, Math.max(0, levelProgress))}%` }}
            data-testid="progress-level"
          />
        </div>
      </SurfaceCard>
    </section>
  );
}

function MuscleXPCard({ muscleXP, selectedRegion, onSelectRegion }: {
  muscleXP: MuscleXP;
  selectedRegion: keyof MuscleXP | null;
  onSelectRegion: (region: keyof MuscleXP) => void;
}) {
  return (
    <Card className="rounded-[20px] border border-[var(--seam)] bg-[var(--ink-2)] overflow-hidden" data-testid="card-muscle-xp">
      <CardContent className="p-0">
        <div className="p-4 pb-2">
          <div className="flex items-center gap-2 mb-3">
            <Swords className="h-4 w-4 text-[var(--volt)]" />
            <span className="text-sm font-bold text-foreground">Muscle Power Map</span>
          </div>
        </div>

        <div className="flex flex-col">
          <div className="flex items-center justify-center px-2 pb-2">
            <BodySilhouette
              muscleXP={muscleXP}
              selectedRegion={selectedRegion}
              onSelectRegion={onSelectRegion}
            />
          </div>

          <div className="p-4 pt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
            {MUSCLE_REGIONS.map(({ id, label, icon: Icon }) => {
              const xp = muscleXP[id] || 0;
              const level = getXPLevel(xp);
              const progress = getXPProgress(xp);
              const color = getRegionColor(xp);
              const isSelected = selectedRegion === id;

              return (
                <button
                  key={id}
                  className={`w-full text-left p-2 rounded-lg transition-all ${
                    isSelected ? "bg-white/10 ring-1 ring-white/20" : "bg-white/5 hover:bg-white/8"
                  }`}
                  onClick={() => onSelectRegion(id)}
                  data-testid={`button-muscle-${id}`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-1.5">
                      <Icon className="h-3 w-3" style={{ color }} />
                      <span className="text-xs font-medium text-[var(--t2)]">{label}</span>
                    </div>
                    <Badge variant="outline" className="text-[11px] px-1.5 py-0 h-4 border-0" style={{ backgroundColor: "var(--ink-4)", color: xp >= 100 ? "var(--volt)" : "var(--t2)" }}>
                      Lv.{level}
                    </Badge>
                  </div>
                  <div className="h-1.5 bg-[var(--ink-2)] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${progress}%`, backgroundColor: color }}
                    />
                  </div>
                  <div className="text-[11px] text-[var(--t4)] mt-0.5">{xp.toLocaleString()} XP</div>
                </button>
              );
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function AchievementsSection({ achievements }: { achievements: Achievement[] }) {
  const [expanded, setExpanded] = useState(false);
  const unlocked = achievements.filter(a => a.unlocked);
  const locked = achievements.filter(a => !a.unlocked);
  const displayList = expanded ? achievements : achievements.slice(0, 6);

  const achievementIcons: Record<string, typeof Trophy> = {
    first_photo: Camera,
    five_photos: Camera,
    first_analysis: Brain,
    ten_workouts: Flame,
    fifty_workouts: Swords,
    level_5: Star,
    level_10: Crown,
    chest_1000: Target,
    back_1000: Shield,
    legs_1000: Zap,
  };

  return (
    <Card className="rounded-[20px] border border-[var(--seam)] bg-[var(--ink-2)]" data-testid="card-achievements">
      <CardContent className="p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-[var(--volt)]" />
            <span className="text-sm font-bold text-foreground">Achievements</span>
          </div>
          <Badge variant="outline" className="text-[11px] border-[var(--seam)] text-[var(--volt)]">
            {unlocked.length}/{achievements.length}
          </Badge>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {displayList.map((ach) => {
            const Icon = achievementIcons[ach.id] || Award;
            return (
              <div
                key={ach.id}
                className={`relative rounded-xl p-2.5 text-center transition-all ${
                  ach.unlocked
                    ? "bg-[var(--ink-2)] border border-[var(--seam)]"
                    : "border border-dashed border-[var(--seam)]"
                }`}
                data-testid={`achievement-${ach.id}`}
              >
                <Icon className={`h-5 w-5 mx-auto mb-1 ${ach.unlocked ? "text-[var(--volt)]" : "text-[var(--t4)]"}`} />
                <div className={`text-[11px] font-bold leading-tight ${ach.unlocked ? "text-foreground" : "text-[var(--t4)]"}`}>
                  {ach.name}
                </div>
                <div className="text-[11px] text-[var(--t4)] mt-0.5 leading-tight">{ach.description}</div>
              </div>
            );
          })}
        </div>

        {achievements.length > 6 && (
          <Button
            variant="ghost"
            size="sm"
            className="w-full mt-2 text-xs text-[var(--t3)]"
            onClick={() => setExpanded(!expanded)}
            data-testid="button-toggle-achievements"
          >
            {expanded ? <ChevronUp className="h-3 w-3 mr-1" /> : <ChevronDown className="h-3 w-3 mr-1" />}
            {expanded ? "Show Less" : `Show All (${achievements.length})`}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function PhotoUpload({ onUpload }: { onUpload: (data: string, poseType: string, weekLabel: string) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [selectedPose, setSelectedPose] = useState(POSE_TYPES[0]);
  const [weekLabel, setWeekLabel] = useState("Week 1");
  const [preview, setPreview] = useState<string | null>(null);

  const handleFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const result = ev.target?.result as string;
      setPreview(result);
    };
    reader.readAsDataURL(file);
  }, []);

  const handleUpload = () => {
    if (preview) {
      onUpload(preview, selectedPose, weekLabel);
      setPreview(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <Card className="rounded-[20px] border border-[var(--seam)] bg-[var(--ink-2)]" data-testid="card-photo-upload">
      <CardContent className="p-4">
        <div className="flex items-center gap-2 mb-3">
          <Camera className="h-4 w-4 text-[var(--volt)]" />
          <span className="text-sm font-bold text-foreground">Progress Photo</span>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={handleFileChange}
          data-testid="input-photo-file"
        />

        {!preview ? (
          <button
            className="w-full h-40 border-2 border-dashed border-[var(--ink-5)] rounded-xl flex flex-col items-center justify-center gap-2 hover:border-[var(--seam)] hover:bg-[var(--volt)] transition-all"
            onClick={() => fileRef.current?.click()}
            data-testid="button-select-photo"
          >
            <Upload className="h-8 w-8 text-[var(--t4)]" />
            <span className="text-xs text-[var(--t3)]">Tap to capture or upload photo</span>
          </button>
        ) : (
          <div className="space-y-3">
            <div className="relative rounded-xl overflow-hidden">
              <img src={preview} alt="Preview" className="w-full h-48 object-cover" data-testid="img-photo-preview" />
              <button aria-label="Clear preview"
                className="absolute top-2 right-2 bg-black/60 rounded-full p-1.5"
                onClick={() => { setPreview(null); if (fileRef.current) fileRef.current.value = ""; }}
                data-testid="button-clear-preview"
              >
                <Trash2 className="h-3.5 w-3.5 text-foreground" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-[var(--t3)] uppercase tracking-wider mb-1 block">Pose</label>
                <select
                  value={selectedPose}
                  onChange={(e) => setSelectedPose(e.target.value)}
                  className="w-full bg-[var(--ink-2)] border border-[var(--ink-5)] rounded-lg px-2 py-1.5 text-xs text-foreground"
                  data-testid="select-pose-type"
                >
                  {POSE_TYPES.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-[var(--t3)] uppercase tracking-wider mb-1 block">Week</label>
                <input
                  value={weekLabel}
                  onChange={(e) => setWeekLabel(e.target.value)}
                  className="w-full bg-[var(--ink-2)] border border-[var(--ink-5)] rounded-lg px-2 py-1.5 text-xs text-foreground"
                  data-testid="input-week-label"
                />
              </div>
            </div>

            <Button
              className="w-full bg-[var(--ink-2)] text-foreground font-bold"
              onClick={handleUpload}
              data-testid="button-upload-photo"
            >
              <Upload className="h-4 w-4 mr-2" />
              Save Progress Photo
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function PhotoGallery({ photos, onAnalyze, analyzingId }: {
  photos: ProgressPhoto[];
  onAnalyze: (id: number) => void;
  analyzingId: number | null;
}) {
  const [selectedPhoto, setSelectedPhoto] = useState<ProgressPhoto | null>(null);
  const [compareMode, setCompareMode] = useState(false);
  const [comparePhoto, setComparePhoto] = useState<ProgressPhoto | null>(null);
  const [sliderPos, setSliderPos] = useState(50);

  const deleteMutation = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/progress-photos/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/progress-photos"] });
      queryClient.invalidateQueries({ queryKey: ["/api/recomp-stats"] });
      setSelectedPhoto(null);
    },
  });

  if (photos.length === 0) {
    return (
      <Card className="rounded-[20px] border border-[var(--seam)] bg-[var(--ink-2)]" data-testid="card-photo-gallery-empty">
        <CardContent className="p-6 text-center">
          <Camera className="h-10 w-10 text-[var(--t4)] mx-auto mb-2" />
          <p className="text-sm text-[var(--t3)]">No progress photos yet</p>
          <p className="text-xs text-[var(--t4)] mt-1">Upload your first photo to start tracking</p>
        </CardContent>
      </Card>
    );
  }

  if (compareMode && selectedPhoto && comparePhoto) {
    return (
      <Card className="rounded-[20px] border border-[var(--seam)] bg-[var(--ink-2)]" data-testid="card-photo-compare">
        <CardContent className="p-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-bold text-foreground">Before / After</span>
            <Button variant="ghost" size="sm" className="text-xs" onClick={() => { setCompareMode(false); setComparePhoto(null); }} data-testid="button-exit-compare">
              Exit Compare
            </Button>
          </div>

          <div className="relative h-64 rounded-xl overflow-hidden">
            <img
              src={comparePhoto.photoData}
              alt="Before"
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div
              className="absolute inset-0 overflow-hidden"
              style={{ width: `${sliderPos}%` }}
            >
              <img
                src={selectedPhoto.photoData}
                alt="After"
                className="absolute inset-0 w-full h-full object-cover"
                style={{ width: `${10000 / sliderPos}%`, maxWidth: "none" }}
              />
            </div>
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-white shadow-lg cursor-col-resize"
              style={{ left: `${sliderPos}%` }}
            >
              <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-6 h-6 bg-white rounded-full flex items-center justify-center shadow-lg">
                <div className="text-[11px] font-bold text-slate-900">↔</div>
              </div>
            </div>
            <input
              type="range"
              min={5}
              max={95}
              value={sliderPos}
              onChange={(e) => setSliderPos(Number(e.target.value))}
              className="absolute inset-0 w-full h-full opacity-0 cursor-col-resize"
              data-testid="slider-compare"
            />
          </div>

          <div className="flex justify-between mt-2">
            <span className="text-[11px] text-[var(--volt)]">{selectedPhoto.weekLabel || "Current"} - {selectedPhoto.poseType}</span>
            <span className="text-[11px] text-[var(--t3)]">{comparePhoto.weekLabel || "Previous"} - {comparePhoto.poseType}</span>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (selectedPhoto) {
    return (
      <Card className="rounded-[20px] border border-[var(--seam)] bg-[var(--ink-2)]" data-testid="card-photo-detail">
        <CardContent className="p-4">
          <div className="flex items-center justify-between mb-3">
            <Button variant="ghost" size="sm" className="text-xs text-[var(--t3)]" onClick={() => setSelectedPhoto(null)} data-testid="button-back-gallery">
              ← Gallery
            </Button>
            <div className="flex gap-1">
              {photos.length > 1 && (
                <Button
                  variant="outline"
                  size="sm"
                  className="text-xs"
                  onClick={() => {
                    const others = photos.filter(p => p.id !== selectedPhoto.id && p.poseType === selectedPhoto.poseType);
                    if (others.length > 0) {
                      setComparePhoto(others[0]);
                      setCompareMode(true);
                    }
                  }}
                  data-testid="button-compare"
                >
                  <Eye className="h-3 w-3 mr-1" /> Compare
                </Button>
              )}
              <Button aria-label="Delete photo"
                variant="outline"
                size="sm"
                className="text-xs"
                onClick={() => deleteMutation.mutate(selectedPhoto.id)}
                disabled={deleteMutation.isPending}
                data-testid="button-delete-photo"
              >
                <Trash2 className="h-3 w-3" />
              </Button>
            </div>
          </div>

          <div className="rounded-xl overflow-hidden mb-3">
            <img src={selectedPhoto.photoData} alt={selectedPhoto.poseType} className="w-full h-64 object-cover" data-testid="img-photo-detail" />
          </div>

          <div className="flex items-center justify-between mb-3">
            <div>
              <Badge variant="outline" className="text-[11px] border-[var(--seam)] text-[var(--volt)]">
                {selectedPhoto.poseType}
              </Badge>
              <span className="text-[11px] text-[var(--t4)] ml-2">{selectedPhoto.weekLabel}</span>
            </div>
            <span className="text-[11px] text-[var(--t4)]">
              {new Date(selectedPhoto.recordedAt).toLocaleDateString()}
            </span>
          </div>

          {selectedPhoto.aiAnalysis ? (
            <div className="bg-[var(--ink-2)] border border-[var(--seam)] rounded-xl p-3">
              <div className="flex items-center gap-1.5 mb-2">
                <Brain className="h-3.5 w-3.5 text-[var(--volt)]" />
                <span className="text-xs font-bold text-[var(--volt)]">AI Analysis</span>
              </div>
              <p className="text-xs text-[var(--t2)] leading-relaxed mb-3" data-testid="text-ai-analysis">{selectedPhoto.aiAnalysis}</p>

              {selectedPhoto.aiRegionHighlights && (
                <div className="grid grid-cols-2 gap-1.5">
                  {Object.entries(selectedPhoto.aiRegionHighlights).map(([region, data]) => (
                    <div key={region} className="bg-white/5 rounded-lg p-2">
                      <div className="flex items-center gap-1 mb-0.5">
                        <div className={`w-1.5 h-1.5 rounded-full ${
                          data.change === "improved" ? "bg-green-400" :
                          data.change === "maintained" ? "bg-[var(--volt)]" :
                          data.change === "baseline" ? "bg-blue-400" :
                          "bg-red-400"
                        }`} />
                        <span className="text-[11px] font-medium text-foreground capitalize">{region}</span>
                      </div>
                      <span className="text-[11px] text-[var(--t3)]">{data.detail}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <Button
              className="w-full bg-[var(--ink-2)] text-foreground"
              onClick={() => onAnalyze(selectedPhoto.id)}
              disabled={analyzingId === selectedPhoto.id}
              data-testid="button-analyze-photo"
            >
              {analyzingId === selectedPhoto.id ? (
                <>
                  <div className="h-4 w-4 mr-2 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  Analyzing with AI...
                </>
              ) : (
                <>
                  <Brain className="h-4 w-4 mr-2" />
                  Analyze with AI
                </>
              )}
            </Button>
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="rounded-[20px] border border-[var(--seam)] bg-[var(--ink-2)]" data-testid="card-photo-gallery">
      <CardContent className="p-4">
        <div className="flex items-center gap-2 mb-3">
          <Camera className="h-4 w-4 text-[var(--volt)]" />
          <span className="text-sm font-bold text-foreground">Photo Timeline</span>
          <Badge variant="outline" className="text-[11px] border-[var(--seam)] text-[var(--volt)] ml-auto">
            {photos.length} photos
          </Badge>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {photos.map((photo) => (
            <button
              key={photo.id}
              className="relative rounded-xl overflow-hidden aspect-[3/4] group"
              onClick={() => setSelectedPhoto(photo)}
              data-testid={`button-photo-${photo.id}`}
            >
              <img src={photo.photoData} alt={photo.poseType} className="w-full h-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
              <div className="absolute bottom-1.5 left-1.5 right-1.5">
                <div className="text-[11px] font-bold text-foreground">{photo.weekLabel || "—"}</div>
                <div className="text-[7px] text-[var(--t2)]">{photo.poseType}</div>
              </div>
              {photo.aiAnalysis && (
                <div className="absolute top-1.5 right-1.5">
                  <Brain className="h-3 w-3 text-[var(--volt)]" />
                </div>
              )}
            </button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function StatsCards({ stats }: { stats: RecompStats }) {
  const { weightUnit } = useUnits();
  const wConv = (lb: number) => weightUnit === "kg" ? lbToKg(lb).toFixed(1) : String(lb);
  return (
    <div className="grid grid-cols-2 gap-2" data-testid="section-stats-cards">
      <Card className="rounded-[20px] border border-[var(--seam)] bg-[var(--ink-2)]">
        <CardContent className="p-3">
          <div className="flex items-center gap-1.5 mb-1">
            <Flame className="h-3.5 w-3.5 text-[var(--volt)]" />
            <span className="text-[11px] text-[var(--volt)] font-medium">Workouts</span>
          </div>
          <div className="text-xl font-semibold text-foreground" data-testid="text-workout-count">{stats.workoutCount}</div>
          <div className="text-[11px] text-[var(--t4)]">Total completed</div>
        </CardContent>
      </Card>

      <Card className="rounded-[20px] border border-[var(--seam)] bg-[var(--ink-2)]">
        <CardContent className="p-3">
          <div className="flex items-center gap-1.5 mb-1">
            <TrendingUp className="h-3.5 w-3.5 text-[var(--volt)]" />
            <span className="text-[11px] text-[var(--volt)] font-medium">Streak Bonus</span>
          </div>
          <div className="text-xl font-semibold text-foreground" data-testid="text-streak-multiplier">{stats.streakMultiplier}x</div>
          <div className="text-[11px] text-[var(--t4)]">XP multiplier</div>
        </CardContent>
      </Card>

      {stats.latestSnapshot && (
        <>
          <Card className="rounded-[20px] border border-[var(--seam)] bg-[var(--ink-2)]">
            <CardContent className="p-3">
              <div className="flex items-center gap-1.5 mb-1">
                <Target className="h-3.5 w-3.5 text-blue-400" />
                <span className="text-[11px] text-blue-400 font-medium">Weight</span>
              </div>
              <div className="text-xl font-semibold text-foreground" data-testid="text-weight">{stats.latestSnapshot.weightLb ? wConv(stats.latestSnapshot.weightLb) : "—"}</div>
              <div className="text-[11px] text-[var(--t4)]">{weightUnit}</div>
            </CardContent>
          </Card>

          <Card className="rounded-[20px] border border-[var(--seam)] bg-[var(--ink-2)]">
            <CardContent className="p-3">
              <div className="flex items-center gap-1.5 mb-1">
                <Shield className="h-3.5 w-3.5 text-pink-400" />
                <span className="text-[11px] text-pink-400 font-medium">Lean Mass</span>
              </div>
              <div className="text-xl font-semibold text-foreground" data-testid="text-lean-mass">{stats.latestSnapshot.leanMassLb ? wConv(stats.latestSnapshot.leanMassLb) : "—"}</div>
              <div className="text-[11px] text-[var(--t4)]">{weightUnit}</div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

export default function RecompQuest() {
  const [selectedRegion, setSelectedRegion] = useState<keyof MuscleXP | null>(null);
  const [analyzingId, setAnalyzingId] = useState<number | null>(null);
  const { toast } = useToast();

  const { data: stats, isLoading: statsLoading } = useQuery<RecompStats>({
    queryKey: ["/api/recomp-stats"],
  });

  const { data: photos = [], isLoading: photosLoading } = useQuery<ProgressPhoto[]>({
    queryKey: ["/api/progress-photos"],
  });

  const uploadMutation = useMutation({
    mutationFn: (data: { photoData: string; poseType: string; weekLabel: string }) =>
      apiRequest("POST", "/api/progress-photos", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/progress-photos"] });
      queryClient.invalidateQueries({ queryKey: ["/api/recomp-stats"] });
      toast({ title: "Photo saved!", description: "Your progress photo has been uploaded." });
    },
    onError: () => {
      toast({ title: "Upload failed", description: "Something went wrong. Try again.", variant: "destructive" });
    },
  });

  const analyzeMutation = useMutation({
    mutationFn: (photoId: number) => {
      setAnalyzingId(photoId);
      return apiRequest("POST", `/api/progress-photos/${photoId}/analyze`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/progress-photos"] });
      queryClient.invalidateQueries({ queryKey: ["/api/recomp-stats"] });
      setAnalyzingId(null);
      toast({ title: "Analysis complete!", description: "AI has analyzed your progress photo." });
    },
    onError: () => {
      setAnalyzingId(null);
      toast({ title: "Analysis failed", description: "Could not complete AI analysis.", variant: "destructive" });
    },
  });

  if (statsLoading || photosLoading) {
    return (
      <div className="max-w-lg mx-auto p-4 space-y-4">
        <Skeleton className="h-56 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
        <div className="grid grid-cols-2 gap-2">
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
        </div>
        <Skeleton className="h-48 rounded-2xl" />
      </div>
    );
  }

  const defaultStats: RecompStats = {
    muscleXP: { shoulders: 0, chest: 0, arms: 0, core: 0, back: 0, legs: 0 },
    totalXP: 0,
    recompLevel: 1,
    streakDays: 0,
    streakMultiplier: 1,
    achievements: [],
    photoCount: 0,
    workoutCount: 0,
    latestSnapshot: null,
  };

  const s = stats || defaultStats;

  return (
    <div className="max-w-lg mx-auto p-4 space-y-4" data-testid="page-recomp">
      <HeroSection stats={s} />

      <MuscleXPCard
        muscleXP={s.muscleXP}
        selectedRegion={selectedRegion}
        onSelectRegion={setSelectedRegion}
      />

      <StatsCards stats={s} />

      <AchievementsSection achievements={s.achievements} />

      <PhotoUpload
        onUpload={(data, pose, week) => uploadMutation.mutate({ photoData: data, poseType: pose, weekLabel: week })}
      />

      <PhotoGallery
        photos={photos}
        onAnalyze={(id) => analyzeMutation.mutate(id)}
        analyzingId={analyzingId}
      />
    </div>
  );
}

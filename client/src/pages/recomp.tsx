import { useQuery, useMutation } from "@tanstack/react-query";
import { useState, useRef, useCallback } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  Camera, Sparkles, Trophy, Flame, Zap, Shield, Swords,
  TrendingUp, Star, ChevronDown, ChevronUp, Upload,
  Brain, Target, Award, Crown, Trash2, Eye
} from "lucide-react";
import { UpgradeGate } from "@/components/upgrade-gate";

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
  if (xp >= 5000) return "#22d3ee";
  if (xp >= 2000) return "#a78bfa";
  if (xp >= 1000) return "#f59e0b";
  if (xp >= 500) return "#10b981";
  if (xp >= 100) return "#6366f1";
  return "#475569";
}

function getRegionGlow(xp: number): number {
  if (xp >= 5000) return 0.9;
  if (xp >= 2000) return 0.7;
  if (xp >= 1000) return 0.5;
  if (xp >= 500) return 0.35;
  if (xp >= 100) return 0.2;
  return 0.05;
}

function BodySilhouette({ muscleXP, selectedRegion, onSelectRegion }: {
  muscleXP: MuscleXP;
  selectedRegion: keyof MuscleXP | null;
  onSelectRegion: (region: keyof MuscleXP) => void;
}) {
  const regions: Record<keyof MuscleXP, { path: string; cx: number; cy: number }> = {
    shoulders: {
      path: "M 82 98 Q 78 92 68 90 Q 58 89 52 95 Q 50 99 52 104 L 58 106 Q 62 100 70 97 Q 76 95 82 98 Z M 118 98 Q 122 92 132 90 Q 142 89 148 95 Q 150 99 148 104 L 142 106 Q 138 100 130 97 Q 124 95 118 98 Z",
      cx: 100, cy: 96,
    },
    chest: {
      path: "M 82 102 Q 78 107 77 114 Q 78 120 84 123 Q 90 125 96 122 L 100 120 L 104 122 Q 110 125 116 123 Q 122 120 123 114 Q 122 107 118 102 L 100 100 Z",
      cx: 100, cy: 112,
    },
    arms: {
      path: "M 52 104 Q 46 112 42 124 Q 38 136 36 148 Q 35 155 37 160 L 44 162 Q 44 156 45 148 Q 47 136 50 124 Q 53 114 58 106 Z M 148 104 Q 154 112 158 124 Q 162 136 164 148 Q 165 155 163 160 L 156 162 Q 156 156 155 148 Q 153 136 150 124 Q 147 114 142 106 Z",
      cx: 100, cy: 133,
    },
    core: {
      path: "M 84 123 Q 82 130 81 140 Q 80 150 81 160 Q 83 166 88 170 Q 94 173 100 173 Q 106 173 112 170 Q 117 166 119 160 Q 120 150 119 140 Q 118 130 116 123 Z",
      cx: 100, cy: 148,
    },
    back: {
      path: "M 82 102 Q 78 107 77 114 L 78 120 L 82 118 Q 83 112 84 107 L 85 102 Z M 118 102 Q 122 107 123 114 L 122 120 L 118 118 Q 117 112 116 107 L 115 102 Z",
      cx: 100, cy: 111,
    },
    legs: {
      path: "M 88 173 Q 85 182 83 195 Q 80 210 78 228 Q 77 240 78 250 Q 80 256 84 258 L 90 258 Q 91 250 92 240 Q 93 225 95 210 Q 96 198 98 188 L 100 180 L 102 188 Q 104 198 105 210 Q 107 225 108 240 Q 109 250 110 258 L 116 258 Q 120 256 122 250 Q 123 240 122 228 Q 120 210 117 195 Q 115 182 112 173 Z",
      cx: 100, cy: 218,
    },
  };

  return (
    <svg viewBox="25 55 150 220" className="w-full h-full max-h-[400px]" data-testid="svg-body-silhouette">
      <defs>
        {Object.entries(muscleXP).map(([region, xp]) => (
          <filter key={`glow-${region}`} id={`glow-${region}`}>
            <feGaussianBlur stdDeviation={3 + getRegionGlow(xp) * 4} result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        ))}
      </defs>

      <ellipse cx="100" cy="72" rx="14" ry="16" fill="#334155" stroke="#475569" strokeWidth="0.5" />
      <line x1="100" y1="88" x2="100" y2="100" stroke="#475569" strokeWidth="3" strokeLinecap="round" />

      {Object.entries(regions).map(([regionId, { path }]) => {
        const xp = muscleXP[regionId as keyof MuscleXP] || 0;
        const color = getRegionColor(xp);
        const isSelected = selectedRegion === regionId;
        const glow = getRegionGlow(xp);

        return (
          <g key={regionId}>
            <path
              d={path}
              fill={color}
              fillOpacity={0.15 + glow * 0.4}
              stroke={color}
              strokeWidth={isSelected ? 2 : 1}
              strokeOpacity={0.6 + glow * 0.4}
              filter={xp > 100 ? `url(#glow-${regionId})` : undefined}
              className="cursor-pointer transition-all duration-300"
              onClick={() => onSelectRegion(regionId as keyof MuscleXP)}
              data-testid={`region-${regionId}`}
            />
            {isSelected && (
              <path
                d={path}
                fill="none"
                stroke="white"
                strokeWidth="1.5"
                strokeOpacity="0.8"
                strokeDasharray="4 2"
                className="animate-pulse"
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}

function HeroSection({ stats }: { stats: RecompStats }) {
  const levelProgress = stats.recompLevel > 0
    ? ((stats.totalXP - ((stats.recompLevel - 1) ** 2 * 100)) / (stats.recompLevel ** 2 * 100 - (stats.recompLevel - 1) ** 2 * 100)) * 100
    : 0;

  return (
    <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-950 via-purple-950 to-slate-950 p-6" data-testid="hero-recomp">
      <div className="absolute inset-0 opacity-20">
        <div className="absolute top-4 right-4 w-32 h-32 rounded-full bg-purple-500/30 blur-3xl" />
        <div className="absolute bottom-4 left-4 w-24 h-24 rounded-full bg-cyan-500/20 blur-2xl" />
      </div>

      <div className="relative z-10">
        <div className="flex items-center gap-2 mb-1">
          <Sparkles className="h-5 w-5 text-amber-400" />
          <span className="text-xs font-bold uppercase tracking-widest text-amber-400">Body Recomp Quest</span>
        </div>
        <h2 className="text-2xl font-black text-white mb-4">Your Transformation Journey</h2>

        <div className="grid grid-cols-3 gap-3 mb-4">
          <div className="bg-white/5 backdrop-blur rounded-xl p-3 text-center border border-white/10">
            <div className="flex items-center justify-center gap-1 mb-1">
              <Crown className="h-4 w-4 text-amber-400" />
            </div>
            <div className="text-2xl font-black text-white" data-testid="text-recomp-level">{stats.recompLevel}</div>
            <div className="text-[10px] text-slate-400 uppercase tracking-wider">Level</div>
          </div>
          <div className="bg-white/5 backdrop-blur rounded-xl p-3 text-center border border-white/10">
            <div className="flex items-center justify-center gap-1 mb-1">
              <Zap className="h-4 w-4 text-cyan-400" />
            </div>
            <div className="text-2xl font-black text-white" data-testid="text-total-xp">{stats.totalXP.toLocaleString()}</div>
            <div className="text-[10px] text-slate-400 uppercase tracking-wider">Total XP</div>
          </div>
          <div className="bg-white/5 backdrop-blur rounded-xl p-3 text-center border border-white/10">
            <div className="flex items-center justify-center gap-1 mb-1">
              <Flame className="h-4 w-4 text-orange-400" />
            </div>
            <div className="text-2xl font-black text-white" data-testid="text-streak">{stats.streakDays}d</div>
            <div className="text-[10px] text-slate-400 uppercase tracking-wider">Streak</div>
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">Level {stats.recompLevel} → {stats.recompLevel + 1}</span>
            <span className="text-purple-300 font-medium">{stats.streakMultiplier}x Multiplier</span>
          </div>
          <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-purple-500 to-cyan-400 rounded-full transition-all duration-700"
              style={{ width: `${Math.min(100, Math.max(0, levelProgress))}%` }}
              data-testid="progress-level"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function MuscleXPCard({ muscleXP, selectedRegion, onSelectRegion }: {
  muscleXP: MuscleXP;
  selectedRegion: keyof MuscleXP | null;
  onSelectRegion: (region: keyof MuscleXP) => void;
}) {
  return (
    <Card className="border-0 bg-gradient-to-br from-slate-900 to-slate-950 overflow-hidden" data-testid="card-muscle-xp">
      <CardContent className="p-0">
        <div className="p-4 pb-2">
          <div className="flex items-center gap-2 mb-3">
            <Swords className="h-4 w-4 text-purple-400" />
            <span className="text-sm font-bold text-white">Muscle Power Map</span>
          </div>
        </div>

        <div className="flex">
          <div className="w-2/5 flex items-center justify-center p-2">
            <BodySilhouette
              muscleXP={muscleXP}
              selectedRegion={selectedRegion}
              onSelectRegion={onSelectRegion}
            />
          </div>

          <div className="w-3/5 p-4 space-y-2">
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
                      <span className="text-xs font-medium text-slate-300">{label}</span>
                    </div>
                    <Badge variant="outline" className="text-[9px] px-1.5 py-0 h-4 border-0" style={{ backgroundColor: color + "20", color }}>
                      Lv.{level}
                    </Badge>
                  </div>
                  <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${progress}%`, backgroundColor: color }}
                    />
                  </div>
                  <div className="text-[9px] text-slate-500 mt-0.5">{xp.toLocaleString()} XP</div>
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
    <Card className="border-0 bg-gradient-to-br from-slate-900 to-slate-950" data-testid="card-achievements">
      <CardContent className="p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-400" />
            <span className="text-sm font-bold text-white">Achievements</span>
          </div>
          <Badge variant="outline" className="text-[10px] border-amber-500/30 text-amber-400">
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
                    ? "bg-gradient-to-b from-amber-500/20 to-amber-600/5 border border-amber-500/20"
                    : "bg-white/3 border border-white/5 opacity-40"
                }`}
                data-testid={`achievement-${ach.id}`}
              >
                <Icon className={`h-5 w-5 mx-auto mb-1 ${ach.unlocked ? "text-amber-400" : "text-slate-600"}`} />
                <div className={`text-[9px] font-bold leading-tight ${ach.unlocked ? "text-white" : "text-slate-500"}`}>
                  {ach.name}
                </div>
                <div className="text-[8px] text-slate-500 mt-0.5 leading-tight">{ach.description}</div>
              </div>
            );
          })}
        </div>

        {achievements.length > 6 && (
          <Button
            variant="ghost"
            size="sm"
            className="w-full mt-2 text-xs text-slate-400"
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
    <Card className="border-0 bg-gradient-to-br from-slate-900 to-slate-950" data-testid="card-photo-upload">
      <CardContent className="p-4">
        <div className="flex items-center gap-2 mb-3">
          <Camera className="h-4 w-4 text-cyan-400" />
          <span className="text-sm font-bold text-white">Progress Photo</span>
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
            className="w-full h-40 border-2 border-dashed border-slate-700 rounded-xl flex flex-col items-center justify-center gap-2 hover:border-cyan-500/50 hover:bg-cyan-500/5 transition-all"
            onClick={() => fileRef.current?.click()}
            data-testid="button-select-photo"
          >
            <Upload className="h-8 w-8 text-slate-500" />
            <span className="text-xs text-slate-400">Tap to capture or upload photo</span>
          </button>
        ) : (
          <div className="space-y-3">
            <div className="relative rounded-xl overflow-hidden">
              <img src={preview} alt="Preview" className="w-full h-48 object-cover" data-testid="img-photo-preview" />
              <button
                className="absolute top-2 right-2 bg-black/60 rounded-full p-1.5"
                onClick={() => { setPreview(null); if (fileRef.current) fileRef.current.value = ""; }}
                data-testid="button-clear-preview"
              >
                <Trash2 className="h-3.5 w-3.5 text-white" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-slate-400 uppercase tracking-wider mb-1 block">Pose</label>
                <select
                  value={selectedPose}
                  onChange={(e) => setSelectedPose(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white"
                  data-testid="select-pose-type"
                >
                  {POSE_TYPES.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[10px] text-slate-400 uppercase tracking-wider mb-1 block">Week</label>
                <input
                  value={weekLabel}
                  onChange={(e) => setWeekLabel(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white"
                  data-testid="input-week-label"
                />
              </div>
            </div>

            <Button
              className="w-full bg-gradient-to-r from-cyan-500 to-purple-500 text-white font-bold"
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
      <Card className="border-0 bg-gradient-to-br from-slate-900 to-slate-950" data-testid="card-photo-gallery-empty">
        <CardContent className="p-6 text-center">
          <Camera className="h-10 w-10 text-slate-600 mx-auto mb-2" />
          <p className="text-sm text-slate-400">No progress photos yet</p>
          <p className="text-xs text-slate-500 mt-1">Upload your first photo to start tracking</p>
        </CardContent>
      </Card>
    );
  }

  if (compareMode && selectedPhoto && comparePhoto) {
    return (
      <Card className="border-0 bg-gradient-to-br from-slate-900 to-slate-950" data-testid="card-photo-compare">
        <CardContent className="p-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-bold text-white">Before / After</span>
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
                <div className="text-[8px] font-bold text-slate-900">↔</div>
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
            <span className="text-[10px] text-cyan-400">{selectedPhoto.weekLabel || "Current"} - {selectedPhoto.poseType}</span>
            <span className="text-[10px] text-slate-400">{comparePhoto.weekLabel || "Previous"} - {comparePhoto.poseType}</span>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (selectedPhoto) {
    return (
      <Card className="border-0 bg-gradient-to-br from-slate-900 to-slate-950" data-testid="card-photo-detail">
        <CardContent className="p-4">
          <div className="flex items-center justify-between mb-3">
            <Button variant="ghost" size="sm" className="text-xs text-slate-400" onClick={() => setSelectedPhoto(null)} data-testid="button-back-gallery">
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
              <Button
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
              <Badge variant="outline" className="text-[10px] border-purple-500/30 text-purple-300">
                {selectedPhoto.poseType}
              </Badge>
              <span className="text-[10px] text-slate-500 ml-2">{selectedPhoto.weekLabel}</span>
            </div>
            <span className="text-[10px] text-slate-500">
              {new Date(selectedPhoto.recordedAt).toLocaleDateString()}
            </span>
          </div>

          {selectedPhoto.aiAnalysis ? (
            <div className="bg-gradient-to-br from-purple-500/10 to-cyan-500/10 border border-purple-500/20 rounded-xl p-3">
              <div className="flex items-center gap-1.5 mb-2">
                <Brain className="h-3.5 w-3.5 text-purple-400" />
                <span className="text-xs font-bold text-purple-300">AI Analysis</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed mb-3" data-testid="text-ai-analysis">{selectedPhoto.aiAnalysis}</p>

              {selectedPhoto.aiRegionHighlights && (
                <div className="grid grid-cols-2 gap-1.5">
                  {Object.entries(selectedPhoto.aiRegionHighlights).map(([region, data]) => (
                    <div key={region} className="bg-white/5 rounded-lg p-2">
                      <div className="flex items-center gap-1 mb-0.5">
                        <div className={`w-1.5 h-1.5 rounded-full ${
                          data.change === "improved" ? "bg-green-400" :
                          data.change === "maintained" ? "bg-yellow-400" :
                          data.change === "baseline" ? "bg-blue-400" :
                          "bg-red-400"
                        }`} />
                        <span className="text-[10px] font-medium text-white capitalize">{region}</span>
                      </div>
                      <span className="text-[9px] text-slate-400">{data.detail}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <Button
              className="w-full bg-gradient-to-r from-purple-600 to-indigo-600 text-white"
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
    <Card className="border-0 bg-gradient-to-br from-slate-900 to-slate-950" data-testid="card-photo-gallery">
      <CardContent className="p-4">
        <div className="flex items-center gap-2 mb-3">
          <Camera className="h-4 w-4 text-cyan-400" />
          <span className="text-sm font-bold text-white">Photo Timeline</span>
          <Badge variant="outline" className="text-[10px] border-cyan-500/30 text-cyan-400 ml-auto">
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
                <div className="text-[8px] font-bold text-white">{photo.weekLabel || "—"}</div>
                <div className="text-[7px] text-slate-300">{photo.poseType}</div>
              </div>
              {photo.aiAnalysis && (
                <div className="absolute top-1.5 right-1.5">
                  <Brain className="h-3 w-3 text-purple-400" />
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
  return (
    <div className="grid grid-cols-2 gap-2" data-testid="section-stats-cards">
      <Card className="border-0 bg-gradient-to-br from-emerald-950 to-slate-950">
        <CardContent className="p-3">
          <div className="flex items-center gap-1.5 mb-1">
            <Flame className="h-3.5 w-3.5 text-emerald-400" />
            <span className="text-[10px] text-emerald-400 font-medium">Workouts</span>
          </div>
          <div className="text-xl font-black text-white" data-testid="text-workout-count">{stats.workoutCount}</div>
          <div className="text-[9px] text-slate-500">Total completed</div>
        </CardContent>
      </Card>

      <Card className="border-0 bg-gradient-to-br from-orange-950 to-slate-950">
        <CardContent className="p-3">
          <div className="flex items-center gap-1.5 mb-1">
            <TrendingUp className="h-3.5 w-3.5 text-orange-400" />
            <span className="text-[10px] text-orange-400 font-medium">Streak Bonus</span>
          </div>
          <div className="text-xl font-black text-white" data-testid="text-streak-multiplier">{stats.streakMultiplier}x</div>
          <div className="text-[9px] text-slate-500">XP multiplier</div>
        </CardContent>
      </Card>

      {stats.latestSnapshot && (
        <>
          <Card className="border-0 bg-gradient-to-br from-blue-950 to-slate-950">
            <CardContent className="p-3">
              <div className="flex items-center gap-1.5 mb-1">
                <Target className="h-3.5 w-3.5 text-blue-400" />
                <span className="text-[10px] text-blue-400 font-medium">Weight</span>
              </div>
              <div className="text-xl font-black text-white" data-testid="text-weight">{stats.latestSnapshot.weightLb || "—"}</div>
              <div className="text-[9px] text-slate-500">lbs</div>
            </CardContent>
          </Card>

          <Card className="border-0 bg-gradient-to-br from-pink-950 to-slate-950">
            <CardContent className="p-3">
              <div className="flex items-center gap-1.5 mb-1">
                <Shield className="h-3.5 w-3.5 text-pink-400" />
                <span className="text-[10px] text-pink-400 font-medium">Lean Mass</span>
              </div>
              <div className="text-xl font-black text-white" data-testid="text-lean-mass">{stats.latestSnapshot.leanMassLb || "—"}</div>
              <div className="text-[9px] text-slate-500">lbs</div>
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
    <UpgradeGate feature="Body Recomp Quest" requiredTier="pro" icon={Sparkles} description="Gamified body recomposition tracking with muscle XP, achievement badges, and AI photo analysis. Available with LiftIQ Pro.">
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
    </UpgradeGate>
  );
}

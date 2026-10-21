/**
 * client/src/pages/share-card.tsx
 *
 * Page: Share Card. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { brandName, poweredByLine } from "@/lib/tenant";
import { useQuery } from "@tanstack/react-query";
import { useRoute } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Download, Share2, Dumbbell, Trophy, Sparkles, Zap } from "lucide-react";
import type { SetLog, Exercise, NonScaleVictory } from "@shared/schema";

function drawNsvCanvas(nsv: NonScaleVictory) {
  const canvas = document.createElement("canvas");
  const dpr = 2;
  const w = 600;
  const h = 800;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(dpr, dpr);
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, "#3a1f00");
  grad.addColorStop(1, "#1a1a2e");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "rgba(251,191,36,0.12)";
  ctx.beginPath(); ctx.arc(w / 2, 320, 220, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 28px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(brandName(), w / 2, 60);
  ctx.fillStyle = "#fbbf24";
  ctx.font = "600 14px system-ui, -apple-system, sans-serif";
  ctx.fillText("NON-SCALE WIN", w / 2, 110);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 36px system-ui, -apple-system, sans-serif";
  wrapText(ctx, nsv.title, w / 2, 320, w - 80, 44);
  if (nsv.description) {
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.font = "400 18px system-ui, -apple-system, sans-serif";
    wrapText(ctx, nsv.description, w / 2, 480, w - 80, 26);
  }
  ctx.fillStyle = "rgba(255,255,255,0.25)";
  ctx.font = "400 12px system-ui, -apple-system, sans-serif";
  ctx.fillText(poweredByLine(), w / 2, h - 30);
  return canvas;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number) {
  const words = text.split(" ");
  let line = "";
  let yy = y;
  for (const word of words) {
    const test = line + word + " ";
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line.trim(), x, yy);
      line = word + " ";
      yy += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line.trim(), x, yy);
}

interface ExerciseVolume {
  name: string;
  volume: number;
  sets: number;
}

function computeStats(sets: SetLog[], exerciseMap: Map<number, Exercise>) {
  const completedSets = sets.filter(s => s.completed);
  const totalVolume = completedSets.reduce((sum, s) => sum + (s.weight || 0) * (s.reps || 0), 0);
  const uniqueExercises = new Set(completedSets.map(s => s.exerciseId));
  const setsCompleted = completedSets.length;

  const volumeByExercise = new Map<number, { volume: number; sets: number }>();
  completedSets.forEach(s => {
    const prev = volumeByExercise.get(s.exerciseId) || { volume: 0, sets: 0 };
    volumeByExercise.set(s.exerciseId, {
      volume: prev.volume + (s.weight || 0) * (s.reps || 0),
      sets: prev.sets + 1,
    });
  });

  const topExercises: ExerciseVolume[] = Array.from(volumeByExercise.entries())
    .map(([exId, data]) => ({
      name: exerciseMap.get(exId)?.name || `Exercise #${exId}`,
      volume: data.volume,
      sets: data.sets,
    }))
    .sort((a, b) => b.volume - a.volume)
    .slice(0, 3);

  return {
    totalVolume,
    exerciseCount: uniqueExercises.size,
    setsCompleted,
    topExercises,
  };
}

function drawCardToCanvas(
  stats: ReturnType<typeof computeStats>,
  dateStr: string,
) {
  const canvas = document.createElement("canvas");
  const dpr = 2;
  const w = 600;
  const h = 800;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(dpr, dpr);

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, "#1a1a2e");
  grad.addColorStop(1, "#16213e");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = "rgba(255,255,255,0.04)";
  ctx.beginPath();
  ctx.arc(450, 150, 200, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(100, 650, 150, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 28px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(brandName(), w / 2, 60);

  ctx.strokeStyle = "rgba(255,255,255,0.15)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(60, 80);
  ctx.lineTo(w - 60, 80);
  ctx.stroke();

  ctx.fillStyle = "#a78bfa";
  ctx.font = "600 14px system-ui, -apple-system, sans-serif";
  ctx.letterSpacing = "2px";
  ctx.fillText("WORKOUT COMPLETE", w / 2, 120);

  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.font = "400 14px system-ui, -apple-system, sans-serif";
  ctx.fillText(dateStr, w / 2, 145);

  const statsData = [
    { label: "TOTAL VOLUME", value: `${stats.totalVolume.toLocaleString()} lb` },
    { label: "EXERCISES", value: `${stats.exerciseCount}` },
    { label: "SETS", value: `${stats.setsCompleted}` },
    { label: "TOP LIFT VOL", value: stats.topExercises[0] ? `${stats.topExercises[0].volume.toLocaleString()} lb` : "---" },
  ];

  const gridY = 180;
  const cellW = (w - 120) / 2;
  const cellH = 80;
  statsData.forEach((stat, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const cx = 60 + col * cellW + cellW / 2;
    const cy = gridY + row * cellH;

    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.beginPath();
    const rx = 60 + col * cellW + 4;
    const ry = cy - 8;
    const rw = cellW - 8;
    const rh = cellH - 8;
    const r = 10;
    ctx.moveTo(rx + r, ry);
    ctx.lineTo(rx + rw - r, ry);
    ctx.quadraticCurveTo(rx + rw, ry, rx + rw, ry + r);
    ctx.lineTo(rx + rw, ry + rh - r);
    ctx.quadraticCurveTo(rx + rw, ry + rh, rx + rw - r, ry + rh);
    ctx.lineTo(rx + r, ry + rh);
    ctx.quadraticCurveTo(rx, ry + rh, rx, ry + rh - r);
    ctx.lineTo(rx, ry + r);
    ctx.quadraticCurveTo(rx, ry, rx + r, ry);
    ctx.fill();

    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.font = "600 10px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(stat.label, cx, cy + 18);

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 22px system-ui, -apple-system, sans-serif";
    ctx.fillText(stat.value, cx, cy + 48);
  });

  const listY = gridY + 2 * cellH + 30;
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.font = "600 12px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("TOP EXERCISES", 60, listY);

  ctx.strokeStyle = "rgba(255,255,255,0.1)";
  ctx.beginPath();
  ctx.moveTo(60, listY + 10);
  ctx.lineTo(w - 60, listY + 10);
  ctx.stroke();

  stats.topExercises.forEach((ex, i) => {
    const y = listY + 40 + i * 60;

    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.beginPath();
    const rx = 60;
    const ry = y - 18;
    const rw = w - 120;
    const rh = 48;
    const r = 8;
    ctx.moveTo(rx + r, ry);
    ctx.lineTo(rx + rw - r, ry);
    ctx.quadraticCurveTo(rx + rw, ry, rx + rw, ry + r);
    ctx.lineTo(rx + rw, ry + rh - r);
    ctx.quadraticCurveTo(rx + rw, ry + rh, rx + rw - r, ry + rh);
    ctx.lineTo(rx + r, ry + rh);
    ctx.quadraticCurveTo(rx, ry + rh, rx, ry + rh - r);
    ctx.lineTo(rx, ry + r);
    ctx.quadraticCurveTo(rx, ry, rx + r, ry);
    ctx.fill();

    ctx.fillStyle = "#a78bfa";
    ctx.font = "bold 16px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`${i + 1}.`, 76, y + 6);

    ctx.fillStyle = "#ffffff";
    ctx.font = "600 15px system-ui, -apple-system, sans-serif";
    ctx.fillText(ex.name, 100, y + 6);

    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.font = "400 12px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(`${ex.volume.toLocaleString()} lb | ${ex.sets} sets`, w - 76, y + 6);
  });

  ctx.fillStyle = "rgba(255,255,255,0.25)";
  ctx.font = "400 12px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(poweredByLine(), w / 2, h - 30);

  return canvas;
}

function NsvShare({ id }: { id: number }) {
  const { data: nsvs, isLoading } = useQuery<NonScaleVictory[]>({ queryKey: ["/api/me/nsvs"] });
  const nsv = nsvs?.find(n => n.id === id);

  const handleDownload = () => {
    if (!nsv) return;
    const canvas = drawNsvCanvas(nsv);
    const link = document.createElement("a");
    link.download = "aithos-win.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
  };

  const handleShare = async () => {
    if (!nsv) return;
    const canvas = drawNsvCanvas(nsv);
    try {
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
      if (blob && navigator.share) {
        const file = new File([blob], "aithos-win.png", { type: "image/png" });
        await navigator.share({ files: [file], title: `${brandName()} Win` });
      } else { handleDownload(); }
    } catch { handleDownload(); }
  };

  if (isLoading) {
    return <div className="p-4 max-w-md mx-auto"><Skeleton className="h-[500px] w-full" /></div>;
  }
  if (!nsv) {
    return (
      <div className="p-4 text-center space-y-3 max-w-md mx-auto" data-testid="share-nsv-empty">
        <Sparkles className="h-12 w-12 mx-auto text-muted-foreground" />
        <p className="font-semibold">Win not found</p>
        <p className="text-sm text-muted-foreground">This celebration is no longer available.</p>
      </div>
    );
  }

  return (
    <div className="p-4 max-w-md mx-auto space-y-4" data-testid="share-nsv-page">
      <Card className="overflow-visible">
        <CardContent className="p-0">
          <div
            className="rounded-md p-6 text-white"
            style={{ background: "linear-gradient(180deg, #3a1f00 0%, #1a1a2e 100%)" }}
            data-testid="share-nsv-visual"
          >
            <div className="text-center mb-4">
              <div className="flex items-center justify-center gap-2 mb-2">
                <Zap className="h-5 w-5" fill="currentColor" />
                <span className="font-display text-xl tracking-wider">{brandName()}</span>
              </div>
              <div className="h-px bg-white/15 mx-4 mb-3" />
              <div className="flex items-center justify-center gap-2">
                <Sparkles className="h-4 w-4 text-amber-400" />
                <span className="text-sm font-semibold tracking-widest uppercase text-amber-400">Non-Scale Win</span>
              </div>
            </div>
            <div className="py-12 text-center">
              <p className="text-3xl font-black leading-tight" data-testid="text-nsv-share-title">{nsv.title}</p>
              {nsv.description && (
                <p className="text-sm text-white/70 mt-4 leading-relaxed px-2" data-testid="text-nsv-share-desc">
                  {nsv.description}
                </p>
              )}
            </div>
            <p className="text-center text-xs text-white/25">{poweredByLine()}</p>
          </div>
        </CardContent>
      </Card>
      <div className="flex gap-2">
        <Button className="flex-1" onClick={handleDownload} data-testid="button-download-nsv">
          <Download className="mr-2 h-4 w-4" /> Download
        </Button>
        <Button variant="outline" className="flex-1" onClick={handleShare} data-testid="button-share-nsv">
          <Share2 className="mr-2 h-4 w-4" /> Share
        </Button>
      </div>
    </div>
  );
}

export default function ShareCard() {
  const [, nsvParams] = useRoute("/share/nsv/:id");
  const [, params] = useRoute("/share/:id");
  if (nsvParams?.id) {
    const id = parseInt(nsvParams.id, 10);
    if (Number.isFinite(id)) return <NsvShare id={id} />;
  }
  const workoutLogId = params?.id;

  const { data: sets, isLoading: loadingSets } = useQuery<SetLog[]>({
    queryKey: ["/api/workout-logs", workoutLogId, "sets"],
    enabled: !!workoutLogId,
  });

  const { data: exercises, isLoading: loadingExercises } = useQuery<Exercise[]>({
    queryKey: ["/api/exercises"],
  });

  const exerciseMap = new Map<number, Exercise>();
  exercises?.forEach(e => exerciseMap.set(e.id, e));

  const isLoading = loadingSets || loadingExercises;
  const hasSets = sets && sets.length > 0;
  const stats = hasSets ? computeStats(sets, exerciseMap) : null;
  const dateStr = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const handleDownload = () => {
    if (!stats) return;
    const canvas = drawCardToCanvas(stats, dateStr);
    const link = document.createElement("a");
    link.download = "aithos-workout.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
  };

  const handleShare = async () => {
    if (!stats) return;
    const canvas = drawCardToCanvas(stats, dateStr);
    try {
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
      // Append the user's affiliate referral link so every shared workout
      // doubles as a referral. Best-effort — failures fall through to the
      // image-only share.
      let refUrl = "";
      try {
        const r = await fetch("/api/affiliate/me", { credentials: "include" });
        if (r.ok) {
          const j = await r.json();
          if (j?.shareUrl) refUrl = j.shareUrl.startsWith("http") ? j.shareUrl : `${window.location.origin}${j.shareUrl}`;
        }
      } catch {}
      const text = refUrl ? `Tracked on ${brandName()} — try it: ${refUrl}` : undefined;
      if (blob && navigator.share) {
        const file = new File([blob], "aithos-workout.png", { type: "image/png" });
        await navigator.share({ files: [file], title: `${brandName()} Workout`, text });
      } else {
        handleDownload();
      }
    } catch {
      handleDownload();
    }
  };

  if (isLoading) {
    return (
      <div className="p-4 space-y-4 max-w-md mx-auto" data-testid="share-card-loading">
        <Skeleton className="h-8 w-48 mx-auto" />
        <Skeleton className="h-[500px] w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  if (!hasSets || !stats) {
    return (
      <div className="p-4 text-center space-y-4 max-w-md mx-auto" data-testid="share-card-empty">
        <Dumbbell className="h-12 w-12 mx-auto text-muted-foreground" />
        <p className="font-semibold">No Workout Data</p>
        <p className="text-sm text-muted-foreground">
          This workout has no logged sets to display.
        </p>
      </div>
    );
  }

  return (
    <div className="p-4 max-w-md mx-auto space-y-4" data-testid="share-card-page">
      <Card className="overflow-visible">
        <CardContent className="p-0">
          <div
            className="rounded-md p-6"
            style={{
              background: "linear-gradient(180deg, #1a1a2e 0%, #16213e 100%)",
              color: "#ffffff",
            }}
            data-testid="share-card-visual"
          >
            <div className="text-center space-y-1 mb-6">
              <div className="flex items-center justify-center gap-2 mb-2">
                <Zap className="h-5 w-5" fill="currentColor" />
                <span className="font-display text-xl tracking-wider">{brandName()}</span>
              </div>
              <div className="h-px bg-white/15 mx-4" />
              <div className="pt-3">
                <div className="flex items-center justify-center gap-2">
                  <Trophy className="h-4 w-4 text-purple-400" />
                  <span className="text-sm font-semibold tracking-widest uppercase text-purple-400">
                    Workout Complete
                  </span>
                </div>
                <p className="text-xs text-white/50 mt-1" data-testid="text-share-date">{dateStr}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 mb-6">
              {[
                { label: "Total Volume", value: `${stats.totalVolume.toLocaleString()} lb` },
                { label: "Exercises", value: `${stats.exerciseCount}` },
                { label: "Sets", value: `${stats.setsCompleted}` },
                { label: "Top Lift Vol", value: stats.topExercises[0] ? `${stats.topExercises[0].volume.toLocaleString()} lb` : "---" },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-md bg-white/5 p-3 text-center"
                  data-testid={`stat-${stat.label.toLowerCase().replace(/\s+/g, "-")}`}
                >
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-white/45">{stat.label}</p>
                  <p className="text-lg font-bold mt-1">{stat.value}</p>
                </div>
              ))}
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-white/50 mb-2">
                Top Exercises
              </p>
              <div className="h-px bg-white/10 mb-3" />
              <div className="space-y-2">
                {stats.topExercises.map((ex, i) => (
                  <div
                    key={ex.name}
                    className="flex items-center justify-between gap-2 flex-wrap rounded-md bg-white/5 px-3 py-2"
                    data-testid={`top-exercise-${i}`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-purple-400 font-bold text-sm">{i + 1}.</span>
                      <span className="text-sm font-medium truncate">{ex.name}</span>
                    </div>
                    <span className="text-xs text-white/50 shrink-0">
                      {ex.volume.toLocaleString()} lb | {ex.sets} sets
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <p className="text-center text-xs text-white/25 mt-6">{poweredByLine()}</p>
          </div>
        </CardContent>
      </Card>

      <div className="flex gap-2">
        <Button className="flex-1" onClick={handleDownload} data-testid="button-download-card">
          <Download className="mr-2 h-4 w-4" />
          Download Card
        </Button>
        <Button variant="outline" className="flex-1" onClick={handleShare} data-testid="button-share-card">
          <Share2 className="mr-2 h-4 w-4" />
          Share
        </Button>
      </div>
    </div>
  );
}

import { useQuery, useMutation } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { BodyComposition } from "@shared/schema";
import { Scale, Plus, Trash2, Zap, Heart } from "lucide-react";
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer,
  CartesianGrid, Area, AreaChart
} from "recharts";

type TimePeriod = "week" | "month" | "quarter" | "year";
type InputTab = "basic" | "skinfold" | "measurements" | "wellness";

const MOOD_LABELS = ["Very Low", "Low", "Okay", "Good", "Great"];
const ENERGY_LABELS = ["Exhausted", "Tired", "Normal", "Energized", "Peak"];

function filterByPeriod(entries: BodyComposition[], period: TimePeriod): BodyComposition[] {
  const now = new Date();
  let cutoff: Date;
  switch (period) {
    case "week": cutoff = new Date(now.getTime() - 7 * 86400000); break;
    case "month": cutoff = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate()); break;
    case "quarter": cutoff = new Date(now.getFullYear(), now.getMonth() - 3, now.getDate()); break;
    case "year": cutoff = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate()); break;
  }
  return entries.filter(e => e.recordedAt && new Date(e.recordedAt) >= cutoff);
}

function calcDelta(filtered: BodyComposition[], key: keyof BodyComposition): number | null {
  const vals = filtered.filter(e => e[key] != null).map(e => e[key] as number);
  if (vals.length < 2) return null;
  return vals[0] - vals[vals.length - 1];
}

function computeLeanMass(w: number | null, bf: number | null): number | null {
  if (w == null || bf == null) return null;
  return w * (1 - bf / 100);
}

function computeFatMass(w: number | null, bf: number | null): number | null {
  if (w == null || bf == null) return null;
  return w * (bf / 100);
}

function skinfoldSum(e: BodyComposition): number | null {
  const sites = [e.skinfoldChest, e.skinfoldAbdomen, e.skinfoldThigh, e.skinfoldTricep,
    e.skinfoldSubscapular, e.skinfoldSuprailiac, e.skinfoldMidaxillary];
  const valid = sites.filter(s => s != null) as number[];
  return valid.length > 0 ? valid.reduce((a, b) => a + b, 0) : null;
}

function formatShortDate(dateStr: string | Date | null): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function periodLabel(period: TimePeriod): string {
  const now = new Date();
  switch (period) {
    case "week": return "This Week";
    case "month": return now.toLocaleDateString("en-US", { month: "long", year: "numeric" });
    case "quarter": return "Last 3 Months";
    case "year": return String(now.getFullYear());
  }
}

function StatusBadge({ label }: { label: string }) {
  const isPositive = label.includes("Losing fat") || label.includes("Building muscle");
  return (
    <span
      className={`text-xs font-medium px-2 py-0.5 rounded-full ${isPositive ? "bg-chart-2/20 text-chart-2" : "bg-muted text-muted-foreground"}`}
      data-testid="text-body-status"
    >
      {label}
    </span>
  );
}

function getBodyStatus(fatDelta: number | null, muscleDelta: number | null): string {
  if (fatDelta != null && fatDelta < -0.5) return "Losing fat";
  if (muscleDelta != null && muscleDelta > 0.5) return "Building muscle";
  if (fatDelta != null && fatDelta > 0.5) return "Gaining";
  return "Maintaining";
}

function DeltaCard({ title, delta, unit, invertColor }: { title: string; delta: number | null; unit: string; invertColor?: boolean }) {
  const isGood = invertColor ? (delta != null && delta < 0) : (delta != null && delta > 0);
  const colorClass = delta == null ? "text-muted-foreground" : isGood ? "text-chart-2" : "text-destructive";
  return (
    <Card data-testid={`card-delta-${title.toLowerCase().replace(/\s/g, "-")}`}>
      <CardContent className="p-3">
        <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium" data-testid={`text-delta-label-${title.toLowerCase().replace(/\s/g, "-")}`}>{title}</p>
        <p className={`text-lg font-bold tabular-nums ${colorClass}`} data-testid={`text-delta-value-${title.toLowerCase().replace(/\s/g, "-")}`}>
          {delta != null ? `${delta > 0 ? "+" : ""}${delta.toFixed(1)} ${unit}` : "--"}
        </p>
      </CardContent>
    </Card>
  );
}

function MiniChart({ data, dataKey, color, unit }: { data: any[]; dataKey: string; color: string; unit: string }) {
  if (data.length < 2) {
    return <p className="text-xs text-muted-foreground py-4 text-center">Not enough data</p>;
  }
  return (
    <ResponsiveContainer width="100%" height={120}>
      <AreaChart data={data} margin={{ top: 5, right: 5, bottom: 0, left: -20 }}>
        <defs>
          <linearGradient id={`grad-${dataKey}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.3} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
        <XAxis
          dataKey="date"
          tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }}
          axisLine={false}
          tickLine={false}
          domain={["auto", "auto"]}
          unit={unit === "lb" ? "" : ""}
        />
        <Tooltip
          contentStyle={{
            background: "hsl(var(--card))",
            border: "1px solid hsl(var(--border))",
            borderRadius: "6px",
            fontSize: "11px",
          }}
          labelStyle={{ color: "hsl(var(--muted-foreground))", fontSize: "10px" }}
          formatter={(value: number) => [`${value.toFixed(1)} ${unit}`, ""]}
        />
        <Area
          type="monotone"
          dataKey={dataKey}
          stroke={color}
          strokeWidth={2}
          fill={`url(#grad-${dataKey})`}
          dot={{ r: 3, fill: color, strokeWidth: 0 }}
          activeDot={{ r: 5, fill: color }}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

function ScaleSelector({ value, onChange, labels }: {
  value: number | null;
  onChange: (v: number | null) => void;
  labels: string[];
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3 justify-center flex-wrap">
        {[1, 2, 3, 4, 5].map((v) => (
          <Button
            key={v}
            size="icon"
            variant={value === v ? "default" : "secondary"}
            onClick={() => onChange(value === v ? null : v)}
            data-testid={`button-scale-${v}`}
          >
            {v}
          </Button>
        ))}
      </div>
      {value != null && (
        <p className="text-center text-xs text-muted-foreground" data-testid="text-scale-label">
          {labels[value - 1]}
        </p>
      )}
    </div>
  );
}

export default function BodyCompositionPage() {
  const { toast } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [inputTab, setInputTab] = useState<InputTab>("basic");
  const [period, setPeriod] = useState<TimePeriod>("month");

  const [weight, setWeight] = useState("");
  const [bodyFat, setBodyFat] = useState("");
  const [notes, setNotes] = useState("");
  const [sfChest, setSfChest] = useState("");
  const [sfAbdomen, setSfAbdomen] = useState("");
  const [sfThigh, setSfThigh] = useState("");
  const [sfTricep, setSfTricep] = useState("");
  const [sfSubscapular, setSfSubscapular] = useState("");
  const [sfSuprailiac, setSfSuprailiac] = useState("");
  const [sfMidaxillary, setSfMidaxillary] = useState("");
  const [waistIn, setWaistIn] = useState("");
  const [chestIn, setChestIn] = useState("");
  const [hipIn, setHipIn] = useState("");
  const [shirtSize, setShirtSize] = useState("");
  const [pantSize, setPantSize] = useState("");
  const [mood, setMood] = useState<number | null>(null);
  const [energy, setEnergy] = useState<number | null>(null);

  const { data: entries, isLoading } = useQuery<BodyComposition[]>({
    queryKey: ["/api/body-composition"],
  });

  const addMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/body-composition", {
        weight: weight ? parseFloat(weight) : null,
        bodyFatPercent: bodyFat ? parseFloat(bodyFat) : null,
        skinfoldChest: sfChest ? parseFloat(sfChest) : null,
        skinfoldAbdomen: sfAbdomen ? parseFloat(sfAbdomen) : null,
        skinfoldThigh: sfThigh ? parseFloat(sfThigh) : null,
        skinfoldTricep: sfTricep ? parseFloat(sfTricep) : null,
        skinfoldSubscapular: sfSubscapular ? parseFloat(sfSubscapular) : null,
        skinfoldSuprailiac: sfSuprailiac ? parseFloat(sfSuprailiac) : null,
        skinfoldMidaxillary: sfMidaxillary ? parseFloat(sfMidaxillary) : null,
        waistInches: waistIn ? parseFloat(waistIn) : null,
        chestInches: chestIn ? parseFloat(chestIn) : null,
        hipInches: hipIn ? parseFloat(hipIn) : null,
        shirtSize: shirtSize || null,
        pantSize: pantSize || null,
        mood: mood,
        energy: energy,
        notes: notes || null,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/body-composition"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      resetForm();
      setShowForm(false);
      toast({ title: "Entry Added", description: "Body composition logged." });
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/body-composition/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/body-composition"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
    },
  });

  function resetForm() {
    setWeight(""); setBodyFat(""); setNotes("");
    setSfChest(""); setSfAbdomen(""); setSfThigh(""); setSfTricep("");
    setSfSubscapular(""); setSfSuprailiac(""); setSfMidaxillary("");
    setWaistIn(""); setChestIn(""); setHipIn("");
    setShirtSize(""); setPantSize("");
    setMood(null); setEnergy(null);
  }

  const filtered = useMemo(() => {
    if (!entries) return [];
    return filterByPeriod(entries, period);
  }, [entries, period]);

  const chartData = useMemo(() => {
    return [...filtered].reverse().map(e => ({
      date: formatShortDate(e.recordedAt),
      weight: e.weight,
      muscle: computeLeanMass(e.weight, e.bodyFatPercent),
      fat: computeFatMass(e.weight, e.bodyFatPercent),
      bodyFat: e.bodyFatPercent,
      skinfold: skinfoldSum(e),
      mood: e.mood,
      energy: e.energy,
      waist: e.waistInches,
      chest: e.chestInches,
      hip: e.hipInches,
    }));
  }, [filtered]);

  const weightDelta = calcDelta(filtered, "weight");
  const fatPctDelta = calcDelta(filtered, "bodyFatPercent");

  const muscleDelta = useMemo(() => {
    const vals = filtered.filter(e => e.weight != null && e.bodyFatPercent != null);
    if (vals.length < 2) return null;
    const first = computeLeanMass(vals[vals.length - 1].weight, vals[vals.length - 1].bodyFatPercent)!;
    const last = computeLeanMass(vals[0].weight, vals[0].bodyFatPercent)!;
    return last - first;
  }, [filtered]);

  const fatMassDelta = useMemo(() => {
    const vals = filtered.filter(e => e.weight != null && e.bodyFatPercent != null);
    if (vals.length < 2) return null;
    const first = computeFatMass(vals[vals.length - 1].weight, vals[vals.length - 1].bodyFatPercent)!;
    const last = computeFatMass(vals[0].weight, vals[0].bodyFatPercent)!;
    return last - first;
  }, [filtered]);

  const status = getBodyStatus(fatMassDelta, muscleDelta);

  if (isLoading) {
    return (
      <div className="p-4 space-y-4 max-w-lg mx-auto">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-64 w-full rounded-md" />
        <div className="grid grid-cols-2 gap-3">
          <Skeleton className="h-20 rounded-md" />
          <Skeleton className="h-20 rounded-md" />
        </div>
      </div>
    );
  }

  const hasData = (entries?.length || 0) > 0;
  const hasEnoughForCharts = chartData.length >= 2;
  const INPUT_TABS: { key: InputTab; label: string }[] = [
    { key: "basic", label: "Basic" },
    { key: "skinfold", label: "Skinfold" },
    { key: "measurements", label: "Sizes" },
    { key: "wellness", label: "Wellness" },
  ];

  return (
    <div className="pb-24 max-w-lg mx-auto">
      <div className="p-4 flex items-center justify-between gap-2">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Body Composition</p>
          <h1 className="text-2xl font-bold" data-testid="text-body-title">Body Stats</h1>
        </div>
        <div className="flex items-center gap-2">
          {/* Task #344 — quick path to upload a DEXA / RMR / VO₂max / blood
              panel; the lab-uploads flow extracts the values and writes back
              into body-composition / VO₂ / biomarker-panel records. */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => { window.location.href = "/lab-uploads"; }}
            data-testid="link-lab-uploads"
          >
            Upload labs
          </Button>
          <Button onClick={() => setShowForm(!showForm)} data-testid="button-toggle-form">
            <Plus className="h-4 w-4 mr-1" />
            Log
          </Button>
        </div>
      </div>

      {showForm && (
        <div className="px-4 pb-4">
          <Card>
            <CardContent className="pt-4 space-y-4">
              <div className="flex gap-1 bg-muted p-1 rounded-md">
                {INPUT_TABS.map(t => (
                  <Button
                    key={t.key}
                    variant={inputTab === t.key ? "secondary" : "ghost"}
                    size="sm"
                    className={`flex-1 text-xs ${inputTab === t.key ? "shadow-sm" : ""}`}
                    onClick={() => setInputTab(t.key)}
                    data-testid={`button-tab-${t.key}`}
                  >
                    {t.label}
                  </Button>
                ))}
              </div>

              {inputTab === "basic" && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="weight">Weight (lbs)</Label>
                      <Input id="weight" type="number" inputMode="decimal" placeholder="185" value={weight} onChange={e => setWeight(e.target.value)} data-testid="input-weight" />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="bodyfat">Body Fat %</Label>
                      <Input id="bodyfat" type="number" inputMode="decimal" placeholder="15" value={bodyFat} onChange={e => setBodyFat(e.target.value)} data-testid="input-bodyfat" />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="notes">Notes</Label>
                    <Input id="notes" placeholder="Fasted, morning measurement..." value={notes} onChange={e => setNotes(e.target.value)} data-testid="input-body-notes" />
                  </div>
                </div>
              )}

              {inputTab === "skinfold" && (
                <div className="space-y-3">
                  <p className="text-xs text-muted-foreground">Enter skinfold caliper measurements in mm</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>Chest</Label>
                      <Input type="number" inputMode="decimal" placeholder="mm" value={sfChest} onChange={e => setSfChest(e.target.value)} data-testid="input-sf-chest" />
                    </div>
                    <div className="space-y-1">
                      <Label>Abdomen</Label>
                      <Input type="number" inputMode="decimal" placeholder="mm" value={sfAbdomen} onChange={e => setSfAbdomen(e.target.value)} data-testid="input-sf-abdomen" />
                    </div>
                    <div className="space-y-1">
                      <Label>Thigh</Label>
                      <Input type="number" inputMode="decimal" placeholder="mm" value={sfThigh} onChange={e => setSfThigh(e.target.value)} data-testid="input-sf-thigh" />
                    </div>
                    <div className="space-y-1">
                      <Label>Tricep</Label>
                      <Input type="number" inputMode="decimal" placeholder="mm" value={sfTricep} onChange={e => setSfTricep(e.target.value)} data-testid="input-sf-tricep" />
                    </div>
                    <div className="space-y-1">
                      <Label>Subscapular</Label>
                      <Input type="number" inputMode="decimal" placeholder="mm" value={sfSubscapular} onChange={e => setSfSubscapular(e.target.value)} data-testid="input-sf-subscapular" />
                    </div>
                    <div className="space-y-1">
                      <Label>Suprailiac</Label>
                      <Input type="number" inputMode="decimal" placeholder="mm" value={sfSuprailiac} onChange={e => setSfSuprailiac(e.target.value)} data-testid="input-sf-suprailiac" />
                    </div>
                    <div className="space-y-1 col-span-2">
                      <Label>Midaxillary</Label>
                      <Input type="number" inputMode="decimal" placeholder="mm" value={sfMidaxillary} onChange={e => setSfMidaxillary(e.target.value)} data-testid="input-sf-midaxillary" />
                    </div>
                  </div>
                </div>
              )}

              {inputTab === "measurements" && (
                <div className="space-y-3">
                  <p className="text-xs text-muted-foreground">Track how your clothes fit over time</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>Waist (in)</Label>
                      <Input type="number" inputMode="decimal" placeholder="32" value={waistIn} onChange={e => setWaistIn(e.target.value)} data-testid="input-waist" />
                    </div>
                    <div className="space-y-1">
                      <Label>Chest (in)</Label>
                      <Input type="number" inputMode="decimal" placeholder="40" value={chestIn} onChange={e => setChestIn(e.target.value)} data-testid="input-chest" />
                    </div>
                    <div className="space-y-1">
                      <Label>Hips (in)</Label>
                      <Input type="number" inputMode="decimal" placeholder="38" value={hipIn} onChange={e => setHipIn(e.target.value)} data-testid="input-hip" />
                    </div>
                    <div className="space-y-1">
                      <Label>Shirt Size</Label>
                      <Input placeholder="M, L, XL..." value={shirtSize} onChange={e => setShirtSize(e.target.value)} data-testid="input-shirt" />
                    </div>
                    <div className="space-y-1 col-span-2">
                      <Label>Pant Size</Label>
                      <Input placeholder="32, 34..." value={pantSize} onChange={e => setPantSize(e.target.value)} data-testid="input-pant" />
                    </div>
                  </div>
                </div>
              )}

              {inputTab === "wellness" && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label className="flex items-center gap-2">
                      <Heart className="h-3.5 w-3.5" />
                      Mood
                    </Label>
                    <ScaleSelector value={mood} onChange={setMood} labels={MOOD_LABELS} />
                  </div>
                  <div className="space-y-2">
                    <Label className="flex items-center gap-2">
                      <Zap className="h-3.5 w-3.5" />
                      Energy
                    </Label>
                    <ScaleSelector value={energy} onChange={setEnergy} labels={ENERGY_LABELS} />
                  </div>
                </div>
              )}

              <Button
                className="w-full"
                onClick={() => addMutation.mutate()}
                disabled={addMutation.isPending || (!weight && !bodyFat && !sfChest && !sfAbdomen && !sfThigh && !sfTricep && !waistIn && !chestIn && !hipIn && mood == null && energy == null)}
                data-testid="button-save-body"
              >
                {addMutation.isPending ? "Saving..." : "Save Entry"}
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="px-4 pb-3">
        <div className="flex gap-1 bg-muted p-1 rounded-md">
          {(["week", "month", "quarter", "year"] as TimePeriod[]).map(p => (
            <Button
              key={p}
              variant={period === p ? "default" : "ghost"}
              size="sm"
              className="flex-1 text-xs capitalize"
              onClick={() => setPeriod(p)}
              data-testid={`button-period-${p}`}
            >
              {p}
            </Button>
          ))}
        </div>
      </div>

      <div className="px-4 pb-2">
        <p className="text-xs text-muted-foreground" data-testid="text-period-label">{periodLabel(period)}</p>
      </div>

      {hasData && (
        <div className="px-4 pb-4 space-y-1">
          <div className="flex items-center gap-2">
            <StatusBadge label={status} />
          </div>
        </div>
      )}

      {hasEnoughForCharts && chartData.some(d => d.muscle != null || d.fat != null) && (
        <div className="px-4 pb-4">
          <Card>
            <CardContent className="p-3">
              <div className="flex items-center gap-4 mb-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <div className="w-2.5 h-2.5 rounded-full" style={{ background: "hsl(var(--chart-2))" }} />
                  <span className="text-[10px] text-muted-foreground">Muscle</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="w-2.5 h-2.5 rounded-full" style={{ background: "hsl(var(--chart-4))" }} />
                  <span className="text-[10px] text-muted-foreground">Fat</span>
                </div>
              </div>
              <ResponsiveContainer width="100%" height={200}>
                <LineChart data={chartData} margin={{ top: 5, right: 5, bottom: 0, left: -20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }}
                    axisLine={false}
                    tickLine={false}
                    domain={["auto", "auto"]}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "hsl(var(--card))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: "6px",
                      fontSize: "11px",
                    }}
                    labelStyle={{ color: "hsl(var(--muted-foreground))", fontSize: "10px" }}
                    formatter={(value: number, name: string) => [`${value.toFixed(1)} lb`, name === "muscle" ? "Muscle" : "Fat"]}
                  />
                  <Line type="monotone" dataKey="muscle" stroke="hsl(var(--chart-2))" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} connectNulls />
                  <Line type="monotone" dataKey="fat" stroke="hsl(var(--chart-4))" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="px-4 pb-4 grid grid-cols-2 gap-3">
        <DeltaCard title="Muscle Mass" delta={muscleDelta} unit="lb" />
        <DeltaCard title="Fat Mass" delta={fatMassDelta} unit="lb" invertColor />
      </div>

      {hasData && (
        <div className="px-4 pb-4">
          <h2 className="text-base font-bold mb-3" data-testid="text-indepth-label">In-depth Results</h2>

          <div className="space-y-3">
            {chartData.some(d => d.weight != null) && (
              <Card data-testid="card-chart-weight">
                <CardContent className="p-3">
                  <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                    <p className="text-sm font-medium" data-testid="text-chart-label-weight">Weight</p>
                    {weightDelta != null && (
                      <span className="text-xs text-muted-foreground" data-testid="text-chart-trend-weight">
                        Trend: {weightDelta > 0 ? "+" : ""}{weightDelta.toFixed(1)} lb
                      </span>
                    )}
                  </div>
                  <MiniChart data={chartData.filter(d => d.weight != null)} dataKey="weight" color="hsl(var(--chart-1))" unit="lb" />
                </CardContent>
              </Card>
            )}

            {chartData.some(d => d.muscle != null) && (
              <Card data-testid="card-chart-lean">
                <CardContent className="p-3">
                  <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                    <p className="text-sm font-medium" data-testid="text-chart-label-lean">Lean Mass</p>
                    {muscleDelta != null && (
                      <span className="text-xs text-muted-foreground" data-testid="text-chart-trend-lean">
                        Trend: {muscleDelta > 0 ? "+" : ""}{muscleDelta.toFixed(1)} lb
                      </span>
                    )}
                  </div>
                  <MiniChart data={chartData.filter(d => d.muscle != null)} dataKey="muscle" color="hsl(var(--chart-2))" unit="lb" />
                </CardContent>
              </Card>
            )}

            {chartData.some(d => d.fat != null) && (
              <Card data-testid="card-chart-fat">
                <CardContent className="p-3">
                  <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                    <p className="text-sm font-medium" data-testid="text-chart-label-fat">Fat Mass</p>
                    {fatMassDelta != null && (
                      <span className="text-xs text-muted-foreground" data-testid="text-chart-trend-fat">
                        Trend: {fatMassDelta > 0 ? "+" : ""}{fatMassDelta.toFixed(1)} lb
                      </span>
                    )}
                  </div>
                  <MiniChart data={chartData.filter(d => d.fat != null)} dataKey="fat" color="hsl(var(--chart-4))" unit="lb" />
                </CardContent>
              </Card>
            )}

            {chartData.some(d => d.bodyFat != null) && (
              <Card data-testid="card-chart-bodyfat">
                <CardContent className="p-3">
                  <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                    <p className="text-sm font-medium" data-testid="text-chart-label-bodyfat">Body Fat %</p>
                    {fatPctDelta != null && (
                      <span className="text-xs text-muted-foreground" data-testid="text-chart-trend-bodyfat">
                        Trend: {fatPctDelta > 0 ? "+" : ""}{fatPctDelta.toFixed(1)}%
                      </span>
                    )}
                  </div>
                  <MiniChart data={chartData.filter(d => d.bodyFat != null)} dataKey="bodyFat" color="hsl(var(--chart-5))" unit="%" />
                </CardContent>
              </Card>
            )}

            {chartData.some(d => d.skinfold != null) && (
              <Card data-testid="card-chart-skinfold">
                <CardContent className="p-3">
                  <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                    <p className="text-sm font-medium" data-testid="text-chart-label-skinfold">Skinfold Total</p>
                  </div>
                  <MiniChart data={chartData.filter(d => d.skinfold != null)} dataKey="skinfold" color="hsl(var(--chart-3))" unit="mm" />
                </CardContent>
              </Card>
            )}

            {chartData.some(d => d.waist != null || d.chest != null || d.hip != null) && (
              <Card data-testid="card-chart-measurements">
                <CardContent className="p-3">
                  <p className="text-sm font-medium mb-1" data-testid="text-chart-label-measurements">Measurements</p>
                  {chartData.length >= 2 ? (
                    <ResponsiveContainer width="100%" height={120}>
                      <LineChart data={chartData} margin={{ top: 5, right: 5, bottom: 0, left: -20 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                        <XAxis dataKey="date" tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} domain={["auto", "auto"]} />
                        <Tooltip
                          contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: "6px", fontSize: "11px" }}
                          formatter={(value: number, name: string) => [`${value.toFixed(1)} in`, name]}
                        />
                        {chartData.some(d => d.waist != null) && <Line type="monotone" dataKey="waist" stroke="hsl(var(--chart-1))" strokeWidth={2} dot={{ r: 3 }} connectNulls />}
                        {chartData.some(d => d.chest != null) && <Line type="monotone" dataKey="chest" stroke="hsl(var(--chart-2))" strokeWidth={2} dot={{ r: 3 }} connectNulls />}
                        {chartData.some(d => d.hip != null) && <Line type="monotone" dataKey="hip" stroke="hsl(var(--chart-3))" strokeWidth={2} dot={{ r: 3 }} connectNulls />}
                      </LineChart>
                    </ResponsiveContainer>
                  ) : (
                    <p className="text-xs text-muted-foreground py-4 text-center">Not enough data</p>
                  )}
                </CardContent>
              </Card>
            )}

            {chartData.some(d => d.mood != null || d.energy != null) && (
              <Card data-testid="card-chart-wellness">
                <CardContent className="p-3">
                  <p className="text-sm font-medium mb-1" data-testid="text-chart-label-wellness">Mood & Energy</p>
                  {chartData.length >= 2 ? (
                    <ResponsiveContainer width="100%" height={120}>
                      <LineChart data={chartData} margin={{ top: 5, right: 5, bottom: 0, left: -20 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                        <XAxis dataKey="date" tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} domain={[0, 5]} />
                        <Tooltip
                          contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: "6px", fontSize: "11px" }}
                          formatter={(value: number, name: string) => [value, name === "mood" ? "Mood" : "Energy"]}
                        />
                        {chartData.some(d => d.mood != null) && <Line type="monotone" dataKey="mood" stroke="hsl(var(--chart-1))" strokeWidth={2} dot={{ r: 3 }} connectNulls />}
                        {chartData.some(d => d.energy != null) && <Line type="monotone" dataKey="energy" stroke="hsl(var(--chart-2))" strokeWidth={2} dot={{ r: 3 }} connectNulls />}
                      </LineChart>
                    </ResponsiveContainer>
                  ) : (
                    <p className="text-xs text-muted-foreground py-4 text-center">Not enough data</p>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}

      <div className="px-4 pb-4">
        <h2 className="text-base font-bold mb-3" data-testid="text-history-label">History</h2>

        {(!entries || entries.length === 0) && (
          <Card>
            <CardContent className="py-8 text-center">
              <Scale className="h-10 w-10 mx-auto text-muted-foreground mb-2" />
              <p className="text-sm text-muted-foreground" data-testid="text-empty-body">No entries yet. Log your first measurement!</p>
            </CardContent>
          </Card>
        )}

        <div className="space-y-2">
          {entries?.map((entry) => {
            const lean = computeLeanMass(entry.weight, entry.bodyFatPercent);
            const fatM = computeFatMass(entry.weight, entry.bodyFatPercent);
            const sfTotal = skinfoldSum(entry);

            return (
              <Card key={entry.id} data-testid={`card-body-entry-${entry.id}`}>
                <CardContent className="py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs text-muted-foreground" data-testid={`text-entry-date-${entry.id}`}>
                        {entry.recordedAt ? new Date(entry.recordedAt).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : "Unknown"}
                      </p>
                      <div className="flex gap-3 flex-wrap">
                        {entry.weight != null && <span className="text-sm font-medium">{entry.weight} lbs</span>}
                        {entry.bodyFatPercent != null && <span className="text-sm font-medium">{entry.bodyFatPercent}% BF</span>}
                        {lean != null && <span className="text-sm text-muted-foreground">{lean.toFixed(1)} lean</span>}
                      </div>
                      <div className="flex gap-3 flex-wrap">
                        {sfTotal != null && <span className="text-xs text-muted-foreground">SF: {sfTotal.toFixed(0)}mm</span>}
                        {entry.waistInches != null && <span className="text-xs text-muted-foreground">W: {entry.waistInches}"</span>}
                        {entry.chestInches != null && <span className="text-xs text-muted-foreground">C: {entry.chestInches}"</span>}
                        {entry.hipInches != null && <span className="text-xs text-muted-foreground">H: {entry.hipInches}"</span>}
                      </div>
                      <div className="flex gap-3 flex-wrap">
                        {entry.mood != null && <span className="text-xs text-muted-foreground">Mood: {entry.mood}/5</span>}
                        {entry.energy != null && <span className="text-xs text-muted-foreground">Energy: {entry.energy}/5</span>}
                        {entry.shirtSize && <span className="text-xs text-muted-foreground">Shirt: {entry.shirtSize}</span>}
                        {entry.pantSize && <span className="text-xs text-muted-foreground">Pants: {entry.pantSize}</span>}
                      </div>
                      {entry.notes && <p className="text-xs text-muted-foreground truncate">{entry.notes}</p>}
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => deleteMutation.mutate(entry.id)}
                      data-testid={`button-delete-body-${entry.id}`}
                    >
                      <Trash2 className="h-4 w-4 text-muted-foreground" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </div>
  );
}

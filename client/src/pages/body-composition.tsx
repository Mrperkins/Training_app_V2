import { useQuery, useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { BodyComposition } from "@shared/schema";
import { Scale, TrendingUp, TrendingDown, Minus, Plus, Trash2 } from "lucide-react";

export default function BodyCompositionPage() {
  const { toast } = useToast();
  const [weight, setWeight] = useState("");
  const [bodyFat, setBodyFat] = useState("");
  const [notes, setNotes] = useState("");
  const [showForm, setShowForm] = useState(false);

  const { data: entries, isLoading } = useQuery<BodyComposition[]>({
    queryKey: ["/api/body-composition"],
  });

  const addMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/body-composition", {
        weight: weight ? parseFloat(weight) : null,
        bodyFatPercent: bodyFat ? parseFloat(bodyFat) : null,
        notes: notes || null,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/body-composition"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      setWeight("");
      setBodyFat("");
      setNotes("");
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

  if (isLoading) {
    return (
      <div className="p-4 space-y-4 max-w-lg mx-auto">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  const latest = entries?.[0];
  const previous = entries?.[1];

  const weightTrend = latest?.weight && previous?.weight
    ? latest.weight - previous.weight
    : null;

  const bfTrend = latest?.bodyFatPercent && previous?.bodyFatPercent
    ? latest.bodyFatPercent - previous.bodyFatPercent
    : null;

  const leanMass = latest?.weight && latest?.bodyFatPercent
    ? latest.weight * (1 - latest.bodyFatPercent / 100)
    : null;

  const bmi = latest?.weight
    ? null
    : null;

  return (
    <div className="p-4 pb-24 space-y-4 max-w-lg mx-auto">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold" data-testid="text-body-title">Body Stats</h1>
          <p className="text-sm text-muted-foreground">Track your body composition</p>
        </div>
        <Button onClick={() => setShowForm(!showForm)} data-testid="button-toggle-form">
          <Plus className="h-4 w-4 mr-1" />
          Log
        </Button>
      </div>

      {showForm && (
        <Card>
          <CardContent className="pt-4 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="weight">Weight (lbs)</Label>
                <Input
                  id="weight"
                  type="number"
                  inputMode="decimal"
                  placeholder="185"
                  value={weight}
                  onChange={e => setWeight(e.target.value)}
                  data-testid="input-weight"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="bodyfat">Body Fat %</Label>
                <Input
                  id="bodyfat"
                  type="number"
                  inputMode="decimal"
                  placeholder="15"
                  value={bodyFat}
                  onChange={e => setBodyFat(e.target.value)}
                  data-testid="input-bodyfat"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="notes">Notes</Label>
              <Input
                id="notes"
                placeholder="Fasted, morning measurement..."
                value={notes}
                onChange={e => setNotes(e.target.value)}
                data-testid="input-body-notes"
              />
            </div>
            <Button
              className="w-full"
              onClick={() => addMutation.mutate()}
              disabled={addMutation.isPending || (!weight && !bodyFat)}
              data-testid="button-save-body"
            >
              Save Entry
            </Button>
          </CardContent>
        </Card>
      )}

      {latest && (
        <div className="grid grid-cols-2 gap-3">
          {latest.weight && (
            <Card>
              <CardContent className="py-3">
                <div className="flex items-center justify-between gap-1">
                  <p className="text-xs text-muted-foreground">Weight</p>
                  {weightTrend !== null && (
                    <TrendIcon value={weightTrend} />
                  )}
                </div>
                <p className="text-xl font-bold" data-testid="text-stat-weight">{latest.weight} lbs</p>
                {weightTrend !== null && (
                  <p className="text-xs text-muted-foreground">
                    {weightTrend > 0 ? "+" : ""}{weightTrend.toFixed(1)} lbs
                  </p>
                )}
              </CardContent>
            </Card>
          )}
          {latest.bodyFatPercent && (
            <Card>
              <CardContent className="py-3">
                <div className="flex items-center justify-between gap-1">
                  <p className="text-xs text-muted-foreground">Body Fat</p>
                  {bfTrend !== null && (
                    <TrendIcon value={bfTrend} invert />
                  )}
                </div>
                <p className="text-xl font-bold" data-testid="text-stat-bodyfat">{latest.bodyFatPercent}%</p>
                {bfTrend !== null && (
                  <p className="text-xs text-muted-foreground">
                    {bfTrend > 0 ? "+" : ""}{bfTrend.toFixed(1)}%
                  </p>
                )}
              </CardContent>
            </Card>
          )}
          {leanMass && (
            <Card>
              <CardContent className="py-3">
                <p className="text-xs text-muted-foreground">Lean Mass</p>
                <p className="text-xl font-bold" data-testid="text-stat-leanmass">{leanMass.toFixed(1)} lbs</p>
              </CardContent>
            </Card>
          )}
          {latest.weight && latest.bodyFatPercent && (
            <Card>
              <CardContent className="py-3">
                <p className="text-xs text-muted-foreground">Fat Mass</p>
                <p className="text-xl font-bold" data-testid="text-stat-fatmass">
                  {(latest.weight * latest.bodyFatPercent / 100).toFixed(1)} lbs
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      <h2 className="text-lg font-semibold pt-2">History</h2>

      {(!entries || entries.length === 0) && (
        <Card>
          <CardContent className="py-8 text-center">
            <Scale className="h-10 w-10 mx-auto text-muted-foreground mb-2" />
            <p className="text-sm text-muted-foreground">No entries yet. Log your first measurement!</p>
          </CardContent>
        </Card>
      )}

      {entries?.map((entry) => (
        <Card key={entry.id} data-testid={`card-body-entry-${entry.id}`}>
          <CardContent className="py-3 flex items-center justify-between gap-2">
            <div className="flex gap-4 flex-wrap min-w-0">
              <div>
                <p className="text-xs text-muted-foreground">
                  {entry.recordedAt ? new Date(entry.recordedAt).toLocaleDateString() : "Unknown date"}
                </p>
                <div className="flex gap-3">
                  {entry.weight && <span className="text-sm font-medium">{entry.weight} lbs</span>}
                  {entry.bodyFatPercent && <span className="text-sm font-medium">{entry.bodyFatPercent}% BF</span>}
                </div>
                {entry.notes && <p className="text-xs text-muted-foreground truncate">{entry.notes}</p>}
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => deleteMutation.mutate(entry.id)}
              data-testid={`button-delete-body-${entry.id}`}
            >
              <Trash2 className="h-4 w-4 text-muted-foreground" />
            </Button>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function TrendIcon({ value, invert }: { value: number; invert?: boolean }) {
  const isGood = invert ? value < 0 : value > 0;
  const isBad = invert ? value > 0 : value < 0;

  if (Math.abs(value) < 0.1) return <Minus className="h-3 w-3 text-muted-foreground" />;
  if (isGood) return <TrendingUp className="h-3 w-3 text-chart-2" />;
  if (isBad) return <TrendingDown className="h-3 w-3 text-destructive" />;
  return null;
}

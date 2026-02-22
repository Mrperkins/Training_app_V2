import { useQuery, useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Apple, Utensils, Plus, Trash2, ChevronLeft, ChevronRight, Flame, UtensilsCrossed } from "lucide-react";
import { UpgradeGate } from "@/components/upgrade-gate";

interface NutritionLog {
  id: number;
  logDate: string;
  foodName: string;
  calories: number;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  mealType: string | null;
  createdAt: string;
}

interface UserProfile {
  recommendedCalories: number | null;
  recommendedProteinG: number | null;
  recommendedCarbsG: number | null;
  recommendedFatG: number | null;
}

const MEAL_ORDER = ["Breakfast", "Lunch", "Dinner", "Snack"];

function formatDate(dateStr: string): string {
  const d = new Date(dateStr + "T00:00:00");
  return d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

function getTodayStr(): string {
  return new Date().toISOString().split("T")[0];
}

function shiftDate(dateStr: string, delta: number): string {
  const d = new Date(dateStr + "T00:00:00");
  d.setDate(d.getDate() + delta);
  return d.toISOString().split("T")[0];
}

function MacroBar({ label, consumed, target, color }: {
  label: string;
  consumed: number;
  target: number;
  color: string;
}) {
  const pct = target > 0 ? Math.min((consumed / target) * 100, 100) : 0;
  return (
    <div className="space-y-1" data-testid={`macro-bar-${label.toLowerCase()}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium">{label}</span>
        <span className="text-xs text-muted-foreground">
          {Math.round(consumed)} / {target}{label === "Calories" ? "" : "g"}
        </span>
      </div>
      <div className="h-2 w-full rounded-full bg-muted/50 overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

export default function NutritionPage() {
  const { toast } = useToast();
  const [selectedDate, setSelectedDate] = useState(getTodayStr());
  const [foodName, setFoodName] = useState("");
  const [calories, setCalories] = useState("");
  const [proteinG, setProteinG] = useState("");
  const [carbsG, setCarbsG] = useState("");
  const [fatG, setFatG] = useState("");
  const [mealType, setMealType] = useState("Breakfast");

  const { data: logs, isLoading: logsLoading } = useQuery<NutritionLog[]>({
    queryKey: ["/api/nutrition-logs", selectedDate],
    queryFn: async () => {
      const res = await fetch(`/api/nutrition-logs?date=${selectedDate}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch logs");
      return res.json();
    },
  });

  const { data: profile, isLoading: profileLoading } = useQuery<UserProfile>({
    queryKey: ["/api/user-profile"],
  });

  const addMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/nutrition-logs", {
        logDate: selectedDate,
        foodName,
        calories: parseInt(calories),
        proteinG: proteinG ? parseFloat(proteinG) : null,
        carbsG: carbsG ? parseFloat(carbsG) : null,
        fatG: fatG ? parseFloat(fatG) : null,
        mealType,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/nutrition-logs", selectedDate] });
      toast({ title: "Food added", description: `${foodName} logged successfully.` });
      setFoodName("");
      setCalories("");
      setProteinG("");
      setCarbsG("");
      setFatG("");
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to add food entry.", variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/nutrition-logs/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/nutrition-logs", selectedDate] });
      toast({ title: "Entry deleted" });
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to delete entry.", variant: "destructive" });
    },
  });

  const totalCalories = logs?.reduce((s, l) => s + l.calories, 0) ?? 0;
  const totalProtein = logs?.reduce((s, l) => s + (l.proteinG ?? 0), 0) ?? 0;
  const totalCarbs = logs?.reduce((s, l) => s + (l.carbsG ?? 0), 0) ?? 0;
  const totalFat = logs?.reduce((s, l) => s + (l.fatG ?? 0), 0) ?? 0;

  const targetCalories = profile?.recommendedCalories ?? 2000;
  const targetProtein = profile?.recommendedProteinG ?? 150;
  const targetCarbs = profile?.recommendedCarbsG ?? 250;
  const targetFat = profile?.recommendedFatG ?? 65;

  const grouped: Record<string, NutritionLog[]> = {};
  for (const meal of MEAL_ORDER) {
    const items = logs?.filter(l => l.mealType === meal) ?? [];
    if (items.length > 0) grouped[meal] = items;
  }
  const uncategorized = logs?.filter(l => !l.mealType || !MEAL_ORDER.includes(l.mealType)) ?? [];
  if (uncategorized.length > 0) grouped["Other"] = uncategorized;

  const handleSubmit = () => {
    if (!foodName.trim()) {
      toast({ title: "Missing info", description: "Please enter a food name.", variant: "destructive" });
      return;
    }
    if (!calories || isNaN(parseInt(calories)) || parseInt(calories) <= 0) {
      toast({ title: "Missing info", description: "Please enter valid calories.", variant: "destructive" });
      return;
    }
    addMutation.mutate();
  };

  const isToday = selectedDate === getTodayStr();

  return (
    <UpgradeGate feature="Nutrition Logging" requiredTier="pro" icon={UtensilsCrossed} description="Track your macros, calories, and meals to fuel your training. Available with LiftIQ Pro.">
    <div className="max-w-lg mx-auto px-4 py-6 space-y-4">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-md bg-primary/10">
          <Apple className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="text-lg font-bold" data-testid="text-nutrition-title">Nutrition Log</h1>
          <p className="text-xs text-muted-foreground">Track your daily food intake</p>
        </div>
      </div>

      <Card>
        <CardContent className="pt-4 pb-4">
          <div className="flex items-center justify-between gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setSelectedDate(shiftDate(selectedDate, -1))}
              data-testid="button-prev-day"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <div className="text-center">
              <p className="text-sm font-semibold" data-testid="text-selected-date">
                {isToday ? "Today" : formatDate(selectedDate)}
              </p>
              {isToday && (
                <p className="text-xs text-muted-foreground">{formatDate(selectedDate)}</p>
              )}
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setSelectedDate(shiftDate(selectedDate, 1))}
              data-testid="button-next-day"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </CardContent>
      </Card>

      {profileLoading || logsLoading ? (
        <Skeleton className="h-32 w-full" />
      ) : (
        <Card>
          <CardContent className="pt-5 pb-4 space-y-3">
            <div className="flex items-center gap-2 mb-1">
              <Flame className="h-4 w-4 text-muted-foreground" />
              <h3 className="text-sm font-semibold" data-testid="text-macros-title">Daily Macros</h3>
            </div>
            <MacroBar label="Calories" consumed={totalCalories} target={targetCalories} color="hsl(25, 95%, 53%)" />
            <MacroBar label="Protein" consumed={totalProtein} target={targetProtein} color="hsl(142, 71%, 45%)" />
            <MacroBar label="Carbs" consumed={totalCarbs} target={targetCarbs} color="hsl(217, 91%, 60%)" />
            <MacroBar label="Fat" consumed={totalFat} target={targetFat} color="hsl(48, 96%, 53%)" />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="pt-5 pb-4">
          <div className="flex items-center gap-2 mb-3">
            <Plus className="h-4 w-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold" data-testid="text-add-food-title">Add Food</h3>
          </div>
          <div className="space-y-3">
            <Input
              placeholder="Food name"
              value={foodName}
              onChange={(e) => setFoodName(e.target.value)}
              data-testid="input-food-name"
            />
            <div className="grid grid-cols-2 gap-2">
              <Input
                type="number"
                placeholder="Calories"
                value={calories}
                onChange={(e) => setCalories(e.target.value)}
                data-testid="input-calories"
              />
              <Input
                type="number"
                placeholder="Protein (g)"
                value={proteinG}
                onChange={(e) => setProteinG(e.target.value)}
                data-testid="input-protein"
              />
              <Input
                type="number"
                placeholder="Carbs (g)"
                value={carbsG}
                onChange={(e) => setCarbsG(e.target.value)}
                data-testid="input-carbs"
              />
              <Input
                type="number"
                placeholder="Fat (g)"
                value={fatG}
                onChange={(e) => setFatG(e.target.value)}
                data-testid="input-fat"
              />
            </div>
            <Select value={mealType} onValueChange={setMealType}>
              <SelectTrigger data-testid="select-meal-type">
                <SelectValue placeholder="Meal type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Breakfast">Breakfast</SelectItem>
                <SelectItem value="Lunch">Lunch</SelectItem>
                <SelectItem value="Dinner">Dinner</SelectItem>
                <SelectItem value="Snack">Snack</SelectItem>
              </SelectContent>
            </Select>
            <Button
              className="w-full"
              onClick={handleSubmit}
              disabled={addMutation.isPending}
              data-testid="button-add-food"
            >
              {addMutation.isPending ? "Adding..." : "Add Entry"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {logsLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : Object.keys(grouped).length > 0 ? (
        Object.entries(grouped).map(([meal, items]) => (
          <Card key={meal}>
            <CardContent className="pt-4 pb-3">
              <div className="flex items-center gap-2 mb-3">
                <Utensils className="h-4 w-4 text-muted-foreground" />
                <h3 className="text-sm font-semibold" data-testid={`text-meal-header-${meal.toLowerCase()}`}>{meal}</h3>
                <span className="text-xs text-muted-foreground">
                  {items.reduce((s, i) => s + i.calories, 0)} cal
                </span>
              </div>
              <div className="space-y-1.5">
                {items.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-2 p-2 rounded-md bg-muted/30"
                    data-testid={`row-food-${entry.id}`}
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium truncate" data-testid={`text-food-name-${entry.id}`}>
                        {entry.foodName}
                      </p>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] text-muted-foreground">{entry.calories} cal</span>
                        {entry.proteinG != null && (
                          <span className="text-[10px] text-muted-foreground">P: {entry.proteinG}g</span>
                        )}
                        {entry.carbsG != null && (
                          <span className="text-[10px] text-muted-foreground">C: {entry.carbsG}g</span>
                        )}
                        {entry.fatG != null && (
                          <span className="text-[10px] text-muted-foreground">F: {entry.fatG}g</span>
                        )}
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => deleteMutation.mutate(entry.id)}
                      disabled={deleteMutation.isPending}
                      data-testid={`button-delete-food-${entry.id}`}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                    </Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        ))
      ) : (
        <Card>
          <CardContent className="pt-5 pb-5">
            <p className="text-xs text-muted-foreground text-center" data-testid="text-no-entries">
              No food entries for this day. Add your first meal above.
            </p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="pt-5 pb-4">
          <div className="flex items-center gap-2 mb-3">
            <Flame className="h-4 w-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold" data-testid="text-summary-title">Daily Summary</h3>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-md bg-muted/30 text-center">
              <p className="text-lg font-bold" style={{ color: "hsl(25, 95%, 53%)" }} data-testid="text-summary-calories">
                {Math.round(totalCalories)}
              </p>
              <p className="text-[10px] text-muted-foreground">Calories</p>
            </div>
            <div className="p-3 rounded-md bg-muted/30 text-center">
              <p className="text-lg font-bold" style={{ color: "hsl(142, 71%, 45%)" }} data-testid="text-summary-protein">
                {Math.round(totalProtein)}g
              </p>
              <p className="text-[10px] text-muted-foreground">Protein</p>
            </div>
            <div className="p-3 rounded-md bg-muted/30 text-center">
              <p className="text-lg font-bold" style={{ color: "hsl(217, 91%, 60%)" }} data-testid="text-summary-carbs">
                {Math.round(totalCarbs)}g
              </p>
              <p className="text-[10px] text-muted-foreground">Carbs</p>
            </div>
            <div className="p-3 rounded-md bg-muted/30 text-center">
              <p className="text-lg font-bold" style={{ color: "hsl(48, 96%, 53%)" }} data-testid="text-summary-fat">
                {Math.round(totalFat)}g
              </p>
              <p className="text-[10px] text-muted-foreground">Fat</p>
            </div>
          </div>
          {logs && logs.length > 0 && (
            <p className="text-[10px] text-muted-foreground text-center mt-3" data-testid="text-entry-count">
              {logs.length} {logs.length === 1 ? "entry" : "entries"} logged
            </p>
          )}
        </CardContent>
      </Card>
    </div>
    </UpgradeGate>
  );
}

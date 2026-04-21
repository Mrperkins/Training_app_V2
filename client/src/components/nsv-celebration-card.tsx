import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Trophy, Share2, Sparkles } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { NonScaleVictory } from "@shared/schema";

const TYPE_LABELS: Record<string, string> = {
  session_milestone: "Streak",
  weight_pr: "Strength",
  sleep_streak: "Recovery",
  weight_milestone: "Body",
};

const TYPE_COLORS: Record<string, string> = {
  session_milestone: "bg-orange-500/10 text-orange-400",
  weight_pr: "bg-amber-500/10 text-amber-400",
  sleep_streak: "bg-blue-500/10 text-blue-400",
  weight_milestone: "bg-emerald-500/10 text-emerald-400",
};

export function NsvCelebrationCard() {
  const [, setLocation] = useLocation();
  const { data: nsvs } = useQuery<NonScaleVictory[]>({
    queryKey: ["/api/me/nsvs"],
  });

  const shareMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/me/nsvs/${id}/share`);
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/me/nsvs"] }),
  });

  const unshared = nsvs?.find(n => !n.shared);
  if (!unshared) return null;

  const colorClass = TYPE_COLORS[unshared.type] || "bg-primary/10 text-primary";
  const label = TYPE_LABELS[unshared.type] || "Win";

  return (
    <div className="px-4 pt-3 animate-fade-in-up" data-testid="section-nsv-celebration">
      <Card className="border-amber-500/30 bg-gradient-to-br from-amber-950/40 via-amber-900/10 to-transparent overflow-hidden" data-testid={`card-nsv-${unshared.id}`}>
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${colorClass} shrink-0`}>
              <Trophy className="h-5 w-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <Badge className="text-[9px] bg-amber-500/20 text-amber-300 border-0 font-bold uppercase tracking-wider">
                  <Sparkles className="h-2.5 w-2.5 mr-1" />
                  Non-scale win · {label}
                </Badge>
              </div>
              <p className="text-sm font-bold leading-tight" data-testid={`text-nsv-title-${unshared.id}`}>
                {unshared.title}
              </p>
              {unshared.description && (
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed" data-testid={`text-nsv-desc-${unshared.id}`}>
                  {unshared.description}
                </p>
              )}
              <div className="flex gap-2 mt-3">
                <Button
                  size="sm"
                  className="h-8 text-xs font-bold flex-1"
                  onClick={() => {
                    shareMutation.mutate(unshared.id);
                    setLocation(`/share/nsv-${unshared.id}`);
                  }}
                  data-testid={`button-share-nsv-${unshared.id}`}
                >
                  <Share2 className="h-3 w-3 mr-1.5" />
                  Share win
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 text-xs text-muted-foreground"
                  onClick={() => shareMutation.mutate(unshared.id)}
                  data-testid={`button-dismiss-nsv-${unshared.id}`}
                >
                  Dismiss
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

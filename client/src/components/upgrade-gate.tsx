import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Lock, ChevronRight } from "lucide-react";
import { useSubscription, getTierLabel } from "@/hooks/use-subscription";
import { useLocation } from "wouter";
import type { LucideIcon } from "lucide-react";

interface UpgradeGateProps {
  feature: string;
  requiredTier: "pro" | "elite";
  icon?: LucideIcon;
  description?: string;
  children: React.ReactNode;
}

export function UpgradeGate({ feature, requiredTier, icon: Icon, description, children }: UpgradeGateProps) {
  const { data: subscription, isLoading } = useSubscription();
  const [, navigate] = useLocation();

  if (isLoading) return <>{children}</>;

  const tier = subscription?.tier || "free";
  const tierOrder = { free: 0, pro: 1, lifetime: 1, elite: 2 };
  const userLevel = tierOrder[tier as keyof typeof tierOrder] ?? 0;
  const requiredLevel = tierOrder[requiredTier];

  if (userLevel >= requiredLevel) return <>{children}</>;

  const gradients: Record<string, string> = {
    pro: "from-blue-500/10 to-cyan-500/10",
    elite: "from-purple-500/10 to-pink-500/10",
  };

  const borderColors: Record<string, string> = {
    pro: "border-blue-500/20",
    elite: "border-purple-500/20",
  };

  return (
    <div className="p-4 pb-24 max-w-lg mx-auto">
      <Card className={`bg-gradient-to-br ${gradients[requiredTier]} ${borderColors[requiredTier]} overflow-hidden`} data-testid={`card-upgrade-${feature}`}>
        <CardContent className="p-8 text-center">
          <div className="w-16 h-16 rounded-2xl bg-background/80 flex items-center justify-center mx-auto mb-4">
            {Icon ? <Icon className="h-8 w-8 text-muted-foreground" /> : <Lock className="h-8 w-8 text-muted-foreground" />}
          </div>
          <Badge variant="secondary" className="mb-3 text-xs">{getTierLabel(requiredTier)} Feature</Badge>
          <h2 className="text-xl font-bold mb-2">{feature}</h2>
          <p className="text-sm text-muted-foreground mb-6 max-w-sm mx-auto">
            {description || `Upgrade to ${getTierLabel(requiredTier)} to unlock ${feature.toLowerCase()} and take your training to the next level.`}
          </p>
          <Button className="gradient-primary text-primary-foreground" onClick={() => navigate("/pricing")} data-testid={`button-upgrade-${feature}`}>
            View Plans
            <ChevronRight className="h-4 w-4 ml-1" />
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

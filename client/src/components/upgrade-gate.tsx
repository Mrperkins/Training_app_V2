import type { LucideIcon } from "lucide-react";

interface UpgradeGateProps {
  feature: string;
  requiredTier: "pro" | "elite";
  icon?: LucideIcon;
  description?: string;
  children: React.ReactNode;
}

export function UpgradeGate({ children }: UpgradeGateProps) {
  return <>{children}</>;
}

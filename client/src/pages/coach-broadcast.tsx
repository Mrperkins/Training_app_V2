import { Card } from "@/components/ui/card";
import { Megaphone } from "lucide-react";

export default function CoachBroadcast() {
  return (
    <div className="max-w-lg mx-auto px-4 pt-6 pb-8 space-y-5">
      <header data-testid="header-broadcast">
        <h1 className="text-2xl font-bold tracking-tight">Broadcast Channel</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Send announcements, programs, and motivation to your whole roster.
        </p>
      </header>
      <Card className="p-8 text-center space-y-3" data-testid="card-broadcast-stub">
        <div className="w-14 h-14 rounded-2xl bg-purple-500/10 flex items-center justify-center mx-auto">
          <Megaphone className="w-7 h-7 text-purple-400" />
        </div>
        <h2 className="font-semibold">Broadcast is on the way</h2>
        <p className="text-sm text-muted-foreground">
          Compose one message — VOLT will deliver it to every active client via
          push, in-app, and SMS, then summarize replies for you. Coming with
          the Broadcast feature drop.
        </p>
      </Card>
    </div>
  );
}

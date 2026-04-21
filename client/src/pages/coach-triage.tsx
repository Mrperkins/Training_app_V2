import { Card } from "@/components/ui/card";
import { Inbox } from "lucide-react";

export default function CoachTriage() {
  return (
    <div className="max-w-lg mx-auto px-4 pt-6 pb-8 space-y-5">
      <header data-testid="header-triage">
        <h1 className="text-2xl font-bold tracking-tight">AI Triage Inbox</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Smart-routed client messages, sorted by urgency.
        </p>
      </header>
      <Card className="p-8 text-center space-y-3" data-testid="card-triage-stub">
        <div className="w-14 h-14 rounded-2xl bg-purple-500/10 flex items-center justify-center mx-auto">
          <Inbox className="w-7 h-7 text-purple-400" />
        </div>
        <h2 className="font-semibold">Triage Inbox is on the way</h2>
        <p className="text-sm text-muted-foreground">
          VOLT AI will scan every incoming client message, classify urgency, and
          surface the threads that need your attention first. Coming with the
          Triage feature drop.
        </p>
      </Card>
    </div>
  );
}

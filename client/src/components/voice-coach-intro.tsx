// First-run intro modal for the audio coach. Auto-opens once on the first
// camera session, records `introCompletedAt`, and can be re-opened from
// the settings sheet via the `force` prop.

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Headphones, Smartphone, Volume2, Play } from "lucide-react";
import { useUpdateVoicePrefs, useVoiceCues } from "@/lib/cue-engine";
import type { CueVoicePrefs } from "@shared/schema";

interface VoiceCoachIntroProps {
  // Optional override — surfaces can supply their own cue to play on continue.
  // When omitted, the modal plays its own seeded "intro" line via system:intro.
  onPlayIntro?: () => void | Promise<void>;
  // Force-open even if already completed (used from the settings sheet).
  force?: boolean;
}

export function VoiceCoachIntro({ onPlayIntro, force }: VoiceCoachIntroProps) {
  const prefsQuery = useQuery<CueVoicePrefs>({ queryKey: ["/api/voice-prefs"] });
  const update = useUpdateVoicePrefs();
  const [closedLocally, setClosedLocally] = useState(false);
  // Once the user dismisses the modal we treat any in-flight `force=true`
  // as consumed for the lifetime of this mount, so a parent that passes a
  // constant `true` (intentionally or by accident) can't make the modal
  // sticky/non-dismissible. The settings sheet path that uses `force`
  // re-mounts a fresh component per click, so this safeguard doesn't
  // break the reopen-from-settings UX.
  const [forceConsumed, setForceConsumed] = useState(false);
  const [testing, setTesting] = useState(false);
  // The intro cue lives in its own context so we don't need a screen-specific
  // engine to play it. Spec requires the user can preview the voice here.
  const introCues = useVoiceCues({ contextKeys: ["system:intro"] });

  const completed = !!prefsQuery.data?.introCompletedAt;
  const forceOpen = !!force && !forceConsumed;
  const open = (!prefsQuery.isLoading && !completed && !closedLocally) || forceOpen;

  const playSample = async () => {
    setTesting(true);
    try {
      await introCues.play("intro", { preempt: true });
    } catch { /* best-effort preview */ }
    finally { setTesting(false); }
  };

  const handleContinue = async () => {
    try {
      await update.mutateAsync({ introCompletedAt: new Date() });
    } catch { /* persist best-effort */ }
    setClosedLocally(true);
    setForceConsumed(true);
    // Play the seeded intro line as the modal closes so the user always
    // hears their voice once on first run, even if the host page didn't
    // wire onPlayIntro. Caller can still override.
    if (onPlayIntro) await onPlayIntro();
    else { try { await introCues.play("intro", { preempt: true }); } catch { /* */ } }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) { setClosedLocally(true); setForceConsumed(true); } }}>
      <DialogContent data-testid="dialog-voice-coach-intro" className="max-w-md">
        <DialogHeader>
          <DialogTitle>Meet your audio coach</DialogTitle>
          <DialogDescription>
            From here on I&apos;ll talk you through every camera session — setup, form,
            counts, motivation. So you can move freely:
          </DialogDescription>
        </DialogHeader>
        <ul className="space-y-3 text-sm py-2">
          <li className="flex items-start gap-3">
            <Smartphone className="h-5 w-5 mt-0.5 text-primary" />
            <div>
              <div className="font-medium">Mount your phone</div>
              <div className="text-muted-foreground">
                Use a tripod or stable surface about 6 feet (2 m) away — full body in frame.
              </div>
            </div>
          </li>
          <li className="flex items-start gap-3">
            <Headphones className="h-5 w-5 mt-0.5 text-primary" />
            <div>
              <div className="font-medium">Pop in your headphones</div>
              <div className="text-muted-foreground">
                You&apos;ll hear me clearer and won&apos;t distract anyone around you.
              </div>
            </div>
          </li>
          <li className="flex items-start gap-3">
            <Volume2 className="h-5 w-5 mt-0.5 text-primary" />
            <div>
              <div className="font-medium">Tap the speaker icon any time</div>
              <div className="text-muted-foreground">
                You can mute me, change my voice, or rewrite specific lines whenever you like.
              </div>
            </div>
          </li>
        </ul>
        <DialogFooter className="flex flex-col gap-2 sm:flex-col">
          <Button onClick={playSample} variant="outline" className="w-full" disabled={testing}
                  data-testid="button-voice-intro-test">
            <Play className="h-4 w-4 mr-2" />
            {testing ? "Playing sample…" : "Test my voice"}
          </Button>
          <Button onClick={handleContinue} className="w-full"
                  data-testid="button-voice-intro-continue">
            I&apos;m ready — let&apos;s go
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

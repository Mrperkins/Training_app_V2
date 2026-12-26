import { useState, useEffect } from "react";
import { brandName } from "@/lib/tenant";
import { Button } from "@/components/ui/button";
import { Download, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function PWAInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showBanner, setShowBanner] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const stored = localStorage.getItem("pwa-install-dismissed");
    if (stored) {
      const dismissedAt = parseInt(stored, 10);
      if (Date.now() - dismissedAt < 7 * 24 * 60 * 60 * 1000) {
        setDismissed(true);
        return;
      }
    }

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setShowBanner(true);
    };

    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setShowBanner(false);
    }
    setDeferredPrompt(null);
  };

  const handleDismiss = () => {
    setShowBanner(false);
    setDismissed(true);
    localStorage.setItem("pwa-install-dismissed", Date.now().toString());
  };

  if (!showBanner || dismissed) return null;

  return (
    <div
      className="fixed left-4 right-4 z-50 animate-in slide-in-from-bottom-4 duration-300"
      style={{
        // Float above the iOS home indicator while preserving the 80px (bottom-20)
        // offset that lifts this banner above the bottom nav.
        bottom: "calc(5rem + env(safe-area-inset-bottom, 0px))",
      }}
      data-testid="pwa-install-banner"
    >
      <div className="bg-card border border-border/50 rounded-2xl p-4 shadow-xl flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl gradient-primary flex items-center justify-center shrink-0">
          <Download className="h-5 w-5 text-primary-foreground" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold">Install {brandName()}</p>
          <p className="text-xs text-muted-foreground">Add to your home screen for the best experience</p>
        </div>
        <Button size="sm" className="gradient-primary text-primary-foreground shrink-0" onClick={handleInstall} data-testid="button-pwa-install">
          Install
        </Button>
        <Button aria-label="Dismiss" variant="ghost" size="icon" className="shrink-0 h-8 w-8 rounded-full" onClick={handleDismiss} data-testid="button-pwa-dismiss">
          <X className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

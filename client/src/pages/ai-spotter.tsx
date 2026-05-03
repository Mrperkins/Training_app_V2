/**
 * client/src/pages/ai-spotter.tsx
 *
 * Page: Ai Spotter. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useEffect } from "react";
import { useLocation } from "wouter";

export default function AISpotter() {
  const [, setLocation] = useLocation();

  useEffect(() => {
    if (typeof window === "undefined") {
      setLocation("/video-coach");
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const exercise = params.get("exercise");
    const target = exercise
      ? `/video-coach?exercise=${encodeURIComponent(exercise)}`
      : "/video-coach";
    setLocation(target);
  }, [setLocation]);

  return null;
}

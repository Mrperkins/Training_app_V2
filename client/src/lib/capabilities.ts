// Deployment capabilities (server/routes.ts GET /api/capabilities).
// Defaults to "available" while loading so nothing flickers away on a
// configured deployment.
import { useQuery } from "@tanstack/react-query";

export interface Capabilities { ai: boolean; voice: boolean; billing: boolean }

export function useCapabilities(): Capabilities {
  const { data } = useQuery<Capabilities>({ queryKey: ["/api/capabilities"], staleTime: 10 * 60_000 });
  return data ?? { ai: true, voice: false, billing: true };
}

/** Routes that only work with an AI model configured. */
export const AI_ONLY_PATHS = ["/ai-program", "/aithos-coach"];

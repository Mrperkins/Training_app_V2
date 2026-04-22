import { useQuery } from "@tanstack/react-query";

export interface VideoCoachUsage {
  tier: string;
  limit: number;
  used: number;
  remaining: number;
  resetsAt: string;
  hasHistoricalUsage?: boolean;
}

export function useVideoCoachUsage() {
  return useQuery<VideoCoachUsage>({
    queryKey: ["/api/video-coach/usage"],
  });
}

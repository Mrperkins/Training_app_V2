// Task #397 — `useUnits()` reads the athlete's display preferences once and
// returns memoized formatters callers can use without prop-drilling.
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  DEFAULT_USER_PREFERENCES,
  type UserPreferences,
} from "@shared/schema";
import {
  formatWeight,
  formatDistance,
  formatTime,
  type WeightUnit,
  type DistanceUnit,
  type TimeFormat,
} from "@/lib/units";

export function useUnits() {
  const { data } = useQuery<UserPreferences>({
    queryKey: ["/api/me/preferences"],
    staleTime: 5 * 60 * 1000,
  });
  const prefs = data ?? DEFAULT_USER_PREFERENCES;
  return useMemo(() => {
    const weightUnit = prefs.unitWeight as WeightUnit;
    const distanceUnit = prefs.unitDistance as DistanceUnit;
    const timeFormat = prefs.timeFormat as TimeFormat;
    return {
      preferences: prefs,
      weightUnit,
      distanceUnit,
      timeFormat,
      formatWeight: (lb: number | null | undefined, opts?: { decimals?: number; suffix?: boolean }) =>
        formatWeight(lb, weightUnit, opts),
      formatDistance: (mi: number | null | undefined, opts?: { decimals?: number; suffix?: boolean }) =>
        formatDistance(mi, distanceUnit, opts),
      formatTime: (d: Date | string | number) => formatTime(d, timeFormat),
    };
  }, [prefs]);
}

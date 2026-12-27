/**
 * client/src/pages/coaches.tsx
 *
 * Page: Coaches. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Search, Heart, MapPin, Dumbbell } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { C, Ic, tint } from "@/lib/volt";
import { BookSessionModal } from "@/components/book-session-modal";
import { sessionPriceLabel } from "@shared/coach-session-price";

interface CoachCard {
  coachUserId: string;
  displayName: string;
  slug: string | null;
  logoUrl: string | null;
  tagline: string | null;
  specialties: string[];
  coachingStyle: string | null;
  sessionRateCents: number | null;
  location: string | null;
  pronouns: string | null;
  yearsExperience: number | null;
  isSaved: boolean;
}

const STYLE_OPTIONS = [
  { id: "online", label: "Online" },
  { id: "inperson", label: "In-Person" },
  { id: "hybrid", label: "Hybrid" },
] as const;

const SPECIALTY_OPTIONS = [
  "Strength", "Hypertrophy", "Fat Loss", "Endurance",
  "Mobility", "Nutrition", "Sports Performance", "Powerlifting",
  "Olympic Lifting", "HIIT", "Rehabilitation", "Running",
  "Yoga / Flexibility", "CrossFit",
];

const PRONOUNS_OPTIONS = ["He/Him", "She/Her", "They/Them", "Other"];

function styleLabel(s: string): string {
  if (s === "inperson") return "In-Person";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function SkeletonCard() {
  return (
    <div
      style={{
        background: C.ink2,
        border: `1px solid ${C.seam}`,
        borderRadius: 12,
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
        <Skeleton className="h-12 w-12 rounded-xl flex-shrink-0" />
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-3 w-40" />
        </div>
      </div>
      <div style={{ display: "flex", gap: 4 }}>
        <Skeleton className="h-5 w-16 rounded-full" />
        <Skeleton className="h-5 w-20 rounded-full" />
      </div>
      <Skeleton className="h-8 w-full rounded-lg" />
    </div>
  );
}

function CoachCardComponent({
  coach,
  onToggleSave,
  isSavePending,
  hasActiveSession,
}: {
  coach: CoachCard;
  onToggleSave: (coachUserId: string, isSaved: boolean) => void;
  isSavePending: boolean;
  hasActiveSession?: boolean;
}) {
  const [, setLocation] = useLocation();
  const [showBook, setShowBook] = useState(false);
  const accent = C.volt;

  return (
    <div
      style={{
        background: C.ink2,
        border: `1px solid ${C.seam}`,
        borderRadius: 12,
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 10,
        cursor: "pointer",
        position: "relative",
      }}
      onClick={() => { if (coach.slug) setLocation(`/c/${coach.slug}`); }}
      data-testid={`card-coach-${coach.coachUserId}`}
    >
      {/* Top: logo + name + save button */}
      <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
        {coach.logoUrl ? (
          <img
            src={coach.logoUrl}
            alt={coach.displayName}
            style={{ width: 48, height: 48, borderRadius: 10, objectFit: "cover", border: `1px solid ${C.seam}`, flexShrink: 0 }}
            loading="lazy"
          />
        ) : (
          <div
            style={{
              width: 48, height: 48, borderRadius: 10, background: tint(accent, 10),
              border: `1px solid ${tint(accent, 20)}`, flexShrink: 0,
              display: "flex", alignItems: "center", justifyContent: "center",
            }}
          >
            <Dumbbell style={{ width: 22, height: 22, color: accent, strokeWidth: 1.6 }} />
          </div>
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <p
            style={{
              fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 15,
              color: C.t1, letterSpacing: "-0.2px", textTransform: "uppercase",
              whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
            }}
            data-testid={`text-coach-name-${coach.coachUserId}`}
          >
            {coach.displayName}
          </p>
          {coach.tagline && (
            <p style={{ fontSize: 11, color: C.t4, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {coach.tagline}
            </p>
          )}
          {(coach.location || coach.yearsExperience) && (
            <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 2 }}>
              {coach.location && (
                <>
                  <MapPin style={{ width: 10, height: 10, color: C.t5, flexShrink: 0 }} />
                  <span style={{ fontSize: 10, color: C.t5 }}>{coach.location}</span>
                </>
              )}
              {coach.yearsExperience && (
                <span style={{ fontSize: 10, color: C.t5 }}>
                  {coach.location ? " · " : ""}{coach.yearsExperience}yr exp
                </span>
              )}
            </div>
          )}
        </div>
        <button aria-label="Favorite"
          type="button"
          onClick={(e) => { e.stopPropagation(); onToggleSave(coach.coachUserId, coach.isSaved); }}
          style={{
            background: coach.isSaved ? tint(C.volt, 12) : C.ink3,
            border: `1px solid ${coach.isSaved ? C.volt : C.seam}`,
            borderRadius: 8, width: 32, height: 32,
            display: "flex", alignItems: "center", justifyContent: "center",
            cursor: "pointer", flexShrink: 0,
          }}
          disabled={isSavePending}
          data-testid={`button-save-coach-${coach.coachUserId}`}
        >
          <Heart
            style={{ width: 14, height: 14, color: coach.isSaved ? C.volt : C.t4, fill: coach.isSaved ? C.volt : "none", strokeWidth: 1.6 }}
          />
        </button>
      </div>

      {/* Badges row: style + rate */}
      {(coach.coachingStyle || coach.sessionRateCents != null) && (
        <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
          {coach.coachingStyle && (
            <span
              style={{
                padding: "2px 8px", borderRadius: 20, fontSize: 10, fontWeight: 600,
                fontFamily: "var(--font-sans)",
                background: tint(accent, 12), color: accent,
              }}
              data-testid={`badge-style-${coach.coachUserId}`}
            >
              {styleLabel(coach.coachingStyle)}
            </span>
          )}
          {coach.sessionRateCents != null && (
            <span style={{ padding: "2px 8px", borderRadius: 20, fontSize: 10, background: C.ink3, color: C.t3, border: `1px solid ${C.seam}` }} data-testid={`badge-rate-${coach.coachUserId}`}>
              {sessionPriceLabel(coach.sessionRateCents)}
            </span>
          )}
        </div>
      )}

      {/* Specialties chips — up to 3 */}
      {coach.specialties.length > 0 && (
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
          {coach.specialties.slice(0, 3).map((s) => (
            <span
              key={s}
              style={{
                padding: "2px 8px", borderRadius: 20, fontSize: 10,
                background: C.ink3, color: C.t3, border: `1px solid ${C.seam}`,
              }}
            >
              {s}
            </span>
          ))}
          {coach.specialties.length > 3 && (
            <span style={{ padding: "2px 8px", borderRadius: 20, fontSize: 10, color: C.t5 }}>
              +{coach.specialties.length - 3}
            </span>
          )}
        </div>
      )}

      {/* Action buttons */}
      <div style={{ display: "flex", gap: 6 }}>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); if (coach.slug) setLocation(`/c/${coach.slug}`); }}
          style={{
            flex: 1, padding: "7px 0", borderRadius: 8, border: "none",
            fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 12,
            letterSpacing: "0.06em", textTransform: "uppercase",
            background: C.ink3, color: C.t2,
            cursor: coach.slug ? "pointer" : "default",
            outline: `1px solid ${C.seam}`,
          }}
          data-testid={`button-view-coach-${coach.coachUserId}`}
        >
          View Profile
        </button>
        {coach.sessionRateCents != null && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setShowBook(true); }}
            style={{
              padding: "7px 12px", borderRadius: 8,
              border: `1px solid ${hasActiveSession ? C.amber : C.seam}`,
              background: hasActiveSession ? tint(C.amber, 10) : tint(C.volt, 10),
              color: hasActiveSession ? C.amber : C.volt,
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              fontSize: 12,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 5,
              flexShrink: 0,
            }}
            data-testid={`button-book-coach-${coach.coachUserId}`}
          >
            <Ic n="calendar" sz={12} col={hasActiveSession ? C.amber : C.volt} />
            {hasActiveSession ? "Pending" : "Book"}
          </button>
        )}
      </div>

      {showBook && (
        <BookSessionModal
          coachUserId={coach.coachUserId}
          coachName={coach.displayName}
          rateCents={coach.sessionRateCents}
          disabled={hasActiveSession}
          disabledReason={hasActiveSession ? "You already have a pending or confirmed session with this coach." : undefined}
          onClose={() => setShowBook(false)}
        />
      )}
    </div>
  );
}

// One column on a phone, two when there's room. "1fr 1fr" let each card grow
// to its content, so at 390 px the grid ran off the side of the screen and its
// Book buttons were under the next card.
const COACH_GRID_COLUMNS = "repeat(auto-fill, minmax(min(100%, 300px), 1fr))";

export default function CoachesPage() {
  const { toast } = useToast();
  const [tab, setTab] = useState<"browse" | "saved">("browse");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [styleFilter, setStyleFilter] = useState<string>("");
  const [specialtyFilters, setSpecialtyFilters] = useState<string[]>([]);
  const [pronounsFilter, setPronounsFilter] = useState<string>("");
  const [showSpecialties, setShowSpecialties] = useState(false);
  const [pendingSaves, setPendingSaves] = useState<Set<string>>(new Set());
  const specialtyPanelRef = useRef<HTMLDivElement>(null);

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchQuery), 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Close specialty panel on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (specialtyPanelRef.current && !specialtyPanelRef.current.contains(e.target as Node)) {
        setShowSpecialties(false);
      }
    };
    if (showSpecialties) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showSpecialties]);

  const buildQueryString = () => {
    const params = new URLSearchParams();
    if (debouncedQuery) params.set("q", debouncedQuery);
    if (styleFilter) params.set("style", styleFilter);
    if (specialtyFilters.length) params.set("specialties", specialtyFilters.join(","));
    if (pronounsFilter) params.set("pronouns", pronounsFilter);
    const qs = params.toString();
    return qs ? `?${qs}` : "";
  };

  const browseQK = ["/api/coaches", debouncedQuery, styleFilter, specialtyFilters.join(","), pronounsFilter];
  const savedQK = ["/api/coaches/saved"];

  const { data: browseCoaches = [], isLoading: browseLoading } = useQuery<CoachCard[]>({
    queryKey: browseQK,
    queryFn: async () => {
      const r = await fetch(`/api/coaches${buildQueryString()}`);
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || "Failed to load coaches");
      return r.json();
    },
    enabled: tab === "browse",
  });

  const { data: savedCoaches = [], isLoading: savedLoading } = useQuery<CoachCard[]>({
    queryKey: savedQK,
    queryFn: async () => {
      const r = await fetch("/api/coaches/saved");
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || "Failed to load saved coaches");
      return r.json();
    },
    enabled: tab === "saved",
  });

  const saveMutation = useMutation({
    mutationFn: async ({ coachUserId, isSaved }: { coachUserId: string; isSaved: boolean }) => {
      if (isSaved) {
        await apiRequest("DELETE", `/api/coaches/${coachUserId}/save`);
      } else {
        await apiRequest("POST", `/api/coaches/${coachUserId}/save`);
      }
      return { coachUserId, saved: !isSaved };
    },
    onMutate: ({ coachUserId }) => {
      setPendingSaves((prev) => new Set(prev).add(coachUserId));
    },
    onSuccess: ({ coachUserId, saved }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/coaches"] });
      queryClient.invalidateQueries({ queryKey: ["/api/coaches/saved"] });
      toast({ title: saved ? "Saved!" : "Removed", description: saved ? "Coach bookmarked." : "Removed from saved." });
      setPendingSaves((prev) => { const s = new Set(prev); s.delete(coachUserId); return s; });
    },
    onError: (err: Error, { coachUserId }) => {
      toast({ title: "Couldn't save", description: err.message, variant: "destructive" });
      setPendingSaves((prev) => { const s = new Set(prev); s.delete(coachUserId); return s; });
    },
  });

  // Detect which coaches already have an active session request from this athlete
  const { data: mySessions } = useQuery<Array<{ coachUserId: string; status: string }>>({
    queryKey: ["/api/sessions"],
  });
  const activeCoachIds = new Set(
    (mySessions ?? [])
      .filter((s) => s.status === "requested" || s.status === "confirmed")
      .map((s) => s.coachUserId)
  );

  const handleToggleSave = (coachUserId: string, isSaved: boolean) => {
    if (pendingSaves.has(coachUserId)) return;
    saveMutation.mutate({ coachUserId, isSaved });
  };

  const coaches = tab === "browse" ? browseCoaches : savedCoaches;
  const isLoading = tab === "browse" ? browseLoading : savedLoading;

  const sectionStyle: React.CSSProperties = {
    background: C.ink2,
    border: `1px solid ${C.seam}`,
    borderRadius: 10,
    padding: "10px 12px",
  };

  return (
    <div style={{ background: C.ink, minHeight: "100vh" }}>
      <div className="max-w-lg mx-auto pb-24 px-4 pt-4" data-testid="page-coaches">

        {/* Header */}
        <div style={{ marginBottom: 16 }}>
          <h1 style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 26, letterSpacing: "-0.5px", color: C.t1, textTransform: "uppercase" }}>
            Find a Coach
          </h1>
          <p style={{ color: C.t4, fontSize: 12, marginTop: 2 }}>
            Discover coaches who match your training style and goals.
          </p>
        </div>

        {/* Tab toggle */}
        <div style={{ display: "flex", background: C.ink2, borderRadius: 10, padding: 3, gap: 2, border: `1px solid ${C.seam}`, marginBottom: 14 }}>
          {(["browse", "saved"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              style={{
                flex: 1, padding: "8px 0", borderRadius: 8,
                fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 13,
                letterSpacing: "0.06em", textTransform: "uppercase",
                border: "none", cursor: "pointer",
                background: tab === t ? C.volt : "transparent",
                color: tab === t ? C.ink : C.t3,
                transition: "all 0.15s",
              }}
              data-testid={`tab-${t}`}
            >
              {t === "browse" ? "Browse" : "Saved"}
            </button>
          ))}
        </div>

        {/* Filters — only on Browse tab */}
        {tab === "browse" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 14 }}>
            {/* Search input */}
            <div style={{ position: "relative" }}>
              <Search style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", width: 14, height: 14, color: C.t4 }} />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name or specialty…"
                style={{
                  background: C.ink2, border: `1px solid ${C.seam}`,
                  borderRadius: 8, paddingLeft: 36, fontSize: 13,
                }}
                data-testid="input-search-coaches"
              />
            </div>

            {/* Style chips */}
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {STYLE_OPTIONS.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setStyleFilter(styleFilter === id ? "" : id)}
                  style={{
                    padding: "5px 12px", borderRadius: 20, border: "none", cursor: "pointer",
                    fontFamily: "var(--font-sans)", fontSize: 11, fontWeight: 500,
                    background: styleFilter === id ? C.volt : C.ink2,
                    color: styleFilter === id ? C.ink : C.t3,
                    outline: styleFilter === id ? "none" : `1px solid ${C.seam}`,
                  }}
                  data-testid={`filter-style-${id}`}
                >
                  {label}
                </button>
              ))}

              {/* Specialties dropdown button */}
              <div ref={specialtyPanelRef} style={{ position: "relative" }}>
                <button
                  type="button"
                  onClick={() => setShowSpecialties(!showSpecialties)}
                  style={{
                    padding: "5px 12px", borderRadius: 20, border: "none", cursor: "pointer",
                    fontFamily: "var(--font-sans)", fontSize: 11, fontWeight: 500,
                    background: specialtyFilters.length > 0 ? C.volt : C.ink2,
                    color: specialtyFilters.length > 0 ? C.ink : C.t3,
                    outline: specialtyFilters.length > 0 ? "none" : `1px solid ${C.seam}`,
                  }}
                  data-testid="filter-specialties-btn"
                >
                  {specialtyFilters.length > 0 ? `Specialties (${specialtyFilters.length})` : "Specialties"}
                </button>
                {showSpecialties && (
                  <div
                    style={{
                      position: "absolute", top: "calc(100% + 6px)", left: 0, zIndex: 100,
                      background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 10,
                      padding: 12, width: 240,
                      display: "flex", flexWrap: "wrap", gap: 6,
                      boxShadow: "0 8px 32px rgba(0,0,0,0.4)",
                    }}
                    data-testid="panel-specialties"
                  >
                    {SPECIALTY_OPTIONS.map((s) => {
                      const active = specialtyFilters.includes(s);
                      return (
                        <button
                          key={s}
                          type="button"
                          onClick={() => {
                            setSpecialtyFilters(active
                              ? specialtyFilters.filter((x) => x !== s)
                              : [...specialtyFilters, s]);
                          }}
                          style={{
                            padding: "3px 10px", borderRadius: 20, border: "none", cursor: "pointer",
                            fontFamily: "var(--font-sans)", fontSize: 11,
                            background: active ? C.volt : C.ink3,
                            color: active ? C.ink : C.t3,
                            outline: active ? "none" : `1px solid ${C.seam}`,
                          }}
                          data-testid={`specialty-filter-${s.replace(/\s/g, "-").toLowerCase()}`}
                        >
                          {s}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Pronouns filter */}
              <select
                value={pronounsFilter}
                onChange={(e) => setPronounsFilter(e.target.value)}
                style={{
                  padding: "5px 12px", borderRadius: 20,
                  fontFamily: "var(--font-sans)", fontSize: 11,
                  background: pronounsFilter ? C.volt : C.ink2,
                  color: pronounsFilter ? C.ink : C.t3,
                  border: pronounsFilter ? "none" : `1px solid ${C.seam}`,
                  cursor: "pointer", appearance: "none",
                }}
                aria-label="Coach pronouns" data-testid="filter-pronouns"
              >
                <option value="">Pronouns</option>
                {PRONOUNS_OPTIONS.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>

              {/* Clear filters button — only shown when any filter active */}
              {(styleFilter || specialtyFilters.length > 0 || pronounsFilter || debouncedQuery) && (
                <button
                  type="button"
                  onClick={() => {
                    setStyleFilter("");
                    setSpecialtyFilters([]);
                    setPronounsFilter("");
                    setSearchQuery("");
                  }}
                  style={{
                    padding: "5px 10px", borderRadius: 20, border: "none", cursor: "pointer",
                    fontFamily: "var(--font-sans)", fontSize: 11,
                    background: C.ink3, color: C.t4,
                    outline: `1px solid ${C.seam}`,
                  }}
                  data-testid="button-clear-filters"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}

        {/* Results */}
        {isLoading ? (
          <div style={{ display: "grid", gridTemplateColumns: COACH_GRID_COLUMNS, gap: 10 }}>
            {[1, 2, 3, 4].map((i) => <SkeletonCard key={i} />)}
          </div>
        ) : coaches.length === 0 ? (
          <div
            style={{
              ...sectionStyle,
              textAlign: "center",
              padding: "40px 20px",
              display: "flex", flexDirection: "column", alignItems: "center", gap: 10,
            }}
            data-testid="div-empty-coaches"
          >
            <Dumbbell style={{ width: 40, height: 40, color: C.t5, strokeWidth: 1.4 }} />
            <p style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 16, color: C.t3, textTransform: "uppercase" }}>
              {tab === "saved" ? "No saved coaches yet" : "No coaches found"}
            </p>
            <p style={{ fontSize: 12, color: C.t5, maxWidth: 240 }}>
              {tab === "saved"
                ? "Tap the heart icon on any coach card to save them here."
                : "Try adjusting your search or filters."}
            </p>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: COACH_GRID_COLUMNS, gap: 10 }} data-testid="grid-coaches">
            {coaches.map((coach) => (
              <CoachCardComponent
                key={coach.coachUserId}
                coach={coach}
                onToggleSave={handleToggleSave}
                isSavePending={pendingSaves.has(coach.coachUserId)}
                hasActiveSession={activeCoachIds.has(coach.coachUserId)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

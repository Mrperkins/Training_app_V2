// Discover: the marketplace of creators (Train With channels) and coaches.
// Live creators come first with a live ring; tapping opens a preview with
// the right next step: watch / open (members), join and pay (signed in),
// or sign up first (signed out). Works signed out, so creators and coaches
// can share it. Server: GET /api/discover (server/train-with.ts).
import { useMemo, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { C, tint } from "@/lib/volt";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { formatCents } from "@shared/train-with";
import { Page, Kicker, Title, Card, Btn, Pill, Empty, inputStyle, timeAgo } from "@/components/community-ui";
import { LiveAvatar, LivePill } from "@/components/live-control";

interface CreatorItem {
  kind: "creator"; id: number; slug: string; displayName: string; fanClubName: string | null; tagline: string | null; bio: string | null;
  avatarUrl: string | null; heroUrl: string | null; accentHex: string | null; priceCents: number; followers: number; following: boolean;
  liveNow: { title: string; startedAt: string } | null; lastSession: { title: string; at: string } | null;
}
interface CoachItem {
  kind: "coach"; coachUserId: string; displayName: string; slug: string | null; logoUrl: string | null; tagline: string | null;
  specialties: string[]; coachingStyle: string | null; sessionRateCents: number | null; location: string | null; yearsExperience: number | null;
}
interface DiscoverData { signedIn: boolean; creators: CreatorItem[]; coaches: CoachItem[] }
type Filter = "all" | "creators" | "coaches" | "live";

export const NEXT_KEY = "aithos_next";
/** Remember where to come back to after sign-up, then go sign up. */
export function signUpThen(path: string) {
  try { localStorage.setItem(NEXT_KEY, path); } catch { /* optional */ }
  window.location.href = "/login-choice";
}
function errText(e: unknown) {
  const m = (e as Error)?.message ?? "";
  try { return JSON.parse(m.replace(/^\d+:\s*/, "")).message ?? m; } catch { return m.replace(/^\d+:\s*/, ""); }
}
const styleLabel: Record<string, string> = { online: "Online", inperson: "In person", hybrid: "Online + in person" };

export default function DiscoverPage() {
  const initial = (() => {
    try { const t = new URLSearchParams(window.location.search).get("type"); return (["creators", "coaches", "live"].includes(t ?? "") ? t : "all") as Filter; } catch { return "all" as Filter; }
  })();
  const [filter, setFilter] = useState<Filter>(initial);
  const [q, setQ] = useState("");
  const [preview, setPreview] = useState<CreatorItem | CoachItem | null>(null);
  const { data, isLoading, error, refetch } = useQuery<DiscoverData>({
    queryKey: ["/api/discover"],
    queryFn: async () => { const r = await fetch("/api/discover", { credentials: "include" }); if (!r.ok) throw new Error(`${r.status}: ${await r.text()}`); return r.json(); },
    refetchInterval: 30_000,
  });
  const needle = q.trim().toLowerCase();
  const match = (s: (string | null | undefined)[]) => !needle || s.some((x) => x?.toLowerCase().includes(needle));
  const creators = useMemo(() => (data?.creators ?? []).filter((c) => match([c.displayName, c.tagline, c.fanClubName])), [data, needle]);
  const coaches = useMemo(() => (data?.coaches ?? []).filter((c) => match([c.displayName, c.tagline, c.location, ...(c.specialties ?? [])])), [data, needle]);
  const liveNow = creators.filter((c) => c.liveNow);

  return (
    <div data-testid="page-discover" style={{ minHeight: "100dvh", background: C.ink }}>
      <Page wide>
        <Kicker>Discover</Kicker>
        <Title sub="Train with creators you follow, or find a coach. Live now shows who's training at this moment.">Find your people.</Title>

        <label>
          <span style={{ position: "absolute", left: -9999 }}>Search</span>
          <input id="discover-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search creators, coaches, specialties" style={inputStyle} data-testid="input-discover-search" />
        </label>
        <div role="tablist" style={{ display: "flex", gap: 6, overflowX: "auto" }}>
          {([["all", "All"], ["live", `Live now${liveNow.length ? ` · ${liveNow.length}` : ""}`], ["creators", "Creators"], ["coaches", "Coaches"]] as [Filter, string][]).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)} data-testid={`filter-${k}`} style={{
              minHeight: 38, padding: "0 14px", borderRadius: 999, whiteSpace: "nowrap", cursor: "pointer", fontSize: 13, fontWeight: 600,
              border: `1px solid ${filter === k ? (k === "live" ? "#E5484D" : "var(--volt)") : C.seam}`,
              background: filter === k ? tint(k === "live" ? "#E5484D" : "var(--volt)", 14) : "transparent", color: filter === k ? C.t1 : C.t2,
            }}>{label}</button>
          ))}
        </div>

        {isLoading ? <Card>Loading…</Card> : error || !data ? (
          <Empty title="Couldn't load" body={errText(error)} action={<Btn onClick={() => refetch()}>Try again</Btn>} />
        ) : (
          <>
            {liveNow.length > 0 && filter !== "coaches" && (
              <div data-testid="row-live-now">
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}><LivePill label="LIVE NOW" /></div>
                <div style={{ display: "flex", gap: 16, overflowX: "auto", paddingBottom: 8 }}>
                  {liveNow.map((c) => (
                    <div key={c.id} style={{ display: "grid", justifyItems: "center", gap: 10, width: 76, flexShrink: 0 }}>
                      <LiveAvatar name={c.displayName} src={c.avatarUrl} size={68} live onClick={() => setPreview(c)} />
                      <span style={{ fontSize: 12, color: C.t1, textAlign: "center", lineHeight: 1.2, maxWidth: 76, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.displayName.split(" ")[0]}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(filter === "all" || filter === "creators" || filter === "live") && (
              <section style={{ display: "grid", gap: 10 }}>
                {filter === "all" && <Kicker>Creators</Kicker>}
                {(filter === "live" ? liveNow : creators).length === 0 ? (
                  <Empty title={filter === "live" ? "No one is live right now" : "No creators yet"} body={filter === "live" ? "When a creator starts training, they show up here." : "Creator channels will appear here as they launch."} />
                ) : (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 10 }}>
                    {(filter === "live" ? liveNow : creators).map((c) => <CreatorCard key={c.id} c={c} onOpen={() => setPreview(c)} />)}
                  </div>
                )}
              </section>
            )}

            {(filter === "all" || filter === "coaches") && (
              <section style={{ display: "grid", gap: 10 }}>
                {filter === "all" && <Kicker>Coaches</Kicker>}
                {coaches.length === 0 ? <Empty title="No coaches listed yet" body="Coaches who list themselves in the directory appear here." /> : (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 10 }}>
                    {coaches.map((c) => <CoachCard key={c.coachUserId} c={c} onOpen={() => setPreview(c)} />)}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </Page>
      {preview && <Preview item={preview} signedIn={!!data?.signedIn} onClose={() => setPreview(null)} />}
    </div>
  );
}

function CreatorCard({ c, onOpen }: { c: CreatorItem; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} data-testid={`card-creator-${c.slug}`} style={{ textAlign: "left", padding: 14, borderRadius: 16, cursor: "pointer", display: "flex", gap: 12, alignItems: "center",
      border: `1px solid ${c.liveNow ? tint("#E5484D", 45) : C.seam}`, background: c.liveNow ? `linear-gradient(140deg, ${tint("#E5484D", 10)}, ${C.ink2} 60%)` : C.ink2 }}>
      <LiveAvatar name={c.displayName} src={c.avatarUrl} size={56} live={!!c.liveNow} ring={c.accentHex ?? undefined} />
      <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 4 }}>
        <div style={{ fontWeight: 700, fontSize: 15.5, color: C.t1 }}>{c.displayName}</div>
        <div style={{ fontSize: 12.5, color: C.t2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {c.liveNow ? (c.liveNow.title && c.liveNow.title !== "Training now" ? `Training now: ${c.liveNow.title}` : "Training now") : c.tagline || (c.lastSession ? `Last session ${timeAgo(c.lastSession.at)}` : "Train with me")}
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 2 }}>
          <Pill>{c.followers.toLocaleString()} {c.followers === 1 ? "member" : "members"}</Pill>
          {c.following ? <Pill color="var(--emerald)">Member</Pill> : <Pill color={c.accentHex || "var(--volt)"}>{formatCents(c.priceCents)}/mo</Pill>}
        </div>
      </div>
    </button>
  );
}

function CoachCard({ c, onOpen }: { c: CoachItem; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} data-testid={`card-coach-${c.coachUserId}`} style={{ textAlign: "left", padding: 14, borderRadius: 16, cursor: "pointer", display: "flex", gap: 12, alignItems: "center", border: `1px solid ${C.seam}`, background: C.ink2 }}>
      <LiveAvatar name={c.displayName} src={c.logoUrl} size={56} live={false} />
      <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 4 }}>
        <div style={{ fontWeight: 700, fontSize: 15.5, color: C.t1 }}>{c.displayName}</div>
        <div style={{ fontSize: 12.5, color: C.t2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.tagline || c.specialties.slice(0, 3).join(" · ") || "Coach"}</div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 2 }}>
          <Pill>Coach</Pill>
          {c.coachingStyle && <Pill>{styleLabel[c.coachingStyle] ?? c.coachingStyle}</Pill>}
          {c.sessionRateCents ? <Pill color="var(--volt)">from {formatCents(c.sessionRateCents)}</Pill> : null}
        </div>
      </div>
    </button>
  );
}

function Preview({ item, signedIn, onClose }: { item: CreatorItem | CoachItem; signedIn: boolean; onClose: () => void }) {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const join = useMutation({
    mutationFn: async (slug: string) => (await apiRequest("POST", `/api/train-with/${slug}/follow`)).json(),
    onSuccess: (r: any, slug) => { if (r.url) { window.location.href = r.url; return; } setLocation(`/with/${slug}?joined=1`); },
    onError: (e) => toast({ title: "Couldn't join", description: errText(e), variant: "destructive" }),
  });
  const isCreator = item.kind === "creator";
  const c = item as CreatorItem, k = item as CoachItem;
  return (
    <div role="dialog" aria-modal="true" aria-label={`${item.displayName} preview`} style={{ position: "fixed", inset: 0, zIndex: 900, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={onClose} style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,.6)", backdropFilter: "blur(6px)" }} />
      <div data-testid="sheet-preview" style={{ position: "relative", width: "min(560px, 100%)", maxHeight: "86dvh", overflowY: "auto", background: C.ink2, borderTop: `1px solid ${C.seam}`, borderRadius: "22px 22px 0 0", padding: "18px 18px calc(22px + env(safe-area-inset-bottom, 0px))", animation: "aithosSheet .35s cubic-bezier(.2,.8,.2,1)" }}>
        <style>{`@keyframes aithosSheet{from{transform:translateY(40px);opacity:0}}`}</style>
        <div style={{ width: 40, height: 4, borderRadius: 2, background: C.t5, margin: "0 auto 14px" }} />
        <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
          <LiveAvatar name={item.displayName} src={isCreator ? c.avatarUrl : k.logoUrl} size={72} live={isCreator && !!c.liveNow} />
          <div style={{ minWidth: 0 }}>
            <Kicker>{isCreator ? "Creator" : "Coach"}</Kicker>
            <div style={{ fontSize: 22, fontWeight: 800, color: C.t1, marginTop: 4, letterSpacing: "-0.01em" }}>{item.displayName}</div>
            {isCreator && c.fanClubName && <div style={{ fontSize: 12.5, color: C.t3, marginTop: 2 }}>{c.followers.toLocaleString()} in {c.fanClubName}</div>}
            {!isCreator && k.location && <div style={{ fontSize: 12.5, color: C.t3, marginTop: 2 }}>{k.location}</div>}
          </div>
        </div>
        {item.tagline && <p style={{ fontSize: 14.5, color: C.t2, lineHeight: 1.55, margin: "14px 0 0" }}>{item.tagline}</p>}

        {isCreator ? (
          <>
            {c.liveNow && <div style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 8 }}><LivePill /><span style={{ fontSize: 13.5, color: C.t1 }}>{c.liveNow.title} · started {timeAgo(c.liveNow.startedAt)}</span></div>}
            <ul style={{ margin: "14px 0 0", paddingLeft: 18, color: C.t2, fontSize: 13.5, lineHeight: 1.7 }}>
              <li>Every session they log, the same day, scaled to you</li>
              <li>Train along live when they're training</li>
              <li>Their meals sized to your target, challenges, daily board</li>
            </ul>
            <div style={{ display: "grid", gap: 8, marginTop: 16 }}>
              {c.following ? (
                <Btn primary onClick={() => setLocation(`/with/${c.slug}`)} testId="button-preview-open">{c.liveNow ? "Watch live" : "Open channel"}</Btn>
              ) : signedIn ? (
                <Btn primary onClick={() => join.mutate(c.slug)} disabled={join.isPending} testId="button-preview-join">{join.isPending ? "Opening…" : `Join for ${formatCents(c.priceCents)}/month`}</Btn>
              ) : (
                <Btn primary onClick={() => signUpThen(`/with/${c.slug}?join=1`)} testId="button-preview-signup">Sign up to join · {formatCents(c.priceCents)}/month</Btn>
              )}
              <Btn onClick={() => setLocation(`/with/${c.slug}`)}>Preview channel</Btn>
            </div>
          </>
        ) : (
          <>
            {k.specialties.length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 12 }}>{k.specialties.map((s) => <Pill key={s}>{s}</Pill>)}</div>}
            <div style={{ fontSize: 13, color: C.t3, marginTop: 10 }}>
              {[k.coachingStyle ? styleLabel[k.coachingStyle] ?? k.coachingStyle : null, k.yearsExperience ? `${k.yearsExperience} years coaching` : null, k.sessionRateCents ? `from ${formatCents(k.sessionRateCents)} a session` : null].filter(Boolean).join(" · ")}
            </div>
            <div style={{ display: "grid", gap: 8, marginTop: 16 }}>
              {k.slug && <Btn primary onClick={() => (window.location.href = `/c/${k.slug}`)} testId="button-preview-coach">View coach</Btn>}
              {signedIn ? <Btn onClick={() => setLocation("/coaches")}>Request coaching</Btn> : <Btn onClick={() => signUpThen("/coaches")}>Sign up to request coaching</Btn>}
            </div>
          </>
        )}
        <button onClick={onClose} style={{ marginTop: 12, width: "100%", background: "none", border: "none", color: C.t3, fontSize: 13, padding: 10, cursor: "pointer" }}>Close</button>
      </div>
    </div>
  );
}

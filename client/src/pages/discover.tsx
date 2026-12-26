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
import { Kicker, Card, Btn, Empty, timeAgo, photoFor, displayType, serifLine } from "@/components/community-ui";
import { LiveAvatar, LiveDot } from "@/components/live-control";

const RED = "#E5484D";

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

  const hero = filter !== "coaches" ? liveNow[0] : undefined;
  const restLive = liveNow.slice(1);
  const creatorList = (filter === "live" ? liveNow : creators).filter((c) => c !== hero);
  // Only the kinds that have someone in them; a tab onto an empty list tells her nothing.
  const hasCreators = (data?.creators.length ?? 0) > 0, hasCoaches = (data?.coaches.length ?? 0) > 0;
  const tabs: [Filter, string][] = [["all", "All"],
    ...(hasCreators ? [["live", liveNow.length ? `Live ${liveNow.length}` : "Live"], ["creators", "Creators"]] as [Filter, string][] : []),
    ...(hasCoaches ? [["coaches", "Coaches"]] as [Filter, string][] : [])];
  const nobody = !!data && !hasCreators && !hasCoaches;

  return (
    <div data-testid="page-discover" style={{ minHeight: "100dvh", background: C.ink }}>
      <div style={{ maxWidth: 960, margin: "0 auto", padding: "28px 16px 120px", display: "grid", gap: 22 }}>
        <header style={{ display: "grid", gap: 10 }}>
          <h1 style={displayType(46)}>Train with</h1>
          <p style={serifLine(17)}>Creators and coaches on Aithōs. Whoever is training right now comes first.</p>
        </header>

        {!nobody && <div style={{ display: "grid", gap: 12 }}>
          <label style={{ position: "relative", display: "block" }}>
            <span style={{ position: "absolute", left: -9999 }}>Search</span>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ position: "absolute", left: 0, top: 15, color: C.t3 }}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input id="discover-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or specialty" data-testid="input-discover-search"
              style={{ width: "100%", minHeight: 46, padding: "10px 0 10px 26px", border: "none", borderBottom: `1px solid ${C.seamB}`, background: "transparent", color: C.t1, fontSize: 15, fontFamily: "inherit", outline: "none" }} />
          </label>
          <div role="tablist" aria-label="Show" style={{ display: "inline-flex", alignSelf: "start", justifySelf: "start", padding: 4, gap: 2, borderRadius: 999, background: C.ink2, border: `1px solid ${C.seam}`, maxWidth: "100%", overflowX: "auto" }}>
            {tabs.map(([k, label]) => {
              const on = filter === k;
              return (
                <button key={k} role="tab" aria-selected={on} onClick={() => setFilter(k)} data-testid={`filter-${k}`} style={{
                  minHeight: 36, padding: "0 16px", borderRadius: 999, border: "none", cursor: "pointer", whiteSpace: "nowrap",
                  display: "inline-flex", alignItems: "center", gap: 7, fontSize: 13, fontWeight: 600,
                  background: on ? "var(--cta, var(--volt))" : "transparent", color: on ? "var(--on-cta, var(--on-volt))" : C.t2,
                }}>{k === "live" && liveNow.length > 0 && <LiveDot size={6} />}{label}</button>
              );
            })}
          </div>
        </div>}

        {isLoading ? <Card>Loading…</Card> : error || !data ? (
          <Empty title="Couldn't load the list" body={errText(error) || "Check your connection and try again."} action={<Btn onClick={() => refetch()}>Try again</Btn>} />
        ) : nobody ? (
          <Empty title="Opening soon" body="Creators and coaches appear here as they join. Your own training doesn't need either." />
        ) : (
          <>
            {hero && <LiveHero c={hero} onOpen={() => setPreview(hero)} />}

            {restLive.length > 0 && filter !== "coaches" && (
              <div data-testid="row-live-now" style={{ display: "flex", gap: 18, overflowX: "auto", paddingBottom: 4 }}>
                {restLive.map((c) => (
                  <div key={c.id} style={{ display: "grid", justifyItems: "center", gap: 10, width: 74, flexShrink: 0 }}>
                    <LiveAvatar name={c.displayName} src={photoFor(c.slug, c.avatarUrl)} size={68} live onClick={() => setPreview(c)} />
                    <span style={{ fontSize: 12, color: C.t1, maxWidth: 74, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.displayName.split(" ")[0]}</span>
                  </div>
                ))}
              </div>
            )}

            {((filter === "all" && hasCreators) || filter === "creators" || filter === "live") && (
              <section aria-label="Creators" style={{ display: "grid", gap: 14 }}>
                {filter === "all" && creatorList.length > 0 && <h2 style={displayType(20)}>Creators</h2>}
                {creatorList.length === 0 && !hero ? (
                  <Empty title={filter === "live" ? "Nobody is live right now" : "No creators yet"} body={filter === "live" ? "Creators show up here the moment they start training." : "Creator channels appear here as they open."} />
                ) : (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(46%, 220px), 1fr))", gap: 12 }}>
                    {creatorList.map((c) => <CreatorTile key={c.id} c={c} onOpen={() => setPreview(c)} />)}
                  </div>
                )}
              </section>
            )}

            {((filter === "all" && hasCoaches) || filter === "coaches") && (
              <section aria-label="Coaches" style={{ display: "grid", gap: 6 }}>
                <h2 style={displayType(20)}>Coaches</h2>
                <p style={{ ...serifLine(15), marginBottom: 6 }}>One-on-one programming, check-ins and form review.</p>
                {coaches.length === 0 ? (
                  <div style={{ borderTop: `1px solid ${C.seam}`, padding: "18px 0", color: C.t3, fontSize: 14 }}>No coaches have listed themselves yet.</div>
                ) : coaches.map((c) => <CoachRow key={c.coachUserId} c={c} onOpen={() => setPreview(c)} />)}
              </section>
            )}
          </>
        )}
      </div>
      {preview && <Preview item={preview} signedIn={!!data?.signedIn} onClose={() => setPreview(null)} />}
    </div>
  );
}

const shade = "linear-gradient(180deg, rgba(7,7,10,0) 30%, rgba(7,7,10,.55) 62%, rgba(7,7,10,.96) 100%)";
const photoStyle = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", filter: "saturate(.75) contrast(1.05)" } as const;
const minutes = (iso: string) => Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));

function LiveHero({ c, onOpen }: { c: CreatorItem; onOpen: () => void }) {
  const what = c.liveNow?.title && c.liveNow.title !== "Training now" ? c.liveNow.title : "a session";
  return (
    <button type="button" onClick={onOpen} data-testid={`hero-live-${c.slug}`} aria-label={`${c.displayName} is live. Open`} style={{
      position: "relative", display: "block", width: "100%", minHeight: 420, borderRadius: 26, overflow: "hidden", border: `1px solid ${tint(RED, 40)}`,
      padding: 0, cursor: "pointer", textAlign: "left", background: C.ink2,
    }}>
      <img src={photoFor(c.slug, c.heroUrl || c.avatarUrl)} alt="" style={photoStyle} />
      <span style={{ position: "absolute", inset: 0, background: shade }} />
      <span style={{ position: "absolute", top: 16, left: 16, display: "inline-flex", alignItems: "center", gap: 7, padding: "6px 11px", borderRadius: 999, background: RED, color: "#fff", fontSize: 12, fontWeight: 800, letterSpacing: "0.06em" }}>
        <LiveDot size={6} /> LIVE
      </span>
      <span style={{ position: "absolute", top: 18, right: 18, fontSize: 12.5, color: "rgba(243,241,236,.8)", fontVariantNumeric: "tabular-nums" }}>{c.liveNow ? `${minutes(c.liveNow.startedAt)} min in` : ""}</span>
      <span style={{ position: "absolute", left: 20, right: 20, bottom: 20, display: "grid", gap: 12 }}>
        <span style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <LiveAvatar name={c.displayName} src={c.avatarUrl} size={52} live />
          <span style={{ ...serifLine(16), color: "rgba(243,241,236,.86)" }}>training {what} now</span>
        </span>
        <span style={{ ...displayType(44), color: "#F3F1EC" }}>{c.displayName}</span>
        <span style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <span style={{ fontSize: 13, color: "rgba(243,241,236,.7)" }}>{c.following ? "You're a member" : `${formatCents(c.priceCents)} a month`}</span>
          <span style={{ display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 20px", borderRadius: 14, background: "#F3F1EC", color: "#07070A", fontWeight: 700, fontSize: 14 }}>{c.following ? "Watch live" : "Preview"}</span>
        </span>
      </span>
    </button>
  );
}

function CreatorTile({ c, onOpen }: { c: CreatorItem; onOpen: () => void }) {
  const live = !!c.liveNow;
  return (
    <button type="button" onClick={onOpen} data-testid={`card-creator-${c.slug}`} style={{
      position: "relative", display: "block", aspectRatio: "3 / 4", borderRadius: 20, overflow: "hidden", padding: 0, cursor: "pointer", textAlign: "left",
      border: `1px solid ${live ? tint(RED, 50) : C.seam}`, background: C.ink2,
    }}>
      <img src={photoFor(c.slug, c.heroUrl || c.avatarUrl)} alt="" style={photoStyle} />
      <span style={{ position: "absolute", inset: 0, background: shade }} />
      {live && <span style={{ position: "absolute", top: 10, left: 10, display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 8px", borderRadius: 999, background: RED, color: "#fff", fontSize: 10.5, fontWeight: 800, letterSpacing: "0.06em" }}><LiveDot size={5} />LIVE</span>}
      {c.following && <span style={{ position: "absolute", top: 10, right: 10, padding: "4px 9px", borderRadius: 999, background: "rgba(7,7,10,.6)", border: "1px solid rgba(243,241,236,.2)", color: "#F3F1EC", fontSize: 11, fontWeight: 600 }}>Member</span>}
      <span style={{ position: "absolute", left: 14, right: 14, bottom: 14, display: "grid", gap: 6 }}>
        <span style={{ ...displayType(22), color: "#F3F1EC" }}>{c.displayName}</span>
        <span style={{ fontSize: 12, color: "rgba(243,241,236,.7)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {live ? "Training now" : c.lastSession ? `Last trained ${timeAgo(c.lastSession.at)}` : c.tagline || "New channel"}
        </span>
        {!c.following && <span style={{ fontSize: 12, color: "var(--volt)", fontWeight: 600 }}>{formatCents(c.priceCents)} a month</span>}
      </span>
    </button>
  );
}

function CoachRow({ c, onOpen }: { c: CoachItem; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} data-testid={`card-coach-${c.coachUserId}`} style={{
      display: "grid", gridTemplateColumns: "auto 1fr auto", gap: 14, alignItems: "center", padding: "16px 0", background: "none", border: "none",
      borderTop: `1px solid ${C.seam}`, cursor: "pointer", textAlign: "left", color: "inherit", width: "100%",
    }}>
      <LiveAvatar name={c.displayName} src={c.logoUrl} size={48} live={false} />
      <span style={{ minWidth: 0, display: "grid", gap: 3 }}>
        <span style={{ fontWeight: 700, fontSize: 16, color: C.t1 }}>{c.displayName}</span>
        <span style={{ ...serifLine(14), overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.specialties.slice(0, 3).join(", ") || c.tagline || "Strength coaching"}</span>
        <span style={{ fontSize: 12, color: C.t3 }}>{[c.coachingStyle ? styleLabel[c.coachingStyle] ?? c.coachingStyle : null, c.location].filter(Boolean).join(", ")}</span>
      </span>
      <span style={{ fontSize: 13, color: C.t2, textAlign: "right", whiteSpace: "nowrap" }}>{c.sessionRateCents ? <>from<br /><b style={{ color: C.t1, fontSize: 15 }}>{formatCents(c.sessionRateCents)}</b></> : null}</span>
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
  const rows: [string, string][] = isCreator
    ? [["Sessions", "Every workout they log, the same day, with weights scaled to your strength."], ["Live", "Train along in real time whenever they're training."], ["Meals", "Their meal plan, sized to your own calorie target."], ["Board", "Challenges and a daily board with everyone training."]]
    : [["Style", k.coachingStyle ? styleLabel[k.coachingStyle] ?? k.coachingStyle : "Online"], ...(k.yearsExperience ? [["Experience", `${k.yearsExperience} years coaching`] as [string, string]] : []), ...(k.sessionRateCents ? [["Rate", `from ${formatCents(k.sessionRateCents)} a session`] as [string, string]] : [])];
  return (
    <div role="dialog" aria-modal="true" aria-label={`${item.displayName} preview`} style={{ position: "fixed", inset: 0, zIndex: 900, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={onClose} style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,.7)", backdropFilter: "blur(8px)" }} />
      <div data-testid="sheet-preview" style={{ position: "relative", width: "min(560px, 100%)", maxHeight: "92dvh", overflowY: "auto", background: C.ink2, borderRadius: "26px 26px 0 0", animation: "aithosSheet .35s cubic-bezier(.2,.8,.2,1)" }}>
        <style>{`@keyframes aithosSheet{from{transform:translateY(40px);opacity:0}} @media (prefers-reduced-motion: reduce){[data-testid=sheet-preview]{animation:none!important}}`}</style>
        {isCreator && (
          <div style={{ position: "relative", height: 230 }}>
            <img src={photoFor(c.slug, c.heroUrl || c.avatarUrl)} alt="" style={photoStyle} />
            <span style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, rgba(7,7,10,.2), ${C.ink2} 98%)` }} />
            {c.liveNow && <span style={{ position: "absolute", top: 16, left: 16, display: "inline-flex", alignItems: "center", gap: 7, padding: "5px 10px", borderRadius: 999, background: RED, color: "#fff", fontSize: 11.5, fontWeight: 800, letterSpacing: "0.06em" }}><LiveDot size={6} />LIVE · {minutes(c.liveNow.startedAt)} min</span>}
          </div>
        )}
        <button onClick={onClose} aria-label="Close" style={{ position: "absolute", top: 12, right: 12, width: 36, height: 36, borderRadius: "50%", border: "1px solid rgba(243,241,236,.2)", background: "rgba(7,7,10,.55)", color: "#F3F1EC", cursor: "pointer", fontSize: 18, lineHeight: 1 }}>×</button>
        <div style={{ padding: `${isCreator ? 0 : 26}px 22px calc(24px + env(safe-area-inset-bottom, 0px))`, marginTop: isCreator ? -40 : 0, position: "relative", display: "grid", gap: 14 }}>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 14 }}>
            <LiveAvatar name={item.displayName} src={isCreator ? c.avatarUrl : k.logoUrl} size={64} live={isCreator && !!c.liveNow} />
            <div style={{ minWidth: 0, display: "grid", gap: 4 }}>
              <h2 style={displayType(30)}>{item.displayName}</h2>
              <span style={{ fontSize: 12.5, color: C.t3 }}>{isCreator ? `${c.followers.toLocaleString()} in ${c.fanClubName || "their crew"}` : k.location || "Coach"}</span>
            </div>
          </div>
          {item.tagline && <p style={serifLine(17)}>{item.tagline}</p>}
          <dl style={{ margin: 0, display: "grid" }}>
            {rows.map(([label, text]) => (
              <div key={label} style={{ display: "grid", gridTemplateColumns: "92px 1fr", gap: 14, padding: "12px 0", borderTop: `1px solid ${C.seam}` }}>
                <dt style={{ fontSize: 12.5, fontWeight: 600, color: "var(--volt)" }}>{label}</dt>
                <dd style={{ margin: 0, fontSize: 14.5, color: C.t1, lineHeight: 1.45 }}>{text}</dd>
              </div>
            ))}
          </dl>
          {!isCreator && k.specialties.length > 0 && <p style={{ margin: 0, fontSize: 13.5, color: C.t2 }}>{k.specialties.join(", ")}</p>}
          <div style={{ display: "grid", gap: 8 }}>
            {isCreator ? (
              <>
                {c.following ? (
                  <Btn primary onClick={() => setLocation(`/with/${c.slug}`)} testId="button-preview-open">{c.liveNow ? "Watch live" : "Open channel"}</Btn>
                ) : signedIn ? (
                  <Btn primary onClick={() => join.mutate(c.slug)} disabled={join.isPending} testId="button-preview-join">{join.isPending ? "Opening…" : `Join for ${formatCents(c.priceCents)} a month`}</Btn>
                ) : (
                  <Btn primary onClick={() => signUpThen(`/with/${c.slug}?join=1`)} testId="button-preview-signup">Sign up and join, {formatCents(c.priceCents)} a month</Btn>
                )}
                {!c.following && <Btn onClick={() => setLocation(`/with/${c.slug}`)}>See their channel</Btn>}
              </>
            ) : (
              <>
                {k.slug && <Btn primary onClick={() => (window.location.href = `/c/${k.slug}`)} testId="button-preview-coach">View coach</Btn>}
                {signedIn ? <Btn onClick={() => setLocation("/coaches")}>Request coaching</Btn> : <Btn onClick={() => signUpThen("/coaches")}>Sign up to request coaching</Btn>}
              </>
            )}
            {isCreator && !c.following && <p style={{ margin: "2px 0 0", fontSize: 12, color: C.t3, textAlign: "center" }}>Added to your plan. Cancel anytime.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

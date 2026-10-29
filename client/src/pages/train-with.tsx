// Train With: follow a creator's real training. Each session they log becomes
// a "drop" fans can do the same day, scaled to the fan's own strength and
// trimmed on low-readiness days; plus the creator's meals sized to the fan's
// targets and channel challenges. Server: server/train-with.ts.
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link, useLocation, useParams } from "wouter";
import { C, tint } from "@/lib/volt";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useUnits } from "@/hooks/use-units";
import { formatCents } from "@shared/train-with";
import { Page, Kicker, Title, Card, Btn, Pill, Avatar, Bar, Toggle, Empty, timeAgo } from "@/components/community-ui";
import { ChannelLiveCard, LivePill, LiveAvatar, useLiveStream } from "@/components/live-control";
import { signUpThen } from "@/pages/discover";
import { photoFor, displayType, serifLine } from "@/components/community-ui";
import { useEffect } from "react";

interface ChannelCard {
  id: number; slug: string; displayName: string; fanClubName: string | null; tagline: string | null; bio: string | null;
  avatarUrl: string | null; heroUrl: string | null; accentHex: string | null; status: string; priceCents: number; showWeights: boolean;
  followers?: number; following?: boolean; liveNow?: boolean;
}
interface PExercise { exerciseId: number; name: string; muscleGroup: string | null; creatorSets: number; sets: number; reps: string; rpe: number | null; creatorTopSet: { weight: number; reps: number } | null; yourLoad: number | null; intensity: number | null }
interface PDrop { id: number; title: string; note: string | null; publishedAt: string; durationMin: number | null; programWorkoutId: number | null; readinessNote: string | null; exercises: PExercise[]; trainedCount?: number; done?: boolean; locked?: boolean }
interface ChannelData {
  channel: ChannelCard; isOwner: boolean; followers: number; liveNow: boolean;
  follow: { status: string; live: boolean; followWorkouts: boolean; followNutrition: boolean; currentPeriodEnd: string | null } | null;
  access: boolean; paid: boolean; program: { id: number; name: string; daysPerWeek: number; totalWeeks: number } | null;
  hasMealPlan: boolean; nutritionAllowed: boolean; today: PDrop | null;
  drops: Array<{ id: number; title: string; publishedAt: string; note: string | null; durationMin: number | null; exerciseNames: string[]; exerciseCount: number; done: boolean }>;
}

function errText(e: unknown) {
  const m = (e as Error)?.message ?? "";
  try { return JSON.parse(m.replace(/^\d+:\s*/, "")).message ?? m; } catch { return m.replace(/^\d+:\s*/, ""); }
}
const accentOf = (c: { accentHex: string | null }) => c.accentHex || "var(--volt)";

// ── Directory ───────────────────────────────────────────────────────────────
export default function TrainWithDirectory() {
  const { data, isLoading } = useQuery<ChannelCard[]>({ queryKey: ["/api/train-with"] });
  return (
    <Page testId="page-train-with" wide>
      <Kicker>Train With</Kicker>
      <Title sub="Follow a creator's real training. When they log a session, you get it the same day, scaled to your strength.">Train with the people you follow.</Title>
      {isLoading ? <Card>Loading channels…</Card> : !data?.length ? (
        <Empty title="No channels yet" body="Creators are setting up. If you create content, you can start your own channel." action={<Link href="/studio"><Btn primary>Start a channel</Btn></Link>} />
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 12 }}>
          {data.map((c) => (
            <Link key={c.id} href={`/with/${c.slug}`} data-testid={`link-channel-${c.slug}`} style={{ textDecoration: "none" }}>
              <div style={{ borderRadius: 18, overflow: "hidden", border: `1px solid ${C.seam}`, background: C.ink2, cursor: "pointer" }}>
                <div style={{ height: 120, background: c.heroUrl ? `linear-gradient(180deg, transparent, ${C.ink2}), url(${c.heroUrl}) center/cover` : `linear-gradient(135deg, ${tint(accentOf(c), 45)}, ${C.ink2})` }} />
                <div style={{ padding: "0 14px 14px", marginTop: -26, display: "grid", gap: 8 }}>
                  <Avatar name={c.displayName} src={c.avatarUrl} size={52} ring={accentOf(c)} />
                  <div style={{ fontWeight: 700, fontSize: 17, color: C.t1 }}>{c.displayName}</div>
                  {c.tagline && <div style={{ fontSize: 13, color: C.t2, lineHeight: 1.45 }}>{c.tagline}</div>}
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {c.liveNow && <LivePill />}
                    <Pill>{(c.followers ?? 0).toLocaleString()} {c.fanClubName || "members"}</Pill>
                    {c.following ? <Pill color={C.emerald}>Following</Pill> : <Pill color={accentOf(c)}>{formatCents(c.priceCents)}/mo</Pill>}
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </Page>
  );
}

// ── Channel ─────────────────────────────────────────────────────────────────
type Tab = "today" | "sessions" | "nutrition" | "challenges";

export function TrainWithChannel() {
  const { slug } = useParams<{ slug: string }>();
  const key = [`/api/train-with/${slug}`];
  const { data, isLoading, error, refetch } = useQuery<ChannelData>({ queryKey: key });
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [tab, setTab] = useState<Tab>("today");
  useLiveStream(slug);
  const refresh = () => { queryClient.invalidateQueries({ queryKey: key }); queryClient.invalidateQueries({ queryKey: ["/api/train-with/following"] }); };

  const follow = useMutation({
    mutationFn: async () => (await apiRequest("POST", `/api/train-with/${slug}/follow`)).json(),
    onSuccess: (r: any) => { if (r.url) { window.location.href = r.url; return; } refresh(); toast({ title: "You're in", description: "New sessions will show up here and on your Today screen." }); },
    onError: (e) => toast({ title: "Couldn't join", description: errText(e), variant: "destructive" }),
  });
  const unfollow = useMutation({
    mutationFn: async () => (await apiRequest("POST", `/api/train-with/${slug}/unfollow`)).json(),
    onSuccess: (r: any) => { refresh(); toast({ title: r.endsAt ? "Membership cancelled" : "Unfollowed", description: r.endsAt ? `You keep access until ${new Date(r.endsAt).toLocaleDateString()}.` : undefined }); },
    onError: (e) => toast({ title: "Couldn't cancel", description: errText(e), variant: "destructive" }),
  });
  const prefs = useMutation({
    mutationFn: async (body: { followWorkouts?: boolean; followNutrition?: boolean }) => (await apiRequest("PATCH", `/api/train-with/${slug}/follow`, body)).json(),
    onSuccess: refresh,
    onError: (e) => toast({ title: "Couldn't save", description: errText(e), variant: "destructive" }),
  });
  const start = useMutation({
    mutationFn: async (dropId: number) => (await apiRequest("POST", `/api/train-with/${slug}/drops/${dropId}/start`)).json(),
    onSuccess: (r: any) => setLocation(`/workout?up=${r.userProgramId}&pw=${r.programWorkoutId}&with=${encodeURIComponent(slug)}`),
    onError: (e) => toast({ title: "Couldn't start", description: errText(e), variant: "destructive" }),
  });
  const adopt = useMutation({
    mutationFn: async (programId: number) => (await apiRequest("POST", "/api/user-programs", { programId, currentWeek: 1, currentDay: 1, isActive: true })).json(),
    onSuccess: () => {
      ["/api/active-program", "/api/dashboard", "/api/user-programs"].forEach((k) => queryClient.invalidateQueries({ queryKey: [k] }));
      toast({ title: "Plan switched", description: "Their base program is now your training plan." });
    },
    onError: (e) => toast({ title: "Couldn't switch plans", description: errText(e), variant: "destructive" }),
  });

  // Arrived from "Sign up to join": continue straight to joining.
  const autoJoin = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("join") === "1";
  useEffect(() => {
    if (!autoJoin || !data || data.access || data.isOwner || follow.isPending || data.channel.status !== "live") return;
    window.history.replaceState(null, "", `/with/${slug}`);
    follow.mutate();
  }, [autoJoin, data?.access]);

  if (isLoading) return <Page><Card>Loading channel…</Card></Page>;
  if (error || !data) return <Page><Empty title="Channel not found" body={errText(error) || "This channel may have moved."} action={<Btn onClick={() => refetch()}>Try again</Btn>} /></Page>;

  const c = data.channel;
  const accent = accentOf(c);
  const club = c.fanClubName || `${c.displayName.split(" ")[0]}'s crew`;
  const joined = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("joined") === "1";

  return (
    <div data-testid="page-train-with-channel">
      <ChannelHero c={c} live={!!data.liveNow} liveTitle={(data.liveNow as any)?.title} followers={data.followers} club={club}
        onLive={data.liveNow ? () => document.querySelector("[data-testid=card-channel-live]")?.scrollIntoView({ behavior: "smooth" }) : undefined}
        extra={<>
          {data.today && (data.today.trainedCount ?? 0) > 0 && <span>{(data.today.trainedCount ?? 0).toLocaleString()} trained today</span>}
          {c.status !== "live" && <span style={{ color: C.amber }}>Preview, not open yet</span>}
        </>} />

      <Page>
        {data.liveNow && <ChannelLiveCard slug={slug} name={c.displayName} />}
        {joined && data.access && <Card accent={accent}><div style={{ fontWeight: 600, color: C.t1 }}>Welcome to {club}.</div><div style={{ fontSize: 13.5, color: C.t2, marginTop: 4 }}>Today's session is below. New sessions also show on your Today screen.</div></Card>}

        {!data.access && !data.isOwner && (
          <Card accent={accent} testId="card-join">
            <div style={{ fontSize: 17, fontWeight: 700, color: C.t1 }}>Join {club}</div>
            <ul style={{ margin: "10px 0 0", paddingLeft: 18, color: C.t2, fontSize: 13.5, lineHeight: 1.7 }}>
              <li>Every session {c.displayName.split(" ")[0]} logs, the same day</li>
              <li>Loads scaled to your strength, trimmed on low-recovery days</li>
              {data.hasMealPlan && <li>Their meals, sized to your calorie target</li>}
              <li>Challenges and a daily board with everyone else training</li>
            </ul>
            <Btn primary onClick={() => follow.mutate()} disabled={follow.isPending || c.status !== "live"} style={{ width: "100%", marginTop: 14 }} testId="button-follow">
              {follow.isPending ? "Opening…" : data.paid ? `Join for ${formatCents(c.priceCents)}/month` : "Join free"}
            </Btn>
            <div style={{ fontSize: 11.5, color: C.t3, marginTop: 8, textAlign: "center" }}>{data.paid ? "Cancel any time. Billed monthly through Stripe." : "Free while payments are off."} Your own plan stays yours.</div>
          </Card>
        )}

        {(data.access || data.isOwner) && (
          <div role="tablist" style={{ display: "flex", gap: 2, padding: 4, borderRadius: 999, background: C.ink2, border: `1px solid ${C.seam}`, overflowX: "auto" }}>
            {(["today", "sessions", ...(data.hasMealPlan ? ["nutrition"] : []), "challenges"] as Tab[]).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} data-testid={`tab-${t}`} style={{
                flex: 1, minHeight: 36, padding: "0 14px", borderRadius: 999, border: "none",
                background: tab === t ? "var(--cta, var(--volt))" : "transparent", color: tab === t ? "var(--on-cta, var(--on-volt))" : C.t2, fontSize: 13, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap",
              }}>{t === "today" ? "Today" : t === "sessions" ? "Sessions" : t === "nutrition" ? "Meals" : "Challenges"}</button>
            ))}
          </div>
        )}

        {(tab === "today" || !data.access) && (
          data.today ? (
            data.today.locked ? (
              <Card testId="card-today-locked">
                <Kicker>Today · {timeAgo(data.today.publishedAt)}</Kicker>
                <div style={{ fontSize: 20, fontWeight: 700, color: C.t1, marginTop: 6 }}>{data.today.title}</div>
                <div style={{ fontSize: 13.5, color: C.t2, marginTop: 6 }}>{(data.today.trainedCount ?? 0).toLocaleString()} people trained this today. Join to see every set.</div>
              </Card>
            ) : (
              <TodayDrop drop={data.today} accent={accent} name={c.displayName} isOwner={data.isOwner} slug={slug} onStart={() => start.mutate(data.today!.id)} starting={start.isPending} />
            )
          ) : (
            <Card>
              <Kicker>Today</Kicker>
              <div style={{ fontSize: 15, color: C.t1, marginTop: 6 }}>{c.displayName.split(" ")[0]} hasn't posted a session today.</div>
              {data.program && data.access && !data.isOwner && (
                <div style={{ fontSize: 13.5, color: C.t2, marginTop: 6 }}>Run their base program, <b style={{ color: C.t1 }}>{data.program.name}</b>, on days they don't post.</div>
              )}
            </Card>
          )
        )}

        {tab === "today" && data.access && !data.isOwner && data.program && (
          <Card>
            <Kicker>Their base program</Kicker>
            <div style={{ fontSize: 16, fontWeight: 600, color: C.t1, marginTop: 6 }}>{data.program.name}</div>
            <div style={{ fontSize: 13, color: C.t2, marginTop: 4 }}>{data.program.daysPerWeek} days a week · {data.program.totalWeeks} weeks</div>
            <Btn small onClick={() => adopt.mutate(data.program!.id)} disabled={adopt.isPending} style={{ marginTop: 12 }} testId="button-adopt-plan">Make it my training plan</Btn>
          </Card>
        )}

        {tab === "sessions" && data.access && (
          <div style={{ display: "grid", gap: 10 }}>
            {data.drops.length === 0 ? <Empty title="No sessions yet" body="Sessions appear here as they're logged." /> : data.drops.map((d) => (
              <Card key={d.id}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ fontWeight: 600, color: C.t1 }}>{d.title}</div>
                  {d.done ? <Pill color={C.emerald}>Done</Pill> : <span style={{ fontSize: 12, color: C.t3 }}>{timeAgo(d.publishedAt)}</span>}
                </div>
                <div style={{ fontSize: 12.5, color: C.t2, marginTop: 6, lineHeight: 1.5 }}>{d.exerciseNames.join(" · ")}</div>
                {d.note && <div style={{ fontSize: 13, color: C.t2, marginTop: 8, fontStyle: "italic" }}>"{d.note}"</div>}
                {!data.isOwner && !d.done && <Btn small onClick={() => start.mutate(d.id)} disabled={start.isPending} style={{ marginTop: 10 }}>Do this session</Btn>}
              </Card>
            ))}
          </div>
        )}

        {tab === "nutrition" && data.access && <Meals slug={slug} allowed={data.nutritionAllowed || data.isOwner} following={!!data.follow?.followNutrition || data.isOwner} onFollow={() => prefs.mutate({ followNutrition: true })} name={c.displayName} />}
        {tab === "challenges" && data.access && <Challenges slug={slug} accent={accent} />}

        {data.follow?.live && !data.isOwner && (
          <Card>
            <Kicker>Your membership</Kicker>
            <div style={{ display: "grid", gap: 14, marginTop: 12 }}>
              <Toggle checked={data.follow.followWorkouts} onChange={(v) => prefs.mutate({ followWorkouts: v })} label="Notify me when they train" />
              {data.hasMealPlan && data.nutritionAllowed && <Toggle checked={data.follow.followNutrition} onChange={(v) => prefs.mutate({ followNutrition: v })} label="Follow their meals" hint="Same meals, sized to your own calorie target." />}
            </div>
            <Btn small onClick={() => unfollow.mutate()} disabled={unfollow.isPending} style={{ marginTop: 14, color: C.t3 }} testId="button-unfollow">{data.follow.status === "comp" ? "Leave channel" : "Cancel membership"}</Btn>
          </Card>
        )}
        {data.isOwner && <Link href="/studio"><Btn style={{ width: "100%" }}>Open creator studio</Btn></Link>}
        {c.bio && <Card><Kicker>About</Kicker><p style={{ margin: "8px 0 0", fontSize: 14, color: C.t2, lineHeight: 1.6, whiteSpace: "pre-line" }}>{c.bio}</p></Card>}
      </Page>
    </div>
  );
}

function TodayDrop({ drop, accent, name, isOwner, slug, onStart, starting }: { drop: PDrop; accent: string; name: string; isOwner: boolean; slug: string; onStart: () => void; starting: boolean }) {
  const { formatWeight } = useUnits();
  const [board, setBoard] = useState(false);
  return (
    <Card accent={accent} testId="card-today-drop">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
        <Kicker>Today · {timeAgo(drop.publishedAt)}{drop.durationMin ? ` · ${drop.durationMin} min` : ""}</Kicker>
        {drop.done && <Pill color={C.emerald}>You did this</Pill>}
      </div>
      <div style={{ fontSize: 24, fontWeight: 800, color: C.t1, marginTop: 6, letterSpacing: "-0.01em" }}>{drop.title}</div>
      {drop.note && <div style={{ fontSize: 14, color: C.t2, marginTop: 8, fontStyle: "italic", lineHeight: 1.5 }}>"{drop.note}" — {name.split(" ")[0]}</div>}
      {drop.readinessNote && <div style={{ fontSize: 12.5, color: C.amber, marginTop: 10 }}>{drop.readinessNote}</div>}
      <div style={{ marginTop: 12 }}>
        {drop.exercises.map((e) => (
          <div key={e.exerciseId} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 10, padding: "11px 0", borderTop: `1px solid ${C.seam}` }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 14.5, fontWeight: 600, color: C.t1 }}>{e.name}</div>
              <div style={{ fontSize: 12, color: C.t3, marginTop: 2 }}>
                {e.creatorTopSet ? `${name.split(" ")[0]}: ${formatWeight(e.creatorTopSet.weight)} × ${e.creatorTopSet.reps}` : `${name.split(" ")[0]} did ${e.creatorSets} sets`}
                {e.rpe ? ` · RPE ${e.rpe}` : ""}
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: 14.5, fontWeight: 700, color: C.t1 }}>{e.sets} × {e.reps}</div>
              <div style={{ fontSize: 12, color: e.yourLoad ? accent : C.t3, marginTop: 2 }}>
                {isOwner ? "" : e.yourLoad ? `${formatWeight(e.yourLoad)} for you` : e.rpe ? `Work to RPE ${e.rpe}` : "Pick a weight you can own"}
              </div>
            </div>
          </div>
        ))}
      </div>
      {!isOwner && (
        <Btn primary onClick={onStart} disabled={starting} style={{ width: "100%", marginTop: 14 }} testId="button-train-with">
          {starting ? "Setting up…" : drop.done ? "Do it again" : `Train with ${name.split(" ")[0]}`}
        </Btn>
      )}
      <button onClick={() => setBoard(!board)} style={{ marginTop: 10, background: "none", border: "none", color: C.t2, fontSize: 13, cursor: "pointer", padding: 6 }}>
        {board ? "Hide today's board" : `See today's board · ${(drop.trainedCount ?? 0).toLocaleString()} trained`}
      </button>
      {board && <Board slug={slug} dropId={drop.id} name={name} />}
    </Card>
  );
}

function Board({ slug, dropId, name }: { slug: string; dropId: number; name: string }) {
  const { data } = useQuery<{ total: number; creatorDurationMin: number | null; people: Array<{ rank: number; id: string; name: string; avatar: string | null; durationMin: number | null; beatCreator: boolean; isMe: boolean }> }>({ queryKey: [`/api/train-with/${slug}/drops/${dropId}/leaderboard`] });
  if (!data) return null;
  if (!data.people.length) return <div style={{ fontSize: 13, color: C.t3, padding: "8px 0" }}>Nobody yet. Be first.</div>;
  return (
    <div style={{ display: "grid", marginTop: 4 }}>
      {data.creatorDurationMin && <div style={{ fontSize: 12, color: C.t3, marginBottom: 6 }}>{name.split(" ")[0]} finished in {data.creatorDurationMin} min</div>}
      {data.people.map((p) => (
        <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderTop: `1px solid ${C.seam}`, background: p.isMe ? tint("var(--volt)", 6) : undefined }}>
          <span style={{ width: 22, fontSize: 12, color: C.t3, textAlign: "right" }}>{p.rank}</span>
          <Avatar name={p.name} src={p.avatar} size={28} />
          <span style={{ flex: 1, fontSize: 13.5, color: C.t1 }}>{p.isMe ? "You" : p.name}</span>
          {p.beatCreator && <Pill color={C.amber}>Beat the clock</Pill>}
          <span style={{ fontSize: 12.5, color: C.t2 }}>{p.durationMin ? `${p.durationMin} min` : ""}</span>
        </div>
      ))}
    </div>
  );
}

function Meals({ slug, allowed, following, onFollow, name }: { slug: string; allowed: boolean; following: boolean; onFollow: () => void; name: string }) {
  const { data, isLoading } = useQuery<any>({ queryKey: [`/api/train-with/${slug}/nutrition`], enabled: allowed && following });
  const [day, setDay] = useState(0);
  if (!allowed) return <Empty title="Meal plans are for adults" body="Creator meal plans are available to members 18 and over. Your own nutrition targets are still in the Nutrition tab." />;
  if (!following) return <Empty title={`Eat like ${name.split(" ")[0]}`} body="Same meals, sized to your own calorie target. Your nutrition targets don't change." action={<Btn primary onClick={onFollow}>Follow their meals</Btn>} />;
  if (isLoading || !data) return <Card>Loading meals…</Card>;
  const d = data.days[Math.min(day, data.days.length - 1)];
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <Card>
        <Kicker>Sized for you</Kicker>
        <div style={{ fontSize: 14, color: C.t2, marginTop: 6, lineHeight: 1.5 }}>
          {data.factor === 1 ? "Portions as written." : `Portions × ${data.factor} to fit your ${data.yourTargetCalories ? `${data.yourTargetCalories.toLocaleString()} kcal` : ""} target.`} {data.note ?? ""}
        </div>
      </Card>
      <div style={{ display: "flex", gap: 6, overflowX: "auto" }}>
        {data.days.map((x: any, i: number) => (
          <button key={i} onClick={() => setDay(i)} style={{ minHeight: 36, padding: "0 12px", borderRadius: 999, border: `1px solid ${i === day ? "var(--volt)" : C.seam}`, background: i === day ? tint("var(--volt)", 14) : "transparent", color: C.t1, fontSize: 12.5, cursor: "pointer", whiteSpace: "nowrap" }}>{x.day}</button>
        ))}
      </div>
      <Card>
        {d.macros && <div style={{ fontSize: 12.5, color: C.t3, marginBottom: 8 }}>{d.macros.cal.toLocaleString()} kcal · {d.macros.p} g protein · {d.macros.c} g carbs · {d.macros.f} g fat</div>}
        {d.meals.map((m: any, i: number) => (
          <div key={i} style={{ padding: "10px 0", borderTop: i ? `1px solid ${C.seam}` : undefined }}>
            <div style={{ fontWeight: 600, color: C.t1, fontSize: 14 }}>{m.name}</div>
            <div style={{ fontSize: 13, color: C.t2, marginTop: 4, lineHeight: 1.5 }}>{m.items.map((it: any) => `${it.name}${it.qty ? ` (${it.qty}${data.factor !== 1 ? ` × ${data.factor}` : ""})` : ""}`).join(", ")}</div>
          </div>
        ))}
      </Card>
    </div>
  );
}

function Challenges({ slug, accent }: { slug: string; accent: string }) {
  const key = [`/api/train-with/${slug}/challenges`];
  const { data } = useQuery<any[]>({ queryKey: key });
  const { toast } = useToast();
  const join = useMutation({
    mutationFn: async (id: number) => (await apiRequest("POST", `/api/train-with/${slug}/challenges/${id}/join`)).json(),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: key }); toast({ title: "You're in the challenge" }); },
    onError: (e) => toast({ title: "Couldn't join", description: errText(e), variant: "destructive" }),
  });
  if (!data) return <Card>Loading…</Card>;
  if (!data.length) return <Empty title="No challenges right now" body="When a challenge opens, it shows up here." />;
  return (
    <div style={{ display: "grid", gap: 10 }}>
      {data.map((ch) => (
        <Card key={ch.id} accent={ch.joined ? accent : undefined}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
            <div style={{ fontWeight: 700, color: C.t1, fontSize: 16 }}>{ch.name}</div>
            <Pill>{ch.ended ? "Ended" : `Ends ${new Date(ch.endsAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`}</Pill>
          </div>
          <div style={{ fontSize: 13, color: C.t2, marginTop: 4 }}>{ch.kind === "drops" ? `Complete ${ch.target} of their sessions` : `Finish ${ch.target} workouts`} · {ch.members} joined</div>
          {ch.joined ? (
            <div style={{ marginTop: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, color: C.t2, marginBottom: 6 }}><span>Your progress</span><span>{ch.myProgress} / {ch.target}</span></div>
              <Bar pct={(ch.myProgress / ch.target) * 100} color={accent} />
            </div>
          ) : !ch.ended && <Btn small primary onClick={() => join.mutate(ch.id)} style={{ marginTop: 12 }}>Join challenge</Btn>}
          {ch.top.length > 0 && (
            <div style={{ marginTop: 12 }}>
              {ch.top.slice(0, 5).map((p: any) => (
                <div key={p.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "6px 0", fontSize: 13 }}>
                  <span style={{ width: 18, color: C.t3 }}>{p.rank}</span><span style={{ flex: 1, color: C.t1 }}>{p.isMe ? "You" : p.name}</span><span style={{ color: C.t2 }}>{p.value}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}

/** Small Today-screen card: channels you follow and whether you've trained with them today. */
export function TrainWithTodayCard() {
  const { data } = useQuery<Array<{ slug: string; displayName: string; fanClubName: string | null; accentHex: string | null; avatarUrl: string | null; liveNow: { title: string } | null; todayDrop: { id: number; title: string } | null; doneToday: boolean }>>({ queryKey: ["/api/train-with/following"], refetchInterval: 60_000 });
  if (!data?.length) return null;
  return (
    <div style={{ display: "grid", gap: 8 }} data-testid="card-train-with-today">
      {data.map((f) => (
        <Link key={f.slug} href={`/with/${f.slug}`} style={{ textDecoration: "none" }}>
          <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 14, padding: "16px 16px 16px 16px", borderRadius: 20, overflow: "hidden", border: `1px solid ${f.liveNow ? "rgba(229,72,77,.5)" : C.seam}`, background: C.ink2, cursor: "pointer" }}>
            <img src={photoFor(f.slug)} alt="" style={{ position: "absolute", inset: "0 0 0 40%", width: "60%", height: "100%", objectFit: "cover", opacity: 0.35, filter: "saturate(.6)", maskImage: "linear-gradient(90deg, transparent, #000 70%)", WebkitMaskImage: "linear-gradient(90deg, transparent, #000 70%)" }} />
            <span style={{ position: "relative" }}><LiveAvatar name={f.displayName} src={f.avatarUrl} size={50} live={!!f.liveNow} /></span>
            <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 12.5, color: C.t2 }}>Train with {f.displayName}</div>
              <div style={{ fontSize: 15.5, fontWeight: 700, color: C.t1, marginTop: 3 }}>
                {f.liveNow ? "Training now. Join in" : f.todayDrop ? (f.doneToday ? `Done: ${f.todayDrop.title}` : `New today: ${f.todayDrop.title}`) : "No session posted today"}
              </div>
            </div>
            <span aria-hidden="true" style={{ position: "relative", color: C.t2, fontSize: 20 }}>›</span>
          </div>
        </Link>
      ))}
    </div>
  );
}

/** /with/:slug for signed-out visitors: what a creator's shared link opens. */
export function PublicChannel() {
  // Rendered outside <Route> for signed-out visitors, so read the path directly.
  const [loc] = useLocation();
  const slug = decodeURIComponent(loc.split("/")[2] || "");
  const { data, isLoading, error } = useQuery<any>({
    queryKey: [`/api/public/train-with/${slug}`],
    queryFn: async () => { const r = await fetch(`/api/public/train-with/${slug}`); if (!r.ok) throw new Error(`${r.status}: ${await r.text()}`); return r.json(); },
    refetchInterval: 30_000,
  });
  if (isLoading) return <div style={{ minHeight: "100dvh", background: C.ink }}><Page><Card>Loading…</Card></Page></div>;
  if (error || !data) return <div style={{ minHeight: "100dvh", background: C.ink }}><Page><Empty title="Channel not found" body="This link may have changed." action={<Btn onClick={() => (window.location.href = "/discover")}>Browse creators</Btn>} /></Page></div>;
  const c = data.channel as ChannelCard;
  const accent = accentOf(c);
  const club = c.fanClubName || `${c.displayName.split(" ")[0]}'s crew`;
  const join = () => signUpThen(`/with/${slug}?join=1`);
  return (
    <div data-testid="page-public-channel" style={{ minHeight: "100dvh", background: C.ink }}>
      <ChannelHero c={c} live={!!data.liveNow} liveTitle={data.liveNow?.title} followers={Number(data.followers)} club={club} tall />
      <Page>
        <section style={{ display: "grid", gap: 14 }}>
          <h2 style={displayType(26)}>{data.liveNow ? `${c.displayName.split(" ")[0]} is training right now` : `Join ${club}`}</h2>
          <dl style={{ margin: 0, display: "grid" }}>
            {([["Sessions", "Every workout they log, the same day, with weights scaled to your strength."], ["Live", "Train along in real time whenever they're training."], ...(data.hasMealPlan ? [["Meals", "Their meal plan, sized to your own calorie target."]] : []), ["Board", "Challenges and a daily board with everyone training."]] as [string, string][]).map(([k, v]) => (
              <div key={k} style={{ display: "grid", gridTemplateColumns: "92px 1fr", gap: 14, padding: "12px 0", borderTop: `1px solid ${C.seam}` }}>
                <dt style={{ fontSize: 12.5, fontWeight: 600, color: "var(--volt)" }}>{k}</dt>
                <dd style={{ margin: 0, fontSize: 14.5, color: C.t1, lineHeight: 1.45 }}>{v}</dd>
              </div>
            ))}
          </dl>
          <Btn primary onClick={join} style={{ width: "100%" }} testId="button-public-join">
            {data.paid ? `Sign up and join, ${formatCents(c.priceCents)} a month` : "Sign up and join"}
          </Btn>
          <div style={{ fontSize: 13, color: C.t3, textAlign: "center" }}>Already have an account? <a href="/login-choice" onClick={(e) => { e.preventDefault(); join(); }} style={{ color: C.t1 }}>Sign in</a></div>
        </section>
        {data.drops?.length > 0 && (
          <section style={{ display: "grid", marginTop: 8 }}>
            <h2 style={{ ...displayType(20), marginBottom: 10 }}>Recent sessions</h2>
            {data.drops.map((d: any) => (
              <div key={d.id} style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 12, padding: "14px 0", borderTop: `1px solid ${C.seam}` }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 15.5, color: C.t1 }}>{d.title}</div>
                  <div style={{ ...serifLine(14), marginTop: 3 }}>{d.exerciseNames.join(", ")}{d.exerciseCount > 3 ? ` and ${d.exerciseCount - 3} more` : ""}</div>
                </div>
                <span style={{ fontSize: 12.5, color: C.t3, whiteSpace: "nowrap" }}>{timeAgo(d.publishedAt)}</span>
              </div>
            ))}
          </section>
        )}
        {c.bio && <Card><Kicker>About</Kicker><p style={{ margin: "8px 0 0", fontSize: 14, color: C.t2, lineHeight: 1.6, whiteSpace: "pre-line" }}>{c.bio}</p></Card>}
        <Btn onClick={() => (window.location.href = "/discover")}>See everyone on Aithōs</Btn>
      </Page>
    </div>
  );
}

/** Full-bleed photo header shared by the member and public channel pages. */
function ChannelHero({ c, live, liveTitle, followers, club, onLive, extra, tall }: {
  c: ChannelCard; live: boolean; liveTitle?: string; followers: number; club: string; onLive?: () => void; extra?: React.ReactNode; tall?: boolean;
}) {
  return (
    <div style={{ position: "relative", minHeight: tall ? 440 : 380, display: "flex", alignItems: "flex-end", overflow: "hidden", background: C.ink }}>
      <img src={photoFor(c.slug, c.heroUrl)} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 30%", filter: "saturate(.7) contrast(1.05)" }} />
      <span style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, rgba(7,7,10,.15) 0%, rgba(7,7,10,.35) 45%, ${C.ink} 98%)` }} />
      <div style={{ position: "relative", maxWidth: 640, width: "100%", margin: "0 auto", padding: "80px 16px 22px", display: "grid", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <LiveAvatar name={c.displayName} src={c.avatarUrl} size={58} live={live} onClick={onLive} />
          <span style={{ ...serifLine(16), color: "rgba(243,241,236,.85)" }}>{live ? (liveTitle && liveTitle !== "Training now" ? `training ${liveTitle} now` : "training right now") : "train with"}</span>
        </div>
        <h1 style={{ ...displayType(50), color: "#F3F1EC" }}>{c.displayName}</h1>
        {c.tagline && <p style={{ margin: 0, color: "rgba(243,241,236,.8)", fontSize: 15, lineHeight: 1.5, maxWidth: 520 }}>{c.tagline}</p>}
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 13, color: "rgba(243,241,236,.65)" }}>
          <span><b style={{ color: "#F3F1EC" }}>{followers.toLocaleString()}</b> in {club}</span>
          {extra}
        </div>
      </div>
    </div>
  );
}

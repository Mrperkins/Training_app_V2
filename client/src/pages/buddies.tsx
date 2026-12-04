// Battle buddies: up to five people who can see that you trained (and, if
// you allow it, what you lifted). Scored each week on your OWN plan so any
// two people can compete fairly. Server: server/train-with.ts.
import { useEffect, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation, useParams } from "wouter";
import { C, tint } from "@/lib/volt";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useUnits } from "@/hooks/use-units";
import { Page, Kicker, Title, Card, Btn, Pill, Avatar, Bar, Toggle, Empty, inputStyle, timeAgo } from "@/components/community-ui";

interface Week { sessions: number; planned: number; completion: number; prs: number; score: number }
interface Session { id: number; title: string; at: string; durationMin: number | null; sets: number; endedEarly: boolean; volume: number | null; topSet: { exercise: string | null; weight: number; reps: number } | null }
interface Buddy {
  pairId: number; id: string; name: string; username: string | null; avatar: string | null; sharesLifts: boolean;
  lastSession: Session | null; trainedToday: boolean; week: Week; streakWeeks: number; canNudge: boolean; leader: "you" | "them" | "tie";
}
interface Pending { pairId: number; incoming: boolean; id: string; name: string; username: string | null; avatar: string | null }
interface BuddiesData { me: { shareLifts: boolean; week: Week }; buddies: Buddy[]; incoming: Pending[]; outgoing: Pending[]; max: number }

const KEY = ["/api/buddies"];

async function call(method: string, url: string, body?: unknown) {
  const r = await apiRequest(method, url, body);
  return r.json().catch(() => ({}));
}
function errText(e: unknown) {
  const m = (e as Error)?.message ?? "";
  try { return JSON.parse(m.replace(/^\d+:\s*/, "")).message ?? m; } catch { return m.replace(/^\d+:\s*/, ""); }
}

export default function BuddiesPage() {
  const { toast } = useToast();
  const { data, isLoading, error, refetch } = useQuery<BuddiesData>({ queryKey: KEY });
  const [username, setUsername] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: KEY });

  const request = useMutation({
    mutationFn: () => call("POST", "/api/buddies/request", { username: username.trim() }),
    onSuccess: (r: any) => { setUsername(""); refresh(); toast({ title: r.status === "active" ? "You're battle buddies now" : "Request sent" }); },
    onError: (e) => toast({ title: "Couldn't add them", description: errText(e), variant: "destructive" }),
  });
  const accept = useMutation({ mutationFn: (id: number) => call("POST", `/api/buddies/${id}/accept`), onSuccess: () => { refresh(); toast({ title: "Buddy added" }); }, onError: (e) => toast({ title: "Couldn't accept", description: errText(e), variant: "destructive" }) });
  const remove = useMutation({ mutationFn: (id: number) => call("DELETE", `/api/buddies/${id}`), onSuccess: refresh });
  const nudge = useMutation({
    mutationFn: (id: number) => call("POST", `/api/buddies/${id}/nudge`),
    onSuccess: () => { refresh(); toast({ title: "Nudge sent", description: "They'll get a notification." }); try { navigator.vibrate?.(10); } catch { /* optional */ } },
    onError: (e) => toast({ title: "Couldn't nudge", description: errText(e), variant: "destructive" }),
  });
  const share = useMutation({ mutationFn: (v: boolean) => call("PATCH", "/api/buddies/me", { shareLifts: v }), onSuccess: refresh });
  const invite = useMutation({
    mutationFn: () => call("POST", "/api/buddies/invite"),
    onSuccess: async (r: any) => {
      try { await navigator.clipboard.writeText(r.url); toast({ title: "Invite link copied", description: "Send it to your friend. It works for 14 days." }); }
      catch { toast({ title: "Your invite link", description: r.url }); }
    },
  });

  if (isLoading) return <Page><Card>Loading your buddies…</Card></Page>;
  if (error || !data) return <Page><Empty title="Buddies didn't load" body={errText(error) || "Something went wrong."} action={<Btn onClick={() => refetch()}>Try again</Btn>} /></Page>;

  const full = data.buddies.length >= data.max;
  return (
    <Page testId="page-buddies">
      <Kicker>Battle buddies</Kicker>
      <Title sub="Your buddies see when you train and how your week is going. Scores count your own plan, so anyone can win.">Keep each other honest.</Title>

      <Card accent="var(--volt)" testId="card-my-week">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <Kicker>Your week</Kicker>
          <span style={{ fontSize: 12, color: C.t3 }}>{data.me.week.sessions >= data.me.week.planned ? `${data.me.week.sessions} sessions, plan done` : `${data.me.week.sessions} of ${data.me.week.planned} sessions`}{data.me.week.prs ? `, ${data.me.week.prs} PR${data.me.week.prs === 1 ? "" : "s"}` : ""}</span>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 12, marginTop: 10 }}>
          <span style={{ fontSize: 44, fontWeight: 800, lineHeight: 0.9, letterSpacing: "-0.03em", color: C.t1 }} data-testid="text-my-score">{data.me.week.score}</span>
          <span style={{ fontSize: 12.5, color: C.t2, paddingBottom: 4 }}>points this week</span>
        </div>
        <div style={{ marginTop: 12 }}><Bar pct={data.me.week.completion} /></div>
      </Card>

      {data.incoming.length > 0 && (
        <Card testId="card-incoming">
          <Kicker>Requests</Kicker>
          {data.incoming.map((p) => (
            <div key={p.pairId} style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 12 }}>
              <Avatar name={p.name} src={p.avatar} />
              <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontWeight: 600, color: C.t1 }}>{p.name}</div>{p.username && <div style={{ fontSize: 12, color: C.t3 }}>@{p.username}</div>}</div>
              <Btn small onClick={() => remove.mutate(p.pairId)}>Decline</Btn>
              <Btn small primary onClick={() => accept.mutate(p.pairId)} testId={`button-accept-${p.pairId}`}>Accept</Btn>
            </div>
          ))}
        </Card>
      )}

      {data.buddies.length === 0 ? (
        <Empty title="No buddies yet" body="Add a friend by username or send them an invite link. You can have up to five." />
      ) : (
        data.buddies.map((b) => (
          <Card key={b.pairId} testId={`card-buddy-${b.pairId}`}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <Avatar name={b.name} src={b.avatar} size={46} ring={b.trainedToday ? C.emerald : undefined} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 650, fontSize: 16, color: C.t1 }}>{b.name}</div>
                <div style={{ fontSize: 12.5, color: b.trainedToday ? C.emerald : C.t3, marginTop: 2 }}>
                  {b.trainedToday ? "Trained today" : b.lastSession ? `Last trained ${timeAgo(b.lastSession.at)}` : "Hasn't logged a session yet"}
                </div>
              </div>
              {b.streakWeeks > 0 && <Pill color={C.amber}>{b.streakWeeks}-week streak</Pill>}
            </div>

            {b.lastSession && <LastSession s={b.lastSession} sharesLifts={b.sharesLifts} />}

            <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", gap: 10, alignItems: "center", marginTop: 14 }} data-testid={`h2h-${b.pairId}`}>
              <ScoreSide label="You" score={data.me.week.score} pct={data.me.week.completion} lead={b.leader === "you"} />
              <span style={{ fontSize: 11, color: C.t4, fontWeight: 700 }}>VS</span>
              <ScoreSide label={b.name.split(" ")[0]} score={b.week.score} pct={b.week.completion} lead={b.leader === "them"} right />
            </div>

            <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
              <Btn small primary disabled={!b.canNudge || nudge.isPending} onClick={() => nudge.mutate(b.pairId)} testId={`button-nudge-${b.pairId}`}>
                {b.trainedToday ? "Trained today" : b.canNudge ? "Nudge" : "Nudged"}
              </Btn>
              <Btn small onClick={() => setOpen(open === b.pairId ? null : b.pairId)}>{open === b.pairId ? "Hide history" : "Their sessions"}</Btn>
              <Btn small onClick={() => remove.mutate(b.pairId)} style={{ marginLeft: "auto", color: C.t3 }}>Remove</Btn>
            </div>
            {open === b.pairId && <History pairId={b.pairId} />}
          </Card>
        ))
      )}

      <Card testId="card-add-buddy">
        <Kicker>Add a buddy</Kicker>
        <form onSubmit={(e) => { e.preventDefault(); if (username.trim()) request.mutate(); }} style={{ display: "flex", gap: 8, marginTop: 10 }}>
          <label style={{ flex: 1 }}>
            <span style={{ position: "absolute", left: -9999 }}>Username</span>
            <input id="buddy-username" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="@username" style={inputStyle} disabled={full} data-testid="input-buddy-username" />
          </label>
          <Btn type="submit" primary disabled={full || !username.trim() || request.isPending}>Add</Btn>
        </form>
        <div style={{ display: "flex", gap: 8, marginTop: 10, alignItems: "center", flexWrap: "wrap" }}>
          <Btn small onClick={() => invite.mutate()} disabled={full} testId="button-invite-buddy">Copy invite link</Btn>
          <span style={{ fontSize: 12, color: C.t3 }}>{full ? `You have the maximum of ${data.max}.` : `${data.buddies.length} of ${data.max} buddies`}</span>
        </div>
        {data.outgoing.length > 0 && <div style={{ fontSize: 12.5, color: C.t3, marginTop: 10 }}>Waiting on: {data.outgoing.map((o) => o.name).join(", ")}</div>}
      </Card>

      <Card>
        <Toggle checked={data.me.shareLifts} onChange={(v) => share.mutate(v)} testId="toggle-share-lifts"
          label="Show my lift numbers" hint="When off, buddies see that you trained and for how long, but not weights or volume. Body weight is never shared." />
      </Card>
    </Page>
  );
}

function ScoreSide({ label, score, pct, lead, right }: { label: string; score: number; pct: number; lead: boolean; right?: boolean }) {
  return (
    <div style={{ textAlign: right ? "right" : "left", display: "grid", gap: 6 }}>
      <div style={{ fontSize: 12, color: C.t3 }}>{label}{lead ? " · leading" : ""}</div>
      <div style={{ fontSize: 26, fontWeight: 800, color: lead ? C.t1 : C.t2, letterSpacing: "-0.02em" }}>{score}</div>
      <div style={{ transform: right ? "scaleX(-1)" : undefined }}><Bar pct={pct} color={lead ? C.volt : C.t4} /></div>
    </div>
  );
}

function LastSession({ s, sharesLifts }: { s: Session; sharesLifts: boolean }) {
  const { formatWeight } = useUnits();
  return (
    <div style={{ marginTop: 12, padding: 12, borderRadius: 12, background: C.ink, border: `1px solid ${C.seam}`, display: "grid", gap: 4 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
        <span style={{ fontWeight: 600, color: C.t1, fontSize: 14 }}>{s.title}</span>
        <span style={{ fontSize: 12, color: C.t3 }}>{s.durationMin ? `${s.durationMin} min` : ""}{s.endedEarly ? " · ended early" : ""}</span>
      </div>
      <div style={{ fontSize: 12.5, color: C.t2 }}>
        {sharesLifts && s.topSet ? `Top set: ${s.topSet.exercise ?? "lift"} ${formatWeight(s.topSet.weight)} × ${s.topSet.reps}` : `${s.sets} sets completed`}
        {sharesLifts && s.volume ? ` · ${formatWeight(s.volume, { decimals: 0 })} total` : ""}
      </div>
    </div>
  );
}

function History({ pairId }: { pairId: number }) {
  const { data, isLoading } = useQuery<Session[]>({ queryKey: [`/api/buddies/${pairId}/sessions`] });
  const { formatWeight } = useUnits();
  if (isLoading) return <div style={{ fontSize: 13, color: C.t3, marginTop: 12 }}>Loading…</div>;
  if (!data?.length) return <div style={{ fontSize: 13, color: C.t3, marginTop: 12 }}>No sessions yet.</div>;
  return (
    <div style={{ marginTop: 12, display: "grid" }}>
      {data.map((s) => (
        <div key={s.id} style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, padding: "10px 0", borderTop: `1px solid ${tint("var(--t1)", 6)}` }}>
          <div>
            <div style={{ fontSize: 13.5, color: C.t1 }}>{s.title}</div>
            <div style={{ fontSize: 12, color: C.t3 }}>{timeAgo(s.at)}{s.durationMin ? ` · ${s.durationMin} min` : ""}</div>
          </div>
          <div style={{ fontSize: 12.5, color: C.t2, textAlign: "right" }}>{s.topSet ? `${formatWeight(s.topSet.weight)} × ${s.topSet.reps}` : `${s.sets} sets`}</div>
        </div>
      ))}
    </div>
  );
}

/** /buddies/join/:token — accepting an invite link. */
export function BuddyJoin() {
  const params = useParams<{ token: string }>();
  const [, setLocation] = useLocation();
  const [state, setState] = useState<{ status: "pending" | "ok" | "error"; message: string }>({ status: "pending", message: "" });
  useEffect(() => {
    fetch(`/api/buddies/join/${params.token}`, { method: "POST", credentials: "include" })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) setState({ status: "error", message: j.message || "This invite didn't work." });
        else { setState({ status: "ok", message: `You and ${j.inviter?.name ?? "your friend"} are battle buddies.` }); queryClient.invalidateQueries({ queryKey: KEY }); }
      })
      .catch(() => setState({ status: "error", message: "Something went wrong. Try the link again." }));
  }, [params.token]);
  return (
    <Page testId="page-buddy-join">
      <Kicker>Battle buddies</Kicker>
      <Title sub={state.status === "pending" ? "Connecting you…" : state.message}>{state.status === "error" ? "Invite didn't work" : "You're in."}</Title>
      <div><Btn primary onClick={() => setLocation("/buddies")}>Go to your buddies</Btn></div>
    </Page>
  );
}

/** Today-screen strip: your buddies, ringed green once they've trained today. */
export function BuddiesTodayStrip() {
  const { data } = useQuery<BuddiesData>({ queryKey: KEY });
  const [, setLocation] = useLocation();
  // The strip sits on Today: a malformed payload must hide it, not take the whole screen down.
  if (!Array.isArray(data?.buddies) || data.buddies.length === 0) return null;
  const trained = data.buddies.filter((b) => b.trainedToday).length;
  return (
    <button onClick={() => setLocation("/buddies")} data-testid="strip-buddies-today" style={{
      display: "flex", alignItems: "center", gap: 12, width: "100%", padding: 14, borderRadius: 16, border: `1px solid ${C.seam}`,
      background: C.ink2, cursor: "pointer", textAlign: "left",
    }}>
      <div style={{ display: "flex" }}>
        {data.buddies.slice(0, 5).map((b, i) => (
          <div key={b.pairId} style={{ marginLeft: i ? -10 : 0 }}><Avatar name={b.name} src={b.avatar} size={34} ring={b.trainedToday ? C.emerald : C.ink} /></div>
        ))}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <Kicker>Battle buddies</Kicker>
        <div style={{ fontSize: 14, fontWeight: 600, color: C.t1, marginTop: 3 }}>
          {trained === 0 ? "No one has trained yet today" : trained === data.buddies.length ? "Everyone has trained today" : `${trained} of ${data.buddies.length} trained today`}
        </div>
      </div>
      <span aria-hidden="true" style={{ color: C.t3, fontSize: 18 }}>›</span>
    </button>
  );
}

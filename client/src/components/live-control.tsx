// Live training for Train With creators. The creator's workout screen shows
// a bar to go live / end live (auto-live starts it on its own); fans see a
// live card on the channel that updates as sets are logged and can train
// along with the same planned workout. Server: server/train-with.ts.
import { useEffect, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { C, tint } from "@/lib/volt";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useUnits } from "@/hooks/use-units";

const LIVE_RED = "#E5484D";

export function LiveDot({ size = 8 }: { size?: number }) {
  return (
    <span aria-hidden="true" style={{ position: "relative", width: size, height: size, display: "inline-block", flexShrink: 0 }}>
      <span style={{ position: "absolute", inset: 0, borderRadius: "50%", background: LIVE_RED }} />
      <span className="aithos-live-ping" style={{ position: "absolute", inset: 0, borderRadius: "50%", background: LIVE_RED }} />
      <style>{`@keyframes aithosLivePing{0%{transform:scale(1);opacity:.7}100%{transform:scale(2.6);opacity:0}}
        .aithos-live-ping{animation:aithosLivePing 1.6s cubic-bezier(0,0,.2,1) infinite}
        @media (prefers-reduced-motion: reduce){.aithos-live-ping{animation:none}}`}</style>
    </span>
  );
}

export function LivePill({ label = "LIVE" }: { label?: string }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "3px 9px", borderRadius: 999, background: tint(LIVE_RED, 16), border: `1px solid ${tint(LIVE_RED, 45)}`, color: LIVE_RED, fontSize: 11, fontWeight: 800, letterSpacing: "0.08em", whiteSpace: "nowrap" }}>
      <LiveDot size={6} />{label}
    </span>
  );
}

function elapsed(since: string | Date): string {
  const s = Math.max(0, Math.floor((Date.now() - new Date(since).getTime()) / 1000));
  const m = Math.floor(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
}
function useTick(ms: number) {
  const [, set] = useState(0);
  useEffect(() => { const t = setInterval(() => set((x) => x + 1), ms); return () => clearInterval(t); }, [ms]);
}
function errText(e: unknown) {
  const m = (e as Error)?.message ?? "";
  try { return JSON.parse(m.replace(/^\d+:\s*/, "")).message ?? m; } catch { return m.replace(/^\d+:\s*/, ""); }
}

/** On the creator's workout screen: Go live / LIVE · N training along · End. */
export function CreatorLiveBar() {
  const { toast } = useToast();
  useTick(30_000);
  const { data } = useQuery<{ creator: boolean; slug?: string; autoLive?: boolean; live: null | { id: number; startedAt: string; trainingAlong: number } }>({
    queryKey: ["/api/creators/me/live"], refetchInterval: 20_000,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["/api/creators/me/live"] });
  const start = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/creators/me/live/start")).json(),
    onSuccess: () => { refresh(); toast({ title: "You're live", description: "Your members were notified." }); try { navigator.vibrate?.(15); } catch { /* optional */ } },
    onError: (e) => toast({ title: "Couldn't go live", description: errText(e), variant: "destructive" }),
  });
  const end = useMutation({ mutationFn: async () => (await apiRequest("POST", "/api/creators/me/live/end")).json(), onSuccess: refresh });
  if (!data?.creator) return null;
  const live = data.live;
  return (
    <div data-testid="bar-creator-live" style={{
      margin: "12px 16px 0", padding: "10px 12px", borderRadius: 14, display: "flex", alignItems: "center", gap: 10,
      background: live ? tint(LIVE_RED, 10) : C.ink2, border: `1px solid ${live ? tint(LIVE_RED, 40) : C.seam}`,
    }}>
      {live ? <LivePill /> : <span style={{ fontSize: 12, color: C.t3, fontWeight: 600 }}>Your channel</span>}
      <span style={{ flex: 1, fontSize: 13, color: C.t2, minWidth: 0 }}>
        {live ? `${elapsed(live.startedAt)} · ${live.trainingAlong} training along` : data.autoLive ? "You go live when you start a workout." : "Members aren't watching yet."}
      </span>
      {live ? (
        <button onClick={() => end.mutate()} disabled={end.isPending} data-testid="button-end-live" style={{ minHeight: 36, padding: "0 12px", borderRadius: 10, border: `1px solid ${C.seamB}`, background: "transparent", color: C.t1, fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}>End live</button>
      ) : (
        <button onClick={() => start.mutate()} disabled={start.isPending} data-testid="button-go-live-now" style={{ minHeight: 36, padding: "0 14px", borderRadius: 10, border: "none", background: LIVE_RED, color: "#fff", fontSize: 12.5, fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#fff" }} />Go live
        </button>
      )}
    </div>
  );
}

interface LiveFeed {
  id: number; title: string; startedAt: string; locked?: boolean; source?: string; current?: string | null;
  exercisesSoFar?: Array<{ exerciseId: number; name: string; sets: Array<{ reps: number; weight: number | null }> }>;
  planned?: string[]; trainingAlong?: number; canTrainAlong?: boolean; joined?: boolean; completed?: boolean;
}

/** On a channel page: the creator's live session, updating every few seconds. */
export function ChannelLiveCard({ slug, name }: { slug: string; name: string }) {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const { formatWeight } = useUnits();
  useTick(30_000);
  const { data } = useQuery<LiveFeed | null>({ queryKey: [`/api/train-with/${slug}/live`], refetchInterval: 8_000 });
  const join = useMutation({
    mutationFn: async () => (await apiRequest("POST", `/api/train-with/${slug}/live/join`)).json(),
    onSuccess: (r: any) => setLocation(`/workout?up=${r.userProgramId}&pw=${r.programWorkoutId}&with=${encodeURIComponent(slug)}&live=${r.liveId}`),
    onError: (e) => toast({ title: "Couldn't join", description: errText(e), variant: "destructive" }),
  });
  if (!data) return null;
  const first = name.split(" ")[0];
  return (
    <div data-testid="card-channel-live" style={{ borderRadius: 18, padding: 16, border: `1px solid ${tint(LIVE_RED, 45)}`, background: `linear-gradient(160deg, ${tint(LIVE_RED, 12)}, ${C.ink2} 60%)` }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, justifyContent: "space-between" }}>
        <LivePill label="LIVE NOW" />
        <span style={{ fontSize: 12, color: C.t3 }}>{elapsed(data.startedAt)}{data.trainingAlong ? ` · ${data.trainingAlong} training along` : ""}</span>
      </div>
      <div style={{ fontSize: 22, fontWeight: 800, color: C.t1, marginTop: 10, letterSpacing: "-0.01em" }}>{first} is training: {data.title}</div>
      {data.locked ? (
        <div style={{ fontSize: 13.5, color: C.t2, marginTop: 6 }}>Join the channel to watch every set and train along.</div>
      ) : (
        <>
          {data.current && <div style={{ fontSize: 13.5, color: C.t2, marginTop: 6 }}>On now: <b style={{ color: C.t1 }}>{data.current}</b></div>}
          {!!data.exercisesSoFar?.length && (
            <div style={{ marginTop: 12 }}>
              {data.exercisesSoFar.map((e, i) => (
                <div key={e.exerciseId} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "9px 0", borderTop: `1px solid ${C.seam}` }}>
                  <span style={{ fontSize: 13.5, color: i === data.exercisesSoFar!.length - 1 ? C.t1 : C.t2, fontWeight: i === data.exercisesSoFar!.length - 1 ? 600 : 400 }}>{e.name}</span>
                  <span style={{ fontSize: 12.5, color: C.t2, textAlign: "right" }}>
                    {e.sets.map((s) => (s.weight != null ? `${formatWeight(s.weight, { suffix: false })}×${s.reps}` : `${s.reps}`)).join(" · ")}
                  </span>
                </div>
              ))}
            </div>
          )}
          {!data.exercisesSoFar?.length && !!data.planned?.length && (
            <div style={{ fontSize: 12.5, color: C.t3, marginTop: 8 }}>Today: {data.planned.join(" · ")}</div>
          )}
          {data.canTrainAlong ? (
            <button onClick={() => join.mutate()} disabled={join.isPending || data.completed} data-testid="button-train-along" style={{
              width: "100%", minHeight: 48, marginTop: 14, borderRadius: 12, border: "none", background: LIVE_RED, color: "#fff", fontWeight: 700, fontSize: 14, cursor: "pointer",
            }}>{data.completed ? "You trained along" : data.joined ? "Back to your workout" : `Train along with ${first}`}</button>
          ) : (
            <div style={{ fontSize: 12.5, color: C.t3, marginTop: 10 }}>The full session posts here when {first} finishes.</div>
          )}
        </>
      )}
    </div>
  );
}

/** On a fan's workout screen while training along: what the creator is on now. */
export function FanLiveStrip({ slug }: { slug: string }) {
  const { data } = useQuery<LiveFeed | null>({ queryKey: [`/api/train-with/${slug}/live`], refetchInterval: 10_000 });
  if (!data || data.locked) return null;
  return (
    <div data-testid="strip-fan-live" style={{ margin: "12px 16px 0", padding: "10px 12px", borderRadius: 14, display: "flex", alignItems: "center", gap: 10, background: tint(LIVE_RED, 10), border: `1px solid ${tint(LIVE_RED, 40)}` }}>
      <LivePill />
      <span style={{ flex: 1, fontSize: 13, color: C.t2, minWidth: 0 }}>
        Training along{data.current ? <> · they're on <b style={{ color: C.t1 }}>{data.current}</b></> : ""}{data.trainingAlong ? ` · ${data.trainingAlong} with you` : ""}
      </span>
    </div>
  );
}

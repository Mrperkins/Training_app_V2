// Creator studio: set up a Train With channel, get paid, publish sessions,
// write the meal plan and run challenges. Server: server/train-with.ts.
import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { C } from "@/lib/volt";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { ADDON_MIN_CENTS, ADDON_MAX_CENTS, ADDON_DEFAULT_CENTS, addonSplit, formatCents, normalizeSlug } from "@shared/train-with";
import { Page, Kicker, Title, Card, Btn, Pill, Toggle, Field, Empty, inputStyle, timeAgo } from "@/components/community-ui";
import { LivePill } from "@/components/live-control";

interface StudioData {
  channel: null | {
    id: number; slug: string; displayName: string; fanClubName: string | null; tagline: string | null; bio: string | null;
    avatarUrl: string | null; heroUrl: string | null; accentHex: string | null; status: string; priceCents: number; showWeights: boolean;
    autoPublish: boolean; autoLive: boolean; programId: number | null; programName: string | null; chargesEnabled: boolean; hasPayoutAccount: boolean;
  };
  billingConfigured: boolean;
  live?: null | { id: number; title: string; startedAt: string; trainingAlong?: number; current?: string | null };
  missing?: string[];
  stats?: { followers: number; paying: number; creatorCentsPerFan: number; estMonthlyCents: number; feePercent: number };
  drops?: Array<{ id: number; title: string; note: string | null; publishedAt: string; exercises: number; completions: number }>;
  mealPlan?: { dayCalories: number; days: any[]; note: string | null } | null;
  challenges?: Array<{ id: number; name: string; kind: string; target: number; startsAt: string; endsAt: string }>;
}
const KEY = ["/api/creators/me"];
function errText(e: unknown) {
  const m = (e as Error)?.message ?? "";
  try { return JSON.parse(m.replace(/^\d+:\s*/, "")).message ?? m; } catch { return m.replace(/^\d+:\s*/, ""); }
}

export default function CreatorStudio() {
  const { data, isLoading, error, refetch } = useQuery<StudioData>({ queryKey: KEY });
  const { toast } = useToast();
  const refresh = () => queryClient.invalidateQueries({ queryKey: KEY });

  // Back from Stripe onboarding: refresh payout status once.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("payouts") === "done") {
      apiRequest("POST", "/api/creators/me/payouts/refresh").then(refresh).catch(() => {});
    }
  }, []);

  if (isLoading) return <Page><Card>Loading your studio…</Card></Page>;
  if (error || !data) return <Page><Empty title="Studio didn't load" body={errText(error) || "Try again."} action={<Btn onClick={() => refetch()}>Try again</Btn>} /></Page>;

  return (
    <Page testId="page-creator-studio">
      <Kicker>Creator studio</Kicker>
      <Title sub="Fans pay a monthly add-on to train with you. You keep 70% of every payment; Aithōs keeps 30% and covers card fees. Fans who join through your channel also earn you referral commission on their main plan.">
        {data.channel ? data.channel.displayName : "Start your channel"}
      </Title>
      <ChannelForm data={data} onSaved={refresh} />
      {data.channel && (
        <>
          <GoLive data={data} onChange={refresh} toast={toast} />
          {data.channel.status === "live" && <LiveNow data={data} onChange={refresh} />}
          <Stats data={data} />
          <Publish onChange={refresh} />
          <Drops data={data} onChange={refresh} />
          <MealPlanEditor data={data} onChange={refresh} />
          <ChallengeEditor data={data} onChange={refresh} />
        </>
      )}
    </Page>
  );
}

function ChannelForm({ data, onSaved }: { data: StudioData; onSaved: () => void }) {
  const ch = data.channel;
  const { toast } = useToast();
  const { data: programs } = useQuery<Array<{ id: number; name: string; daysPerWeek: number; totalWeeks: number }>>({ queryKey: ["/api/programs"] });
  const [f, setF] = useState(() => ({
    displayName: ch?.displayName ?? "", slug: ch?.slug ?? "", fanClubName: ch?.fanClubName ?? "", tagline: ch?.tagline ?? "",
    bio: ch?.bio ?? "", avatarUrl: ch?.avatarUrl ?? "", heroUrl: ch?.heroUrl ?? "", accentHex: ch?.accentHex ?? "#CDB27C",
    priceCents: ch?.priceCents ?? ADDON_DEFAULT_CENTS, showWeights: ch?.showWeights ?? false, autoPublish: ch?.autoPublish ?? true,
    autoLive: ch?.autoLive ?? true,
    programId: ch?.programId ?? null as number | null,
  }));
  const set = (k: keyof typeof f) => (v: any) => setF((x) => ({ ...x, [k]: v }));
  const split = addonSplit(f.priceCents);
  const save = useMutation({
    mutationFn: async () => (await apiRequest("PUT", "/api/creators/me", {
      ...f, slug: normalizeSlug(f.slug || f.displayName), fanClubName: f.fanClubName || null, tagline: f.tagline || null, bio: f.bio || null,
      avatarUrl: f.avatarUrl || null, heroUrl: f.heroUrl || null, accentHex: /^#[0-9a-fA-F]{6}$/.test(f.accentHex) ? f.accentHex : null,
    })).json(),
    onSuccess: () => { onSaved(); toast({ title: "Channel saved" }); },
    onError: (e) => toast({ title: "Couldn't save", description: errText(e), variant: "destructive" }),
  });
  return (
    <Card testId="card-channel-form">
      <Kicker>Your channel</Kicker>
      <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} style={{ display: "grid", gap: 14, marginTop: 12 }}>
        <Field label="Channel name"><input id="ch-name" value={f.displayName} onChange={(e) => set("displayName")(e.target.value)} placeholder="Your name or brand" style={inputStyle} required data-testid="input-channel-name" /></Field>
        <Field label="Channel link" hint={`aithos.fit/with/${normalizeSlug(f.slug || f.displayName) || "your-name"}`}>
          <input id="ch-slug" value={f.slug} onChange={(e) => set("slug")(e.target.value)} placeholder="your-name" style={inputStyle} data-testid="input-channel-slug" />
        </Field>
        <Field label="What your members are called" hint="For example: Kim's Squad, Team Torres">
          <input id="ch-club" value={f.fanClubName} onChange={(e) => set("fanClubName")(e.target.value)} placeholder="Your crew" style={inputStyle} />
        </Field>
        <Field label="One-line pitch"><input id="ch-tagline" value={f.tagline} onChange={(e) => set("tagline")(e.target.value)} placeholder="Train the way I actually train." style={inputStyle} /></Field>
        <Field label="About"><textarea id="ch-bio" value={f.bio} onChange={(e) => set("bio")(e.target.value)} rows={3} style={{ ...inputStyle, resize: "vertical" }} /></Field>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <Field label="Profile photo URL"><input id="ch-avatar" value={f.avatarUrl} onChange={(e) => set("avatarUrl")(e.target.value)} placeholder="https://…" style={inputStyle} /></Field>
          <Field label="Cover photo URL"><input id="ch-hero" value={f.heroUrl} onChange={(e) => set("heroUrl")(e.target.value)} placeholder="https://…" style={inputStyle} /></Field>
        </div>
        <Field label="Brand colour">
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <input id="ch-accent" type="color" value={/^#[0-9a-fA-F]{6}$/.test(f.accentHex) ? f.accentHex : "#CDB27C"} onChange={(e) => set("accentHex")(e.target.value)} style={{ width: 52, height: 40, border: "none", background: "none" }} />
            <span style={{ fontSize: 13, color: C.t2 }}>{f.accentHex}</span>
          </div>
        </Field>
        <Field label={`Monthly price: ${formatCents(f.priceCents)}`} hint={`You get ${formatCents(split.creatorCents)} per member each month.`}>
          <input id="ch-price" type="range" min={ADDON_MIN_CENTS} max={ADDON_MAX_CENTS} step={100} value={f.priceCents} onChange={(e) => set("priceCents")(Number(e.target.value))} style={{ accentColor: "var(--volt)" }} data-testid="input-channel-price" />
        </Field>
        <Field label="Base program" hint="Members can run this on days you don't post a session. Needed to go live.">
          <select id="ch-program" value={f.programId ?? ""} onChange={(e) => set("programId")(e.target.value ? Number(e.target.value) : null)} style={inputStyle} data-testid="select-channel-program">
            <option value="">Choose a program</option>
            {(programs ?? []).map((p) => <option key={p.id} value={p.id}>{p.name} · {p.daysPerWeek}×/week</option>)}
          </select>
        </Field>
        <Toggle checked={f.showWeights} onChange={set("showWeights")} label="Show my actual weights" hint="Off: members see sets, reps and effort, with loads scaled to them. Your numbers stay private." />
        <Toggle checked={f.autoPublish} onChange={set("autoPublish")} label="Publish every session I finish" hint="Off: you choose which sessions to share below." />
        <Toggle checked={f.autoLive} onChange={set("autoLive")} testId="toggle-auto-live" label="Go live when I start a workout" hint="Members get a notification and can watch and train along. Off: use the Go live button on your workout screen or below." />
        <Btn type="submit" primary disabled={save.isPending || !f.displayName.trim()} testId="button-save-channel">{save.isPending ? "Saving…" : data.channel ? "Save changes" : "Create channel"}</Btn>
      </form>
    </Card>
  );
}

function GoLive({ data, onChange, toast }: { data: StudioData; onChange: () => void; toast: ReturnType<typeof useToast>["toast"] }) {
  const ch = data.channel!;
  const status = useMutation({
    mutationFn: async (s: "live" | "paused") => (await apiRequest("POST", "/api/creators/me/status", { status: s })).json(),
    onSuccess: (r: any) => { onChange(); toast({ title: r.status === "live" ? "Your channel is live" : "Channel paused" }); },
    onError: (e) => toast({ title: "Not yet", description: errText(e), variant: "destructive" }),
  });
  const payouts = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/creators/me/payouts")).json(),
    onSuccess: (r: any) => { if (r.url) window.location.href = r.url; },
    onError: (e) => toast({ title: "Couldn't open payout setup", description: errText(e), variant: "destructive" }),
  });
  const live = ch.status === "live";
  return (
    <Card accent={live ? "var(--emerald)" : undefined} testId="card-go-live">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <div>
          <Kicker>Status</Kicker>
          <div style={{ fontSize: 18, fontWeight: 700, color: C.t1, marginTop: 4 }}>{live ? "Live" : ch.status === "paused" ? "Paused" : "Draft"}</div>
        </div>
        <Link href={`/with/${ch.slug}`}><Btn small>View channel</Btn></Link>
      </div>
      {!!data.missing?.length && <div style={{ fontSize: 13, color: C.amber, marginTop: 10 }}>Still needed: {data.missing.join(" · ")}</div>}
      {data.billingConfigured && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
          {ch.chargesEnabled ? <Pill color={C.emerald}>Payouts ready</Pill> : <Btn small onClick={() => payouts.mutate()} disabled={payouts.isPending} testId="button-payouts">{ch.hasPayoutAccount ? "Finish payout setup" : "Set up payouts"}</Btn>}
          <span style={{ fontSize: 12.5, color: C.t3 }}>Payments go straight to your Stripe account.</span>
        </div>
      )}
      {!data.billingConfigured && <div style={{ fontSize: 12.5, color: C.t3, marginTop: 10 }}>Payments are off on this deployment, so members join free for now.</div>}
      <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
        {live
          ? <Btn onClick={() => status.mutate("paused")} disabled={status.isPending}>Pause channel</Btn>
          : <Btn primary onClick={() => status.mutate("live")} disabled={status.isPending} testId="button-go-live">Go live</Btn>}
      </div>
    </Card>
  );
}

function Stats({ data }: { data: StudioData }) {
  const s = data.stats!;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 8 }} data-testid="studio-stats">
      {[["Members", s.followers.toLocaleString()], ["Paying", s.paying.toLocaleString()], ["Est. monthly", formatCents(s.estMonthlyCents)]].map(([k, v]) => (
        <Card key={k} style={{ padding: 14 }}><Kicker>{k}</Kicker><div style={{ fontSize: 22, fontWeight: 800, color: C.t1, marginTop: 6 }}>{v}</div></Card>
      ))}
    </div>
  );
}

function Publish({ onChange }: { onChange: () => void }) {
  const { data } = useQuery<Array<{ id: number; title: string; at: string; durationMin: number | null; sets: number; published: boolean }>>({ queryKey: ["/api/creators/me/finished-logs"] });
  const { toast } = useToast();
  const [note, setNote] = useState<Record<number, string>>({});
  const pub = useMutation({
    mutationFn: async (id: number) => (await apiRequest("POST", "/api/creators/me/drops", { workoutLogId: id, note: note[id] || undefined })).json(),
    onSuccess: () => { onChange(); queryClient.invalidateQueries({ queryKey: ["/api/creators/me/finished-logs"] }); toast({ title: "Session published", description: "Your members were notified." }); },
    onError: (e) => toast({ title: "Couldn't publish", description: errText(e), variant: "destructive" }),
  });
  const unpublished = (data ?? []).filter((s) => !s.published);
  return (
    <Card>
      <Kicker>Share a session</Kicker>
      <div style={{ fontSize: 13, color: C.t2, marginTop: 6 }}>Log workouts as usual in the app, then share them here (or turn on auto-publish).</div>
      {unpublished.length === 0 ? <div style={{ fontSize: 13, color: C.t3, marginTop: 10 }}>No unshared sessions. Finish a workout to share it.</div> : unpublished.slice(0, 5).map((s) => (
        <div key={s.id} style={{ display: "grid", gap: 8, padding: "12px 0", borderTop: `1px solid ${C.seam}`, marginTop: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
            <span style={{ fontWeight: 600, color: C.t1 }}>{s.title}</span>
            <span style={{ fontSize: 12, color: C.t3 }}>{timeAgo(s.at)} · {s.sets} sets</span>
          </div>
          <input id={`note-${s.id}`} aria-label="Note for your members" value={note[s.id] ?? ""} onChange={(e) => setNote((n) => ({ ...n, [s.id]: e.target.value }))} placeholder="Add a note for your members (optional)" style={inputStyle} />
          <div><Btn small primary onClick={() => pub.mutate(s.id)} disabled={pub.isPending} testId={`button-publish-${s.id}`}>Share with members</Btn></div>
        </div>
      ))}
    </Card>
  );
}

function Drops({ data, onChange }: { data: StudioData; onChange: () => void }) {
  const del = useMutation({ mutationFn: async (id: number) => apiRequest("DELETE", `/api/creators/me/drops/${id}`), onSuccess: onChange });
  if (!data.drops?.length) return null;
  return (
    <Card>
      <Kicker>Published sessions</Kicker>
      {data.drops.map((d) => (
        <div key={d.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 0", borderTop: `1px solid ${C.seam}`, marginTop: 8 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600, color: C.t1, fontSize: 14 }}>{d.title}</div>
            <div style={{ fontSize: 12, color: C.t3 }}>{timeAgo(d.publishedAt)} · {d.exercises} exercises</div>
          </div>
          <Pill color={C.emerald}>{d.completions} trained</Pill>
          <Btn small onClick={() => del.mutate(d.id)} style={{ color: C.t3 }}>Remove</Btn>
        </div>
      ))}
    </Card>
  );
}

/** "Monday" lines start a day; "Breakfast: oats (80 g), berries" lines add a meal. */
export function parseMealText(text: string): { day: string; meals: { name: string; items: { name: string; qty?: string }[] }[] }[] {
  const days: any[] = [];
  let cur: any = null;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const i = line.indexOf(":");
    if (i < 0) { cur = { day: line.slice(0, 20), meals: [] }; days.push(cur); continue; }
    if (!cur) { cur = { day: "Every day", meals: [] }; days.push(cur); }
    const items = line.slice(i + 1).split(",").map((s) => s.trim()).filter(Boolean).map((s) => {
      const m = s.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
      return m ? { name: m[1], qty: m[2] } : { name: s };
    });
    cur.meals.push({ name: line.slice(0, i).trim().slice(0, 60), items });
  }
  return days.filter((d) => d.meals.length).slice(0, 7);
}
function mealsToText(days: any[]): string {
  return days.map((d) => [d.day, ...d.meals.map((m: any) => `${m.name}: ${m.items.map((it: any) => (it.qty ? `${it.name} (${it.qty})` : it.name)).join(", ")}`)].join("\n")).join("\n\n");
}

function MealPlanEditor({ data, onChange }: { data: StudioData; onChange: () => void }) {
  const { toast } = useToast();
  const [cal, setCal] = useState(data.mealPlan?.dayCalories ?? 2200);
  const [text, setText] = useState(data.mealPlan ? mealsToText(data.mealPlan.days) : "");
  const [note, setNote] = useState(data.mealPlan?.note ?? "");
  const parsed = useMemo(() => parseMealText(text), [text]);
  const save = useMutation({
    mutationFn: async () => (await apiRequest("PUT", "/api/creators/me/meal-plan", { dayCalories: cal, days: parsed, note: note || null })).json(),
    onSuccess: () => { onChange(); toast({ title: "Meal plan saved" }); },
    onError: (e) => toast({ title: "Couldn't save", description: errText(e), variant: "destructive" }),
  });
  return (
    <Card>
      <Kicker>Your meals</Kicker>
      <div style={{ fontSize: 13, color: C.t2, marginTop: 6, lineHeight: 1.5 }}>Members get your meals sized to their own calorie target, never below 1,200 kcal. Members under 18 don't see meal plans.</div>
      <div style={{ display: "grid", gap: 12, marginTop: 12 }}>
        <Field label="Calories in a typical day of yours"><input id="meal-cal" type="number" min={800} max={8000} value={cal} onChange={(e) => setCal(Number(e.target.value))} style={inputStyle} /></Field>
        <Field label="Meals" hint={`A line without a colon starts a day ("Monday"). Then "Breakfast: oats (80 g), berries". ${parsed.length} day${parsed.length === 1 ? "" : "s"} read.`}>
          <textarea id="meal-text" value={text} onChange={(e) => setText(e.target.value)} rows={8} placeholder={"Monday\nBreakfast: Greek yogurt (250 g), berries (1 cup), granola (40 g)\nLunch: Chicken (180 g), rice (1 cup), avocado (half)"} style={{ ...inputStyle, fontFamily: "var(--font-mono, monospace)", fontSize: 12.5, resize: "vertical" }} />
        </Field>
        <Field label="Note for members (optional)"><input id="meal-note" value={note} onChange={(e) => setNote(e.target.value)} style={inputStyle} /></Field>
        <div><Btn primary onClick={() => save.mutate()} disabled={save.isPending || parsed.length === 0}>Save meal plan</Btn></div>
      </div>
    </Card>
  );
}

function ChallengeEditor({ data, onChange }: { data: StudioData; onChange: () => void }) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"drops" | "sessions">("drops");
  const [target, setTarget] = useState(12);
  const [days, setDays] = useState(30);
  const create = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/creators/me/challenges", { name, kind, target, days })).json(),
    onSuccess: () => { setName(""); onChange(); toast({ title: "Challenge started", description: "Members can join from your channel." }); },
    onError: (e) => toast({ title: "Couldn't start it", description: errText(e), variant: "destructive" }),
  });
  const del = useMutation({ mutationFn: async (id: number) => apiRequest("DELETE", `/api/creators/me/challenges/${id}`), onSuccess: onChange });
  return (
    <Card>
      <Kicker>Challenges</Kicker>
      {(data.challenges ?? []).map((c) => (
        <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 0", borderTop: `1px solid ${C.seam}`, marginTop: 8 }}>
          <div style={{ flex: 1 }}><div style={{ fontWeight: 600, color: C.t1, fontSize: 14 }}>{c.name}</div><div style={{ fontSize: 12, color: C.t3 }}>{c.kind === "drops" ? `${c.target} of your sessions` : `${c.target} workouts`} · ends {new Date(c.endsAt).toLocaleDateString()}</div></div>
          <Btn small onClick={() => del.mutate(c.id)} style={{ color: C.t3 }}>Remove</Btn>
        </div>
      ))}
      <form onSubmit={(e) => { e.preventDefault(); create.mutate(); }} style={{ display: "grid", gap: 10, marginTop: 12 }}>
        <Field label="Name"><input id="ch-name-new" value={name} onChange={(e) => setName(e.target.value)} placeholder="30-day strength block" style={inputStyle} /></Field>
        <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr 1fr", gap: 8 }}>
          <Field label="Goal"><select id="ch-kind" value={kind} onChange={(e) => setKind(e.target.value as any)} style={inputStyle}><option value="drops">Do my sessions</option><option value="sessions">Any workouts</option></select></Field>
          <Field label="How many"><input id="ch-target" type="number" min={1} max={100} value={target} onChange={(e) => setTarget(Number(e.target.value))} style={inputStyle} /></Field>
          <Field label="Days"><input id="ch-days" type="number" min={3} max={90} value={days} onChange={(e) => setDays(Number(e.target.value))} style={inputStyle} /></Field>
        </div>
        <div><Btn type="submit" primary disabled={create.isPending || name.trim().length < 2}>Start challenge</Btn></div>
      </form>
    </Card>
  );
}

function LiveNow({ data, onChange }: { data: StudioData; onChange: () => void }) {
  const { toast } = useToast();
  const live = data.live;
  const start = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/creators/me/live/start")).json(),
    onSuccess: () => { onChange(); toast({ title: "You're live", description: "Your members were notified. Start your workout when you're ready." }); },
    onError: (e) => toast({ title: "Couldn't go live", description: errText(e), variant: "destructive" }),
  });
  const end = useMutation({ mutationFn: async () => (await apiRequest("POST", "/api/creators/me/live/end")).json(), onSuccess: onChange });
  return (
    <Card testId="card-live-now" accent={live ? "#E5484D" : undefined}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <div>
          <Kicker>Live training</Kicker>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
            {live ? <LivePill /> : null}
            <span style={{ fontSize: 15, fontWeight: 600, color: C.t1 }}>{live ? live.title : data.channel?.autoLive ? "Auto-live is on" : "Auto-live is off"}</span>
          </div>
          <div style={{ fontSize: 12.5, color: C.t3, marginTop: 4 }}>
            {live ? `Since ${timeAgo(live.startedAt)}${live.trainingAlong ? ` · ${live.trainingAlong} training along` : ""}${live.current ? ` · on ${live.current}` : ""}` : data.channel?.autoLive ? "You'll go live the moment you start a workout." : "Press Go live when you want members to watch."}
          </div>
        </div>
        {live
          ? <Btn small onClick={() => end.mutate()} disabled={end.isPending} testId="button-studio-end-live">End live</Btn>
          : <Btn small primary onClick={() => start.mutate()} disabled={start.isPending} testId="button-studio-go-live" style={{ background: "#E5484D", color: "#fff" }}>Go live</Btn>}
      </div>
    </Card>
  );
}

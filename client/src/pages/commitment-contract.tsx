// Task #419 — Commitment Contract Staking.
// Athlete-facing page: setup wizard, live dashboard for the in-flight
// contract, and a history list of settled blocks. Coach-side rendering
// lives in coach-client-detail.tsx.

import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, ShieldCheck, Loader2, Heart, Award, AlertTriangle, Calendar, Target } from "lucide-react";
import type { CommitmentContract } from "@shared/schema";
import type { CommitmentCharity } from "@shared/commitment-charities";

const V = {
  volt: "var(--volt)",
  bg: "var(--ink)",
  card: "var(--ink-3)",
  border: "var(--seam)",
  white: "var(--t1)",
  muted: "var(--t3)",
  dim: "var(--t5)",
  red: "#FF453A",
  green: "#30D158",
  blue: "#0A84FF",
  amber: "#FFB020",
};

interface Adherence {
  workoutsCompleted: number;
  workoutsExpected: number;
  workoutsAdherencePct: number;
  macroDaysOnTarget: number;
  macroDaysExpected: number;
  macrosAdherencePct: number;
  combinedAdherencePct: number;
  daysElapsed: number;
  daysTotal: number;
}

interface ActiveResp { contract: CommitmentContract | null; adherence: Adherence | null }
interface HistoryResp { contracts: CommitmentContract[] }
interface CharitiesResp { charities: CommitmentCharity[] }

function fmtDollars(cents: number): string {
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
}

function fmtDate(d: string): string {
  return new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export default function CommitmentContractPage() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const justCheckedOut = params.get("status") === "success";
  const cancelledAtCheckout = params.get("status") === "cancelled";
  const checkoutSessionId = params.get("session_id");

  // Defense against webhook delay/failure: the Stripe success_url drops
  // us back here with ?session_id=... — fire one reconcile call to verify
  // payment with Stripe directly and promote the contract to active.
  // Idempotent server-side, so racing with the webhook is safe.
  useEffect(() => {
    if (!justCheckedOut || !checkoutSessionId) return;
    apiRequest("POST", "/api/commitment-contract/reconcile", { sessionId: checkoutSessionId })
      .then(() => {
        queryClient.invalidateQueries({ queryKey: ["/api/commitment-contract"] });
      })
      .catch(() => { /* webhook will catch it on the polling interval */ });
  }, [justCheckedOut, checkoutSessionId]);

  const { data: active, isLoading } = useQuery<ActiveResp>({
    queryKey: ["/api/commitment-contract"],
    refetchInterval: justCheckedOut ? 2000 : false, // poll briefly post-checkout while webhook lands
  });
  const { data: history } = useQuery<HistoryResp>({
    queryKey: ["/api/commitment-contract/history"],
  });
  const { data: charitiesResp } = useQuery<CharitiesResp>({
    queryKey: ["/api/commitment-contract/charities"],
  });

  const cancelMut = useMutation({
    mutationFn: async () => {
      const r = await apiRequest("POST", "/api/commitment-contract/cancel");
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/commitment-contract"] });
      queryClient.invalidateQueries({ queryKey: ["/api/commitment-contract/history"] });
      toast({ title: "Cancelled", description: "Your pending contract was cancelled." });
    },
    onError: (e: Error) => toast({ title: "Cancel failed", description: e.message, variant: "destructive" }),
  });

  return (
    <div style={{ background: V.bg, color: V.white, minHeight: "100vh", paddingBottom: 80 }} data-testid="page-commitment-contract">
      <div style={{ maxWidth: 720, margin: "0 auto", padding: "16px" }}>
        <button
          onClick={() => navigate("/")}
          style={{ background: "transparent", color: V.muted, border: "none", display: "flex", alignItems: "center", gap: 6, padding: 0, marginBottom: 12, cursor: "pointer" }}
          data-testid="link-back-home"
        >
          <ArrowLeft size={16} /> Back
        </button>

        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
          <ShieldCheck size={22} color={V.volt} />
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 800, letterSpacing: "-0.02em" }} data-testid="text-page-title">
            Commitment Contract
          </h1>
        </div>
        <p style={{ color: V.muted, marginTop: 0, marginBottom: 20, fontSize: 14 }}>
          Stake real money on your training block. Hit your target — get every dollar back. Miss it — funds go where you choose.
        </p>

        {cancelledAtCheckout && (
          <div data-testid="banner-cancelled-at-checkout" style={{ background: "rgba(255, 176, 32, 0.12)", border: `1px solid ${V.amber}`, borderRadius: 12, padding: 12, marginBottom: 16, color: V.amber, fontSize: 13 }}>
            You closed the checkout before paying. No charge was made — start a new contract below if you'd like.
          </div>
        )}
        {justCheckedOut && active?.contract?.status === "pending_payment" && (
          <div data-testid="banner-payment-processing" style={{ background: "rgba(10, 132, 255, 0.12)", border: `1px solid ${V.blue}`, borderRadius: 12, padding: 12, marginBottom: 16, color: V.blue, fontSize: 13, display: "flex", alignItems: "center", gap: 8 }}>
            <Loader2 className="animate-spin" size={14} /> Confirming your payment with Stripe…
          </div>
        )}

        {isLoading ? (
          <div style={{ display: "flex", justifyContent: "center", padding: 40 }} data-testid="status-contract-loading">
            <Loader2 className="animate-spin" size={20} color={V.volt} />
          </div>
        ) : active?.contract ? (
          <ActiveContractView
            contract={active.contract}
            adherence={active.adherence}
            charities={charitiesResp?.charities || []}
            onCancel={() => cancelMut.mutate()}
            cancelling={cancelMut.isPending}
          />
        ) : (
          <SetupWizard charities={charitiesResp?.charities || []} />
        )}

        {history && history.contracts.length > 0 && (
          <HistoryList contracts={history.contracts} charities={charitiesResp?.charities || []} />
        )}
      </div>
    </div>
  );
}

// ─── Active contract live dashboard ────────────────────────────────────────

function ActiveContractView({
  contract, adherence, charities, onCancel, cancelling,
}: {
  contract: CommitmentContract;
  adherence: Adherence | null;
  charities: CommitmentCharity[];
  onCancel: () => void;
  cancelling: boolean;
}) {
  const charity = contract.charityKey ? charities.find(c => c.key === contract.charityKey) : null;
  const onPace = adherence ? adherence.combinedAdherencePct >= contract.targetPct : false;
  const accent = onPace ? V.green : V.amber;
  const pctInt = adherence ? Math.round(adherence.combinedAdherencePct) : 0;
  const daysLeft = adherence ? Math.max(0, adherence.daysTotal - adherence.daysElapsed) : 0;

  return (
    <div data-testid="view-active-contract">
      <div style={{ background: V.card, border: `1px solid ${V.border}`, borderRadius: 16, padding: 20, marginBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
          <div>
            <div style={{ color: V.muted, fontSize: 11, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", marginBottom: 4 }}>
              {contract.status === "pending_payment" ? "Awaiting Payment" : "Active Contract"}
            </div>
            <div style={{ fontSize: 28, fontWeight: 800, color: V.volt }} data-testid="text-stake-amount">
              {fmtDollars(contract.stakeCents)}
            </div>
            <div style={{ color: V.muted, fontSize: 12, marginTop: 2 }}>
              At risk · target {contract.targetPct}%
            </div>
          </div>
          {contract.status === "pending_payment" && (
            <button
              onClick={onCancel}
              disabled={cancelling}
              data-testid="button-cancel-pending"
              style={{ background: "transparent", border: `1px solid ${V.dim}`, color: V.muted, padding: "6px 12px", borderRadius: 8, fontSize: 12, cursor: "pointer" }}
            >
              {cancelling ? "Cancelling…" : "Cancel"}
            </button>
          )}
        </div>

        {adherence && (
          <>
            <div style={{ marginBottom: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
                <span style={{ fontSize: 13, color: V.muted }}>Adherence</span>
                <span style={{ fontSize: 22, fontWeight: 800, color: accent }} data-testid="text-current-adherence">
                  {pctInt}%
                </span>
              </div>
              <div style={{ height: 10, background: V.dim, borderRadius: 5, overflow: "hidden", position: "relative" }}>
                <div style={{
                  height: "100%",
                  width: `${Math.min(100, pctInt)}%`,
                  background: accent,
                  transition: "width 0.4s ease",
                }} />
                <div style={{
                  position: "absolute",
                  left: `${contract.targetPct}%`,
                  top: -2, bottom: -2,
                  width: 2, background: V.white,
                }} title={`Target ${contract.targetPct}%`} />
              </div>
              <div style={{ marginTop: 6, fontSize: 11, color: V.muted, display: "flex", justifyContent: "space-between" }}>
                <span>{onPace ? "On pace to keep your stake" : `Need ${contract.targetPct - pctInt}% more to hit target`}</span>
                <span>Target {contract.targetPct}%</span>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <StatTile
                testId="stat-workouts"
                label="Workouts"
                value={`${adherence.workoutsCompleted}/${adherence.workoutsExpected}`}
                sub={`${Math.round(adherence.workoutsAdherencePct)}%`}
              />
              <StatTile
                testId="stat-macros"
                label="Macro days"
                value={adherence.macroDaysExpected > 0 ? `${adherence.macroDaysOnTarget}/${adherence.macroDaysExpected}` : "—"}
                sub={adherence.macroDaysExpected > 0 ? `${Math.round(adherence.macrosAdherencePct)}%` : "Not tracked"}
              />
              <StatTile
                testId="stat-days-left"
                label="Days remaining"
                value={String(daysLeft)}
                sub={`of ${adherence.daysTotal}`}
              />
              <StatTile
                testId="stat-end-date"
                label="Settles"
                value={fmtDate(contract.endDate)}
                sub={`${contract.blockWeeks} wk block`}
              />
            </div>
          </>
        )}
      </div>

      <div style={{ background: V.card, border: `1px solid ${V.border}`, borderRadius: 16, padding: 16, fontSize: 13, color: V.muted }} data-testid="card-contract-terms">
        <div style={{ color: V.white, fontWeight: 700, marginBottom: 8, fontSize: 13 }}>The deal you signed</div>
        <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>
          <li>If your combined adherence hits <strong style={{ color: V.white }}>{contract.targetPct}%</strong> by {fmtDate(contract.endDate)}, your <strong style={{ color: V.white }}>{fmtDollars(contract.stakeCents)}</strong> stake is refunded in full.</li>
          <li>If you fall short, the funds go to{" "}
            {contract.forfeitDestination === "coach"
              ? <strong style={{ color: V.white }}>your coach</strong>
              : <strong style={{ color: V.white }}>{charity?.name || contract.charityKey}</strong>}.</li>
          <li>Active contracts cannot be cancelled — that's the whole point.</li>
        </ul>
      </div>
    </div>
  );
}

function StatTile({ label, value, sub, testId }: { label: string; value: string; sub: string; testId: string }) {
  return (
    <div style={{ background: V.bg, border: `1px solid ${V.border}`, borderRadius: 10, padding: 10 }} data-testid={testId}>
      <div style={{ color: V.muted, fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase" }}>{label}</div>
      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>{value}</div>
      <div style={{ color: V.muted, fontSize: 11 }}>{sub}</div>
    </div>
  );
}

// ─── Setup wizard ──────────────────────────────────────────────────────────

function SetupWizard({ charities }: { charities: CommitmentCharity[] }) {
  const { toast } = useToast();
  const [blockWeeks, setBlockWeeks] = useState(12);
  const [targetPct, setTargetPct] = useState(90);
  const [stakeDollars, setStakeDollars] = useState(100);
  const [forfeitDestination, setForfeitDestination] = useState<"coach" | "charity">("charity");
  const [charityKey, setCharityKey] = useState<string>(charities[0]?.key || "aha");
  const [agreed, setAgreed] = useState(false);

  const stakeCents = Math.round(stakeDollars * 100);

  const startMut = useMutation({
    mutationFn: async () => {
      const r = await apiRequest("POST", "/api/commitment-contract", {
        blockWeeks,
        targetPct,
        stakeCents,
        forfeitDestination,
        charityKey: forfeitDestination === "charity" ? charityKey : null,
      });
      return r.json();
    },
    onSuccess: (data: { url?: string; message?: string }) => {
      if (data.url) {
        window.location.href = data.url;
      } else if (data.message) {
        toast({ title: "Couldn't start contract", description: data.message, variant: "destructive" });
      }
    },
    onError: (e: Error) => toast({ title: "Couldn't start contract", description: e.message, variant: "destructive" }),
  });

  return (
    <div data-testid="view-setup-wizard">
      <div style={{ background: V.card, border: `1px solid ${V.border}`, borderRadius: 16, padding: 20, marginBottom: 16 }}>
        <SectionHeader icon={Calendar} label="Block length" />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
          {[4, 8, 12, 16].map(w => (
            <ChoiceChip key={w} active={blockWeeks === w} onClick={() => setBlockWeeks(w)} testId={`chip-weeks-${w}`}>
              {w} weeks
            </ChoiceChip>
          ))}
        </div>

        <SectionHeader icon={Target} label="Adherence target" />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
          {[80, 85, 90, 95].map(p => (
            <ChoiceChip key={p} active={targetPct === p} onClick={() => setTargetPct(p)} testId={`chip-target-${p}`}>
              {p}%
            </ChoiceChip>
          ))}
        </div>
        <div style={{ color: V.muted, fontSize: 12, marginBottom: 16 }}>
          We average your workout completion and macro-target days. Default 90% is a real challenge — pick what you'll actually own.
        </div>

        <SectionHeader icon={ShieldCheck} label="Stake" />
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8 }}>
          <span style={{ color: V.muted, fontSize: 24 }}>$</span>
          <input
            type="number"
            min={10}
            max={5000}
            step={10}
            value={stakeDollars}
            onChange={e => setStakeDollars(Math.max(10, Math.min(5000, parseInt(e.target.value, 10) || 10)))}
            style={{ background: V.bg, border: `1px solid ${V.border}`, color: V.white, fontSize: 28, fontWeight: 800, padding: "8px 12px", borderRadius: 10, width: 140, outline: "none" }}
            data-testid="input-stake-dollars"
          />
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {[50, 100, 250, 500].map(d => (
              <ChoiceChip key={d} active={stakeDollars === d} onClick={() => setStakeDollars(d)} testId={`chip-stake-${d}`}>
                ${d}
              </ChoiceChip>
            ))}
          </div>
        </div>
        <div style={{ color: V.muted, fontSize: 12, marginBottom: 16 }}>
          Charged immediately to your card. Refunded in full at {fmtDate(addWeeksISO(blockWeeks))} if you hit your target.
        </div>

        <SectionHeader icon={Heart} label="If you fall short, funds go to" />
        <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          <ChoiceChip active={forfeitDestination === "charity"} onClick={() => setForfeitDestination("charity")} testId="chip-forfeit-charity">
            A charity
          </ChoiceChip>
          <ChoiceChip active={forfeitDestination === "coach"} onClick={() => setForfeitDestination("coach")} testId="chip-forfeit-coach">
            Your coach
          </ChoiceChip>
        </div>
        {forfeitDestination === "charity" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
            {charities.map(c => (
              <button
                key={c.key}
                type="button"
                onClick={() => setCharityKey(c.key)}
                data-testid={`button-charity-${c.key}`}
                style={{
                  textAlign: "left", padding: 12, borderRadius: 10,
                  background: charityKey === c.key ? "color-mix(in srgb, var(--volt) 8%, transparent)" : V.bg,
                  border: `1px solid ${charityKey === c.key ? V.volt : V.border}`,
                  color: V.white, cursor: "pointer",
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 14 }}>{c.name}</div>
                <div style={{ color: V.muted, fontSize: 12, marginTop: 2 }}>{c.blurb}</div>
              </button>
            ))}
          </div>
        )}

        <div style={{ background: V.bg, border: `1px solid ${V.border}`, borderRadius: 10, padding: 12, fontSize: 12, color: V.muted, marginBottom: 16 }} data-testid="card-terms-summary">
          <strong style={{ color: V.white }}>Read this:</strong> You authorize us to charge {fmtDollars(stakeCents)} now via Stripe.
          We hold the funds until {fmtDate(addWeeksISO(blockWeeks))}. If your combined workout + macro adherence is at least {targetPct}%, you get the full {fmtDollars(stakeCents)} refunded to the same card. If not, the funds are routed to{" "}
            {forfeitDestination === "coach"
              ? "your coach as a friction tax."
              : `${charities.find(c => c.key === charityKey)?.name || "the selected charity"}.`}
          {" "}Pure pass/fail — no partial refunds. You cannot cancel an active contract.
        </div>

        <label style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: 16, fontSize: 13, cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={agreed}
            onChange={e => setAgreed(e.target.checked)}
            data-testid="checkbox-agree-terms"
            style={{ marginTop: 2 }}
          />
          <span style={{ color: V.muted }}>I understand and agree to the terms above.</span>
        </label>

        <button
          onClick={() => startMut.mutate()}
          disabled={!agreed || startMut.isPending}
          data-testid="button-start-contract"
          style={{
            width: "100%",
            background: agreed ? V.volt : V.dim,
            color: agreed ? "#000" : V.muted,
            border: "none",
            padding: "14px 16px",
            borderRadius: 12,
            fontWeight: 800,
            fontSize: 15,
            cursor: agreed ? "pointer" : "not-allowed",
            display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
          }}
        >
          {startMut.isPending ? <Loader2 className="animate-spin" size={16} /> : <ShieldCheck size={16} />}
          Stake {fmtDollars(stakeCents)} & start the {blockWeeks}-week block
        </button>
      </div>
    </div>
  );
}

function SectionHeader({ icon: Icon, label }: { icon: typeof Calendar; label: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10, marginTop: 4 }}>
      <Icon size={14} color={V.volt} />
      <div style={{ color: V.white, fontWeight: 700, fontSize: 13 }}>{label}</div>
    </div>
  );
}

function ChoiceChip({ active, onClick, testId, children }: { active: boolean; onClick: () => void; testId: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testId}
      style={{
        background: active ? V.volt : V.bg,
        color: active ? "#000" : V.white,
        border: `1px solid ${active ? V.volt : V.border}`,
        padding: "8px 14px", borderRadius: 999, fontWeight: 700, fontSize: 13, cursor: "pointer",
      }}
    >
      {children}
    </button>
  );
}

function addWeeksISO(weeks: number): string {
  const d = new Date(Date.now() + weeks * 7 * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

// ─── History list ──────────────────────────────────────────────────────────

function HistoryList({ contracts, charities }: { contracts: CommitmentContract[]; charities: CommitmentCharity[] }) {
  return (
    <div style={{ marginTop: 24 }} data-testid="section-history">
      <h2 style={{ fontSize: 14, fontWeight: 700, color: V.muted, letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 10 }}>
        Past contracts
      </h2>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {contracts.map(c => {
          const ok = c.status === "succeeded";
          const cancelled = c.status === "cancelled";
          const accent = cancelled ? V.muted : ok ? V.green : V.red;
          const Icon = cancelled ? AlertTriangle : ok ? Award : AlertTriangle;
          const charity = c.charityKey ? charities.find(x => x.key === c.charityKey) : null;
          return (
            <div key={c.id} style={{ background: V.card, border: `1px solid ${V.border}`, borderRadius: 12, padding: 14 }} data-testid={`row-history-${c.id}`}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <Icon size={18} color={accent} />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>
                      {fmtDollars(c.stakeCents)} · {c.blockWeeks} wk · target {c.targetPct}%
                    </div>
                    <div style={{ color: V.muted, fontSize: 12 }}>
                      {fmtDate(c.startDate)} – {fmtDate(c.endDate)}
                    </div>
                  </div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ color: accent, fontWeight: 800, fontSize: 13, textTransform: "uppercase", letterSpacing: "0.08em" }}>
                    {cancelled ? "Cancelled" : ok ? "Refunded" : "Forfeited"}
                  </div>
                  {c.finalAdherencePct != null && (
                    <div style={{ color: V.muted, fontSize: 12 }}>{Math.round(c.finalAdherencePct)}% adherence</div>
                  )}
                </div>
              </div>
              {!ok && !cancelled && (
                <div style={{ marginTop: 8, fontSize: 11, color: V.muted }}>
                  Funds went to {c.forfeitDestination === "coach" ? "your coach" : charity?.name || c.charityKey}.
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

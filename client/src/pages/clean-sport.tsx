/**
 * client/src/pages/clean-sport.tsx
 *
 * WADA Clean Sport Supplement Checker — helps tested athletes verify their
 * supplements against the 2026 WADA Prohibited List before competition.
 */

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchJson } from "@/lib/queryClient";
import { C, Ic, tint, Label, Dots } from "@/lib/volt";
import { useToast } from "@/hooks/use-toast";

type WadaCheck = {
  id: number;
  supplementName: string;
  riskLevel: "prohibited" | "high_risk" | "caution" | "clean" | "unknown";
  notes: string | null;
  checkedAt: string;
};

const RISK_CONFIG = {
  prohibited: { label: "PROHIBITED", color: "#ef4444", bg: "rgba(239,68,68,0.15)", icon: "x-circle", message: "ON WADA PROHIBITED LIST — DO NOT USE" },
  high_risk: { label: "HIGH RISK", color: "#f97316", bg: "rgba(249,115,22,0.15)", icon: "alert-triangle", message: "Known contamination issues — use with extreme caution" },
  caution: { label: "CAUTION", color: "#eab308", bg: "rgba(234,179,8,0.15)", icon: "alert-triangle", message: "Limited testing — verify certification before use" },
  clean: { label: "CLEAN", color: "#22c55e", bg: "rgba(34,197,94,0.15)", icon: "check-circle", message: "A third-party certification is named. Confirm it covers this batch." },
  unknown: { label: "UNKNOWN", color: "#6b7280", bg: "rgba(107,114,128,0.15)", icon: "help-circle", message: "Not on our list. That doesn't mean it's permitted: check the WADA list and prefer batch-tested products." },
} as const;

export default function CleanSportPage() {
  const [supplementName, setSupplementName] = useState("");
  const qc = useQueryClient();
  const { toast } = useToast();

  const { data: checks = [], isLoading } = useQuery<WadaCheck[]>({
    queryKey: ["/api/supplements/wada-checks"],
    queryFn: () => fetchJson<WadaCheck[]>("/api/supplements/wada-checks"),
  });

  const checkMut = useMutation({
    mutationFn: async (name: string) => {
      const res = await fetch("/api/supplements/wada-checks", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ supplementName: name }),
      });
      if (!res.ok) throw new Error((await res.json()).message || "Check failed");
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/supplements/wada-checks"] });
      setSupplementName("");
      toast({ title: "Risk assessment complete" });
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  return (
    <div data-testid="page-clean-sport" style={{ background: C.ink, minHeight: "100vh" }} className="pb-24">
      {/* Header */}
      <div className="px-4 pt-6 pb-2">
        <div className="flex items-center gap-3 mb-1">
          <div style={{ background: tint(C.volt, 0.12), borderRadius: 10, width: 40, height: 40 }}
            className="flex items-center justify-center">
            <Ic n="shield" sz={20} col={C.volt} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-foreground">Clean Sport</h1>
            <p className="text-sm" style={{ color: C.t3 }}>WADA 2026 Supplement Risk Checker</p>
          </div>
        </div>
      </div>

      <div className="px-4 space-y-4 mt-4">
        {/* Intro */}
        <div style={{ background: tint(C.ink, 0.08), border: `1px solid ${tint(C.ink, 0.15)}`, borderRadius: 14 }} className="p-4">
          <p className="text-sm text-foreground/80 leading-relaxed">
            Supplement contamination is responsible for a significant percentage of inadvertent doping
            violations. Before competition, verify every product you take against the
            <strong className="text-foreground"> 2026 WADA Prohibited List</strong>. This checker screens the name
            against a list of prohibited substances and high-risk ingredients. An AI read can raise a risk, never
            lower it, and only a certification named on the product counts as clean.
          </p>
        </div>

        {/* Search / Add */}
        <div style={{ background: tint(C.ink, 0.08), border: `1px solid ${tint(C.ink, 0.15)}`, borderRadius: 14 }} className="p-4">
          <p className="text-xs font-semibold mb-3" style={{ color: C.t3 }}>CHECK A SUPPLEMENT</p>
          <div className="flex gap-2">
            <input
              className="flex-1 min-w-0 rounded-lg px-3 py-2 text-sm text-foreground outline-none"
              style={{ background: tint(C.ink, 0.15), border: `1px solid ${tint(C.ink, 0.2)}` }}
              placeholder="e.g. Creatine Monohydrate, DMAA, SARMs…"
              value={supplementName}
              onChange={e => setSupplementName(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter" && supplementName.trim()) checkMut.mutate(supplementName.trim()); }}
              data-testid="input-supplement-name"
            />
            <button
              className="flex-shrink-0 whitespace-nowrap px-4 py-2 rounded-lg text-sm font-semibold text-black disabled:opacity-50"
              style={{ background: C.volt }}
              disabled={!supplementName.trim() || checkMut.isPending}
              onClick={() => checkMut.mutate(supplementName.trim())}
              data-testid="button-check-risk"
            >
              {checkMut.isPending ? <Dots /> : "Check Risk"}
            </button>
          </div>
          {checkMut.isPending && (
            <p className="text-xs mt-2" style={{ color: C.t3 }}>
              Checking the name against the prohibited list…
            </p>
          )}
        </div>

        {/* Results */}
        {isLoading ? (
          <div className="flex justify-center py-8"><Dots /></div>
        ) : checks.length === 0 ? (
          <div style={{ background: tint(C.ink, 0.06), border: `1px solid ${tint(C.ink, 0.12)}`, borderRadius: 14 }}
            className="p-6 text-center">
            <Ic n="search" sz={28} col={C.ink3} />
            <p className="text-sm text-muted-foreground mt-2">No supplements checked yet.</p>
            <p className="text-xs text-muted-foreground mt-1">Search above to assess your first supplement.</p>
          </div>
        ) : (
          <div style={{ background: tint(C.ink, 0.08), border: `1px solid ${tint(C.ink, 0.15)}`, borderRadius: 14 }} className="p-4">
            <p className="text-xs font-semibold mb-3" style={{ color: C.t3 }}>ASSESSED SUPPLEMENTS ({checks.length})</p>
            <div className="space-y-3">
              {checks.map(c => {
                const cfg = RISK_CONFIG[c.riskLevel] ?? RISK_CONFIG.unknown;
                return (
                  <div key={c.id} style={{ background: cfg.bg, border: `1px solid ${cfg.color}30`, borderRadius: 10 }}
                    className="p-3" data-testid={`check-${c.supplementName.replace(/\s+/g, "-").toLowerCase()}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Ic n={cfg.icon} sz={16} col={cfg.color} />
                        <span className="text-sm font-semibold text-foreground">{c.supplementName}</span>
                      </div>
                      <span className="text-xs font-bold px-2 py-0.5 rounded-full flex-shrink-0"
                        style={{ background: cfg.color + "30", color: cfg.color }}>
                        {cfg.label}
                      </span>
                    </div>
                    <p className="text-xs mt-1" style={{ color: cfg.color }}>{cfg.message}</p>
                    {c.notes && <p className="text-xs mt-1 text-muted-foreground">{c.notes}</p>}
                    <p className="text-xs mt-1 text-muted-foreground">
                      Checked {new Date(c.checkedAt).toLocaleDateString()}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Competition Prep Checklist */}
        <div style={{ background: tint(C.ink, 0.08), border: `1px solid ${tint(C.ink, 0.15)}`, borderRadius: 14 }} className="p-4">
          <p className="text-xs font-semibold mb-3" style={{ color: C.volt }}>COMPETITION PREP CHECKLIST</p>
          {[
            "Test every supplement — including vitamins, protein powders, and pre-workouts",
            "Choose NSF Sport, Informed Sport, or Cologne List certified products",
            "Consult a USADA/WADA-trained sports pharmacist before adding anything new",
            "Document your supplement regimen with lot numbers for each competition",
            "Submit a Therapeutic Use Exemption (TUE) in advance if you use prescribed medications",
          ].map((step, i) => (
            <div key={i} className="flex items-start gap-3 py-2 border-b last:border-0"
              style={{ borderColor: tint(C.ink, 0.15) }}>
              <div className="flex-shrink-0 w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold text-black mt-0.5"
                style={{ background: C.volt }}>
                {i + 1}
              </div>
              <p className="text-sm text-foreground/80">{step}</p>
            </div>
          ))}
        </div>

        {/* External Resources */}
        <div style={{ background: tint(C.ink, 0.08), border: `1px solid ${tint(C.ink, 0.15)}`, borderRadius: 14 }} className="p-4">
          <p className="text-xs font-semibold mb-3" style={{ color: C.t3 }}>TRUSTED RESOURCES</p>
          <div className="space-y-2 text-sm">
            <p className="text-muted-foreground">• Informed Sport: <span className="text-muted-foreground">informed.sport</span></p>
            <p className="text-muted-foreground">• NSF Certified for Sport: <span className="text-muted-foreground">nsfsport.com</span></p>
            <p className="text-muted-foreground">• Cologne List: <span className="text-muted-foreground">koelnerliste.com</span></p>
            <p className="text-muted-foreground">• WADA Prohibited List: <span className="text-muted-foreground">wada-ama.org/prohibited-list</span></p>
            <p className="text-muted-foreground">• USADA Supplement 411: <span className="text-muted-foreground">supplement411.org</span></p>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * client/src/components/equipment-scanner.tsx
 *
 * Space scanner. The athlete either photographs the space they train in
 * (gym, garage, hotel room, park) and the AI coach finds the equipment, or
 * ticks it off a checklist. Either way they land on the same editable
 * checklist, so a missed or wrong detection is one tap to fix.
 *
 * `persist` saves the result as a named equipment environment on the
 * profile (and optionally updates the profile's equipment list). Onboarding
 * passes persist={false} and keeps the tokens in its own form state.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { compressImage } from "@/lib/image-compress";
import { isAiLimitError } from "@/lib/ai-limit";
import { C, Ic, tint } from "@/lib/volt";
import {
  EQUIPMENT_GROUPS, EQUIPMENT_INFO, EQUIPMENT_TOKENS, labelsFromTokens,
  type EquipmentToken,
} from "@shared/equipment";
import type { EquipmentEnvironment, UserProfile } from "@shared/schema";

export interface ScanItem { token: EquipmentToken; label: string; confidence: number; detail?: string }
interface ScanResponse { space: string; summary: string; items: ScanItem[] }

export interface ScannerResult {
  tokens: EquipmentToken[];
  name: string;
  environmentId: string | null;
}

const SPACE_NAMES: Record<string, string> = {
  commercial_gym: "My gym", home_gym: "Home gym", garage: "Garage gym", hotel: "Hotel room",
  living_room: "Living room", outdoor: "Outdoors", other: "My space",
};

type Step = "choose" | "photos" | "analyzing" | "review" | "error";

export function EquipmentScanner({
  open,
  onClose,
  onComplete,
  initialTokens,
  startWith = "choose",
  persist = true,
  title = "Scan your space",
}: {
  open: boolean;
  onClose: () => void;
  onComplete: (r: ScannerResult) => void;
  initialTokens?: readonly string[];
  startWith?: "choose" | "list";
  persist?: boolean;
  title?: string;
}) {
  const [step, setStep] = useState<Step>("choose");
  const [photos, setPhotos] = useState<Array<{ data: string; mediaType: "image/jpeg"; previewUrl: string }>>([]);
  const [busyPhotos, setBusyPhotos] = useState(false);
  const [scan, setScan] = useState<ScanResponse | null>(null);
  const [selected, setSelected] = useState<Set<EquipmentToken>>(new Set());
  const [name, setName] = useState("My space");
  const [saveSpace, setSaveSpace] = useState(true);
  const [updateProfile, setUpdateProfile] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const libraryRef = useRef<HTMLInputElement>(null);

  const { data: profile } = useQuery<UserProfile | null>({ queryKey: ["/api/profile"], enabled: open && persist });

  // Reset whenever the sheet opens.
  useEffect(() => {
    if (!open) return;
    setPhotos([]); setScan(null); setError(null);
    setSelected(new Set((initialTokens ?? []).filter((t): t is EquipmentToken => (EQUIPMENT_TOKENS as readonly string[]).includes(t) && t !== "bodyweight")));
    setName("My space"); setSaveSpace(true); setUpdateProfile(false);
    setStep(startWith === "list" ? "review" : "choose");
  }, [open, startWith]); // eslint-disable-line react-hooks/exhaustive-deps

  // Lock background scroll while open.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusyPhotos(true);
    try {
      const room = 4 - photos.length;
      const next = await Promise.all(Array.from(files).slice(0, room).map(f => compressImage(f)));
      setPhotos(p => [...p, ...next].slice(0, 4));
      setStep("photos");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read that photo");
      setStep("error");
    } finally {
      setBusyPhotos(false);
    }
  };

  const scanMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/equipment/scan", {
        images: photos.map(p => ({ data: p.data, mediaType: p.mediaType })),
      });
      return res.json() as Promise<ScanResponse>;
    },
    onMutate: () => setStep("analyzing"),
    onSuccess: (r) => {
      setScan(r);
      setSelected(prev => {
        const next = new Set(prev);
        r.items.filter(i => i.confidence >= 0.45).forEach(i => next.add(i.token));
        return next;
      });
      setName(SPACE_NAMES[r.space] ?? "My space");
      setStep("review");
    },
    onError: (e) => {
      if (isAiLimitError(e)) { setStep("photos"); return; } // global sheet explains it
      let msg = "We couldn't read those photos. Try again with better light, or tick your equipment manually.";
      if (e instanceof Error) {
        try { msg = JSON.parse(e.message.replace(/^\d+:\s*/, "")).message ?? msg; } catch { /* keep default */ }
      }
      setError(msg);
      setStep("error");
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (tokens: EquipmentToken[]) => {
      let environmentId: string | null = null;
      if (!persist) return { environmentId };
      const body: Record<string, unknown> = {};
      if (saveSpace) {
        const envs = (profile?.equipmentEnvironments ?? []) as EquipmentEnvironment[];
        const existing = envs.find(e => e.name.trim().toLowerCase() === name.trim().toLowerCase());
        environmentId = existing?.id ?? `env_${Date.now().toString(36)}`;
        const env: EquipmentEnvironment = { id: environmentId, name: name.trim() || "My space", equipment: tokens };
        body.equipmentEnvironments = existing ? envs.map(e => e.id === existing.id ? env : e) : [...envs, env];
      }
      if (updateProfile) body.equipment = labelsFromTokens(tokens);
      if (Object.keys(body).length) {
        await apiRequest("POST", "/api/profile", body);
        await queryClient.invalidateQueries({ queryKey: ["/api/profile"] });
      }
      return { environmentId };
    },
    onSuccess: ({ environmentId }) => {
      onComplete({ tokens: ["bodyweight", ...Array.from(selected)] as EquipmentToken[], name: name.trim() || "My space", environmentId });
    },
    onError: () => {
      // Saving is a convenience — still hand the equipment back.
      onComplete({ tokens: ["bodyweight", ...Array.from(selected)] as EquipmentToken[], name: name.trim() || "My space", environmentId: null });
    },
  });

  const detected = useMemo(() => new Map((scan?.items ?? []).map(i => [i.token, i])), [scan]);
  const toggle = (t: EquipmentToken) => setSelected(prev => {
    const next = new Set(prev);
    if (next.has(t)) next.delete(t); else next.add(t);
    return next;
  });

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid="sheet-equipment-scanner"
      style={{
        position: "fixed", inset: 0, zIndex: 1000, background: C.ink,
        display: "flex", flexDirection: "column",
        paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)",
      }}
    >
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 18px", borderBottom: `1px solid ${C.seam}` }}>
        <button
          onClick={step === "photos" ? () => setStep("choose") : onClose}
          aria-label="Close"
          data-testid="button-scanner-close"
          style={iconBtn}
        >
          <Ic n={step === "photos" ? "back" : "close"} sz={16} col={C.t2} />
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 9, letterSpacing: 2.4, textTransform: "uppercase", color: C.volt, fontWeight: 700 }}>
            {step === "review" ? "Confirm equipment" : "Space scanner"}
          </div>
          <div style={{ fontSize: 17, fontWeight: 600, color: C.t1, marginTop: 2 }}>{title}</div>
        </div>
      </div>

      <input ref={cameraRef} type="file" accept="image/*" capture="environment" multiple hidden
        onChange={e => { void addFiles(e.target.files); e.target.value = ""; }} data-testid="input-scanner-camera" />
      <input ref={libraryRef} type="file" accept="image/*" multiple hidden
        onChange={e => { void addFiles(e.target.files); e.target.value = ""; }} data-testid="input-scanner-library" />

      <div style={{ flex: 1, overflowY: "auto", padding: "20px 18px 28px" }}>
        {step === "choose" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <ScanHero />
            <p style={{ color: C.t3, fontSize: 13, lineHeight: 1.55, margin: "4px 2px 8px" }}>
              Snap 1–4 photos of where you train — a gym floor, your garage, a hotel room. Your coach finds the equipment
              and builds every workout around what's actually there. You can fix anything it gets wrong.
            </p>
            <BigButton primary icon="camera" onClick={() => cameraRef.current?.click()} testId="button-scanner-take-photo" disabled={busyPhotos}>
              {busyPhotos ? "Preparing photos…" : "Take photos"}
            </BigButton>
            <BigButton icon="image" onClick={() => libraryRef.current?.click()} testId="button-scanner-upload" disabled={busyPhotos}>
              Upload from library
            </BigButton>
            <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "10px 0 2px", color: C.t4, fontSize: 10, letterSpacing: 2, textTransform: "uppercase" }}>
              <span style={{ flex: 1, height: 1, background: C.seam }} />or<span style={{ flex: 1, height: 1, background: C.seam }} />
            </div>
            <BigButton icon="check" onClick={() => setStep("review")} testId="button-scanner-manual">
              Pick from a checklist
            </BigButton>
            <Tips />
          </div>
        )}

        {step === "photos" && (
          <div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              {photos.map((p, i) => (
                <div key={i} style={{ position: "relative", aspectRatio: "3 / 4", borderRadius: 14, overflow: "hidden", border: `1px solid ${C.seam}` }}>
                  <img src={p.previewUrl} alt={`Photo ${i + 1}`} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  <button onClick={() => setPhotos(ps => ps.filter((_, j) => j !== i))} aria-label="Remove photo"
                    data-testid={`button-scanner-remove-${i}`}
                    style={{ ...iconBtn, position: "absolute", top: 8, right: 8, background: "rgba(0,0,0,.6)" }}>
                    <Ic n="close" sz={14} col="#fff" />
                  </button>
                </div>
              ))}
              {photos.length < 4 && (
                <button onClick={() => cameraRef.current?.click()} data-testid="button-scanner-add-angle"
                  style={{ aspectRatio: "3 / 4", borderRadius: 14, border: `1px dashed ${C.seamB}`, background: C.ink2, color: C.t3,
                    display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, fontSize: 12, cursor: "pointer" }}>
                  <Ic n="plus" sz={20} col={C.t3} />
                  Add another angle
                </button>
              )}
            </div>
            <p style={{ color: C.t4, fontSize: 12, margin: "14px 2px 18px", lineHeight: 1.5 }}>
              {photos.length} of 4 photos · Different angles catch racks, benches and dumbbells that hide behind each other.
            </p>
            <BigButton primary icon="cpu" onClick={() => scanMutation.mutate()} disabled={!photos.length || scanMutation.isPending} testId="button-scanner-analyze">
              Find my equipment
            </BigButton>
          </div>
        )}

        {step === "analyzing" && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 18, paddingTop: 20 }} data-testid="state-scanner-analyzing">
            {photos[0] && (
              <div style={{ position: "relative", width: "100%", maxWidth: 340, aspectRatio: "3 / 4", borderRadius: 18, overflow: "hidden", border: `1px solid ${tint(C.volt, 40)}` }}>
                <img src={photos[0].previewUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", filter: "saturate(.7) brightness(.8)" }} />
                <div className="aithos-scan-line" style={{ position: "absolute", left: 0, right: 0, height: 2, background: C.volt, boxShadow: `0 0 18px ${C.volt}` }} />
                <style>{`@keyframes aithosScan{0%{top:4%}50%{top:94%}100%{top:4%}}.aithos-scan-line{animation:aithosScan 2.4s ease-in-out infinite}@media (prefers-reduced-motion: reduce){.aithos-scan-line{animation:none;top:50%}}`}</style>
              </div>
            )}
            <div style={{ color: C.t1, fontSize: 16, fontWeight: 600 }}>Scanning your space…</div>
            <div style={{ color: C.t4, fontSize: 12 }}>Looking for racks, benches, weights, machines and cardio</div>
          </div>
        )}

        {step === "error" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingTop: 10 }} data-testid="state-scanner-error">
            <div style={{ background: tint(C.crimson, 10), border: `1px solid ${tint(C.crimson, 35)}`, borderRadius: 14, padding: 14, color: C.t2, fontSize: 13, lineHeight: 1.5 }}>
              {error}
            </div>
            <BigButton primary icon="refresh" onClick={() => setStep(photos.length ? "photos" : "choose")} testId="button-scanner-retry">Try again</BigButton>
            <BigButton icon="check" onClick={() => setStep("review")} testId="button-scanner-error-manual">Pick from a checklist</BigButton>
          </div>
        )}

        {step === "review" && (
          <div data-testid="state-scanner-review">
            {scan && (
              <div style={{ background: C.ink2, border: `1px solid ${tint(C.volt, 30)}`, borderRadius: 16, padding: 14, marginBottom: 18 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <Ic n="cpu" sz={14} col={C.volt} />
                  <span style={{ fontSize: 10, letterSpacing: 2, textTransform: "uppercase", color: C.volt, fontWeight: 700 }}>
                    Found {scan.items.length} item{scan.items.length === 1 ? "" : "s"}
                  </span>
                </div>
                {scan.summary && <div style={{ color: C.t2, fontSize: 13, lineHeight: 1.5 }} data-testid="text-scan-summary">{scan.summary}</div>}
                {scan.items.length === 0 && (
                  <div style={{ color: C.t3, fontSize: 12, marginTop: 6 }}>Nothing obvious showed up — tick what you have below, or try a wider shot.</div>
                )}
              </div>
            )}
            {!scan && (
              <p style={{ color: C.t3, fontSize: 13, lineHeight: 1.5, margin: "0 2px 16px" }}>
                Tick everything you can use here. Bodyweight work is always included.
              </p>
            )}

            {EQUIPMENT_GROUPS.map(g => {
              const tokens = EQUIPMENT_TOKENS.filter(t => t !== "bodyweight" && EQUIPMENT_INFO[t].group === g.id);
              // Detected items float to the top of their group.
              tokens.sort((a, b) => (detected.has(b) ? 1 : 0) - (detected.has(a) ? 1 : 0));
              return (
                <div key={g.id} style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 9, letterSpacing: 2.2, textTransform: "uppercase", color: C.t4, fontWeight: 600, marginBottom: 8 }}>{g.label}</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {tokens.map(t => {
                      const on = selected.has(t);
                      const hit = detected.get(t);
                      return (
                        <button key={t} onClick={() => toggle(t)} aria-pressed={on} data-testid={`chip-equipment-${t}`}
                          title={hit?.detail}
                          style={{
                            display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 12px", borderRadius: 999,
                            border: `1px solid ${on ? C.volt : C.seamB}`, background: on ? tint(C.volt, 16) : "transparent",
                            color: on ? C.t1 : C.t3, fontSize: 13, cursor: "pointer", fontWeight: on ? 600 : 500,
                          }}>
                          {on && <Ic n="check" sz={12} col={C.volt} />}
                          {EQUIPMENT_INFO[t].label}
                          {hit && <span style={{ fontSize: 9, color: hit.confidence >= 0.7 ? C.emerald : C.amber, letterSpacing: 1, fontWeight: 700 }}>
                            {hit.confidence >= 0.7 ? "SEEN" : "MAYBE"}</span>}
                        </button>
                      );
                    })}
                  </div>
                  {tokens.some(t => detected.get(t)?.detail && selected.has(t)) && (
                    <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 3 }}>
                      {tokens.filter(t => detected.get(t)?.detail && selected.has(t)).map(t => (
                        <div key={t} style={{ fontSize: 11, color: C.t4 }}>· {EQUIPMENT_INFO[t].label}: {detected.get(t)!.detail}</div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {persist && (
              <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 16, padding: 14, marginTop: 6, display: "flex", flexDirection: "column", gap: 12 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <span style={{ fontSize: 9, letterSpacing: 2.2, textTransform: "uppercase", color: C.t4, fontWeight: 600 }}>Name this space</span>
                  <input value={name} onChange={e => setName(e.target.value)} maxLength={40} data-testid="input-space-name"
                    style={{ background: C.ink, border: `1px solid ${C.seamB}`, borderRadius: 10, padding: "10px 12px", color: C.t1, fontSize: 15 }} />
                </label>
                <Toggle on={saveSpace} onChange={setSaveSpace} testId="toggle-save-space"
                  label="Save as a space" sub="Switch between spaces (home, gym, hotel) with one tap." />
                <Toggle on={updateProfile} onChange={setUpdateProfile} testId="toggle-update-profile"
                  label="Make this my main equipment" sub="Your AI programs and coach will plan around it." />
              </div>
            )}
          </div>
        )}
      </div>

      {step === "review" && (
        <div style={{ padding: "12px 18px 16px", borderTop: `1px solid ${C.seam}`, background: C.ink }}>
          <BigButton primary icon="arrow" onClick={() => saveMutation.mutate(Array.from(selected))}
            disabled={saveMutation.isPending} testId="button-scanner-confirm">
            {saveMutation.isPending ? "Saving…" : selected.size ? `Use these ${selected.size} item${selected.size === 1 ? "" : "s"}` : "Bodyweight only"}
          </BigButton>
        </div>
      )}
    </div>
  );
}

// ─── Bits ──────────────────────────────────────────────────────────────
const iconBtn: CSSProperties = {
  width: 36, height: 36, borderRadius: 999, border: `1px solid ${C.seam}`, background: "transparent",
  display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0,
};

/** Kept as a named export for callers; all icons now live in lib/volt PATHS. */
export function ScanIcon({ n, sz = 16, col = C.t2 }: { n: string; sz?: number; col?: string }) {
  return <Ic n={n} sz={sz} col={col} />;
}

function BigButton({ children, onClick, primary, icon, disabled, testId }: {
  children: ReactNode; onClick: () => void; primary?: boolean; icon?: string; disabled?: boolean; testId?: string;
}) {
  return (
    <button onClick={onClick} disabled={disabled} data-testid={testId}
      style={{
        width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 10,
        padding: "15px 16px", borderRadius: 14, fontSize: 15, fontWeight: 600, cursor: disabled ? "default" : "pointer",
        background: primary ? C.volt : C.ink2, color: primary ? "#0b0b0d" : C.t1,
        border: primary ? "none" : `1px solid ${C.seamB}`, opacity: disabled ? 0.55 : 1,
      }}>
      {icon && <ScanIcon n={icon} sz={17} col={primary ? "#0b0b0d" : C.t2} />}
      {children}
    </button>
  );
}

function Toggle({ on, onChange, label, sub, testId }: { on: boolean; onChange: (v: boolean) => void; label: string; sub: string; testId: string }) {
  return (
    <button onClick={() => onChange(!on)} aria-pressed={on} data-testid={testId}
      style={{ display: "flex", alignItems: "center", gap: 12, background: "transparent", border: "none", padding: 0, textAlign: "left", cursor: "pointer" }}>
      <span style={{ flex: 1 }}>
        <span style={{ display: "block", color: C.t1, fontSize: 14, fontWeight: 500 }}>{label}</span>
        <span style={{ display: "block", color: C.t4, fontSize: 12, marginTop: 2 }}>{sub}</span>
      </span>
      <span style={{ width: 42, height: 24, borderRadius: 999, background: on ? C.volt : C.ink4, position: "relative", transition: "background .2s", flexShrink: 0 }}>
        <span style={{ position: "absolute", top: 3, left: on ? 21 : 3, width: 18, height: 18, borderRadius: 999, background: on ? "#0b0b0d" : C.t3, transition: "left .2s" }} />
      </span>
    </button>
  );
}

function ScanHero() {
  return (
    <div style={{
      position: "relative", height: 150, borderRadius: 18, overflow: "hidden",
      background: `radial-gradient(120% 90% at 50% 110%, ${tint(C.volt, 22)}, transparent 60%), ${C.ink2}`,
      border: `1px solid ${C.seam}`, display: "flex", alignItems: "center", justifyContent: "center",
    }}>
      {/* viewfinder corners */}
      {[0, 1, 2, 3].map(i => (
        <span key={i} style={{
          position: "absolute", width: 22, height: 22,
          top: i < 2 ? 16 : undefined, bottom: i >= 2 ? 16 : undefined,
          left: i % 2 === 0 ? 16 : undefined, right: i % 2 === 1 ? 16 : undefined,
          borderTop: i < 2 ? `2px solid ${C.volt}` : undefined, borderBottom: i >= 2 ? `2px solid ${C.volt}` : undefined,
          borderLeft: i % 2 === 0 ? `2px solid ${C.volt}` : undefined, borderRight: i % 2 === 1 ? `2px solid ${C.volt}` : undefined,
          borderRadius: 4, opacity: 0.85,
        }} />
      ))}
      <svg width="120" height="64" viewBox="0 0 120 64" fill="none" stroke={C.t2} strokeWidth="2" strokeLinecap="round" aria-hidden>
        {/* dumbbell */}
        <rect x="10" y="22" width="8" height="20" rx="2" /><rect x="18" y="26" width="5" height="12" rx="1.5" />
        <path d="M23 32h20" /><rect x="43" y="26" width="5" height="12" rx="1.5" /><rect x="48" y="22" width="8" height="20" rx="2" />
        {/* kettlebell */}
        <path d="M80 26c0-6 4-10 10-10s10 4 10 10" /><circle cx="90" cy="40" r="13" />
      </svg>
    </div>
  );
}

function Tips() {
  return (
    <div style={{ marginTop: 10, padding: 14, borderRadius: 14, background: C.ink2, border: `1px solid ${C.seam}` }}>
      <div style={{ fontSize: 9, letterSpacing: 2.2, textTransform: "uppercase", color: C.t4, fontWeight: 600, marginBottom: 8 }}>For the best scan</div>
      {["Shoot from a corner so you see most of the room", "Turn the lights on — dim photos miss small kit", "Add a close-up of the dumbbell rack or bands"].map(t => (
        <div key={t} style={{ display: "flex", gap: 8, color: C.t3, fontSize: 12, lineHeight: 1.6 }}>
          <span style={{ color: C.volt }}>·</span>{t}
        </div>
      ))}
    </div>
  );
}

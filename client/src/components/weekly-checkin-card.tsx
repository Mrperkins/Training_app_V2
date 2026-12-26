import { useState, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useUnits } from "@/hooks/use-units";
import { kgToLb } from "@/lib/units";
import { useToast } from "@/hooks/use-toast";
import { C, Ic, Label, tint } from "@/lib/volt";

interface CoachCheckin {
  id: number;
  coachUserId: string;
  athleteUserId: string;
  sentAt: string;
  customNote: string | null;
  status: string;
}

function ScaleRow({
  label, icon, value, onChange,
  lowLabel, highLabel, color,
  testIdPrefix,
}: {
  label: string;
  icon: string;
  value: number | null;
  onChange: (v: number) => void;
  lowLabel: string;
  highLabel: string;
  color: string;
  testIdPrefix: string;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <Ic n={icon} sz={11} col={color} />
        <Label>{label}</Label>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(5,1fr)", gap: 6 }}>
        {[1, 2, 3, 4, 5].map(n => (
          <button
            key={n}
            data-testid={`button-${testIdPrefix}-${n}`}
            onClick={() => onChange(n)}
            style={{
              background: value === n ? color : C.ink4,
              border: `1px solid ${value === n ? color : C.seam}`,
              borderRadius: 8, padding: "8px 0",
              fontFamily: "var(--font-display)", fontWeight: 700,
              fontSize: 14, color: value === n ? "#000" : C.t3,
              cursor: "pointer", transition: "all 0.15s",
            }}
          >
            {n}
          </button>
        ))}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <span style={{ color: C.t5, fontSize: 9, fontFamily: "var(--font-sans)" }}>{lowLabel}</span>
        <span style={{ color: C.t5, fontSize: 9, fontFamily: "var(--font-sans)" }}>{highLabel}</span>
      </div>
    </div>
  );
}

export function WeeklyCheckinCard() {
  const { toast } = useToast();
  const { weightUnit } = useUnits();
  const { data: pending, isLoading } = useQuery<CoachCheckin[]>({
    queryKey: ["/api/checkins/pending"],
  });

  const [adherence, setAdherence] = useState<number | null>(null);
  const [energy, setEnergy] = useState<number | null>(null);
  const [weight, setWeight] = useState("");
  const [notes, setNotes] = useState("");
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoName, setPhotoName] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast({ title: "Please select an image file", variant: "destructive" });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: "Image must be under 5 MB", variant: "destructive" });
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      setPhotoUrl(ev.target?.result as string);
      setPhotoName(file.name);
    };
    reader.readAsDataURL(file);
  };

  const respondMutation = useMutation({
    mutationFn: async (checkinId: number) => {
      const res = await apiRequest("POST", `/api/checkins/${checkinId}/respond`, {
        adherenceScore: adherence,
        energyScore: energy,
        bodyWeightLb: weight ? Math.round((weightUnit === "kg" ? kgToLb(parseFloat(weight)) : parseFloat(weight)) * 10) / 10 : null,
        notes: notes.trim() || null,
        photoUrl: photoUrl ?? null,
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/checkins/pending"] });
      toast({ title: "Check-in submitted!", description: "Your coach has been notified." });
      setAdherence(null);
      setEnergy(null);
      setWeight("");
      setNotes("");
      setPhotoUrl(null);
      setPhotoName(null);
    },
    onError: (e: Error) => toast({ title: "Could not submit", description: e.message, variant: "destructive" }),
  });

  if (isLoading || !pending || pending.length === 0) return null;

  const checkin = pending[0];
  const canSubmit = adherence != null && energy != null;

  return (
    <div style={{ animation: "fadeUp 0.46s ease" }}>
      <div
        data-testid="card-weekly-checkin"
        style={{
          background: C.ink2,
          borderRadius: 12,
          border: `1px solid ${C.seam}`,
          borderTop: `3px solid ${C.orchid}`,
          overflow: "hidden",
        }}
      >
        <div style={{ padding: "14px 16px 16px", display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{
              width: 30, height: 30, borderRadius: 8,
              background: tint(C.orchid, 10), border: `1px solid ${tint(C.orchid, 20)}`,
              display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
            }}>
              <Ic n="calendar" sz={14} col={C.orchid} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <Label color={C.orchid}>Coach Weekly Check-In</Label>
              <div style={{ color: C.t4, fontSize: 10, marginTop: 2, fontFamily: "var(--font-sans)" }}>
                Your coach wants to hear from you
              </div>
            </div>
          </div>

          {checkin.customNote && (
            <div style={{
              background: tint(C.orchid, 5),
              border: `1px solid ${tint(C.orchid, 15)}`,
              borderRadius: 8, padding: "10px 12px",
            }}>
              <div style={{ color: C.t4, fontSize: 9, letterSpacing: 1.5, textTransform: "uppercase", fontFamily: "var(--font-sans)", marginBottom: 4 }}>Note from your coach</div>
              <div data-testid="text-coach-checkin-note" style={{ color: C.t2, fontSize: 13, lineHeight: 1.45, fontFamily: "var(--font-sans)" }}>
                {checkin.customNote}
              </div>
            </div>
          )}

          <ScaleRow
            label="Program Adherence This Week"
            icon="check"
            value={adherence}
            onChange={setAdherence}
            lowLabel="Missed most"
            highLabel="Hit every session"
            color={C.volt}
            testIdPrefix="adherence"
          />

          <ScaleRow
            label="Energy This Week"
            icon="activity"
            value={energy}
            onChange={setEnergy}
            lowLabel="Drained"
            highLabel="Charged"
            color={C.emerald}
            testIdPrefix="checkin-energy"
          />

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <Label>Body Weight (optional)</Label>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <input
                type="number"
                step="0.1"
                inputMode="decimal"
                value={weight}
                onChange={e => setWeight(e.target.value)}
                placeholder={weightUnit === "kg" ? "e.g. 78.2" : "e.g. 172.5"}
                aria-label={`Body weight in ${weightUnit}`}
                data-testid="input-checkin-weight"
                style={{
                  width: 100,
                  background: C.ink4, border: `1px solid ${C.seam}`,
                  borderRadius: 8, padding: "8px 10px",
                  color: C.t1, fontSize: 14, outline: "none",
                  fontFamily: "var(--font-display)", fontWeight: 600,
                }}
              />
              <span style={{ color: C.t4, fontSize: 12, fontFamily: "var(--font-sans)" }}>{weightUnit}</span>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <Label>Notes for your coach (optional)</Label>
            <textarea
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Anything your coach should know this week…"
              data-testid="input-checkin-notes"
              rows={3}
              style={{
                background: C.ink4, border: `1px solid ${C.seam}`,
                borderRadius: 8, padding: "10px 12px",
                color: C.t1, fontSize: 13, outline: "none",
                fontFamily: "var(--font-sans)", lineHeight: 1.5,
                resize: "vertical", width: "100%", boxSizing: "border-box",
              }}
            />
          </div>

          {/* Photo upload */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <Label>Progress Photo (optional)</Label>
            {photoUrl ? (
              <div style={{ position: "relative", display: "inline-block" }}>
                <img
                  src={photoUrl}
                  alt="Progress photo preview"
                  data-testid="img-checkin-photo-preview"
                  style={{
                    width: "100%", maxHeight: 180, objectFit: "cover",
                    borderRadius: 8, border: `1px solid ${C.seam}`,
                  }}
                />
                <button
                  onClick={() => { setPhotoUrl(null); setPhotoName(null); if (fileRef.current) fileRef.current.value = ""; }}
                  data-testid="button-remove-checkin-photo"
                  style={{
                    position: "absolute", top: 6, right: 6,
                    background: "rgba(0,0,0,0.65)", border: "none", borderRadius: 6,
                    color: "#fff", fontSize: 10, padding: "3px 8px",
                    cursor: "pointer", fontFamily: "var(--font-sans)", fontWeight: 600,
                  }}
                >
                  Remove
                </button>
                {photoName && (
                  <div style={{ color: C.t4, fontSize: 10, marginTop: 4, fontFamily: "var(--font-sans)" }}>{photoName}</div>
                )}
              </div>
            ) : (
              <button
                onClick={() => fileRef.current?.click()}
                data-testid="button-upload-checkin-photo"
                style={{
                  background: C.ink4, border: `1px dashed ${C.seam}`,
                  borderRadius: 8, padding: "14px 0",
                  display: "flex", flexDirection: "column", alignItems: "center", gap: 6,
                  cursor: "pointer", width: "100%",
                }}
              >
                <Ic n="person" sz={16} col={C.t4} />
                <span style={{ color: C.t4, fontSize: 11, fontFamily: "var(--font-sans)" }}>Tap to attach a progress photo</span>
              </button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePhotoSelect}
              data-testid="input-checkin-photo-file"
              style={{ display: "none" }}
            />
          </div>

          <button
            data-testid="button-submit-checkin"
            disabled={!canSubmit || respondMutation.isPending}
            onClick={() => respondMutation.mutate(checkin.id)}
            style={{
              background: canSubmit ? C.orchid : C.ink4,
              color: canSubmit ? "#fff" : C.t4,
              border: "none", borderRadius: 8,
              padding: "12px 0", width: "100%",
              fontFamily: "var(--font-display)", fontWeight: 700,
              fontSize: 13, letterSpacing: "0.06em", textTransform: "uppercase",
              cursor: canSubmit ? "pointer" : "not-allowed",
              transition: "all 0.15s",
            }}
          >
            {respondMutation.isPending ? "Submitting…" : "Submit Check-In"}
          </button>
        </div>
      </div>
    </div>
  );
}

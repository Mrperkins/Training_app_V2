import { useState, useMemo } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Textarea } from "@/components/ui/textarea";
import { C, Ic, Label, Dots, tint } from "@/lib/volt";
import type { CoachAvailability } from "@shared/schema";

interface BookSessionModalProps {
  coachUserId: string;
  coachName: string;
  rateCents?: number | null;
  accent?: string;
  disabled?: boolean;
  disabledReason?: string;
  onClose: () => void;
  onSuccess?: () => void;
}

const OVERLAY: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  background: "rgba(0,0,0,0.72)",
  zIndex: 200,
  display: "flex",
  alignItems: "flex-end",
  justifyContent: "center",
};

const SHEET: React.CSSProperties = {
  width: "100%",
  maxWidth: 512,
  background: C.ink2,
  borderRadius: "16px 16px 0 0",
  padding: "24px 20px 36px",
  display: "flex",
  flexDirection: "column",
  gap: 16,
  borderTop: `1px solid ${C.seam}`,
  maxHeight: "90vh",
  overflowY: "auto",
};

const RADIO_ROW: React.CSSProperties = {
  display: "flex",
  gap: 8,
};

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function fmtHour(h: number) {
  if (h === 0) return "12:00 AM";
  if (h === 12) return "12:00 PM";
  return h < 12 ? `${h}:00 AM` : `${h - 12}:00 PM`;
}

interface TimeSlot {
  date: Date;
  label: string;
  isoString: string;
}

function generateUpcomingSlots(availability: CoachAvailability[], daysAhead = 21): TimeSlot[] {
  const slots: TimeSlot[] = [];
  const now = new Date();
  now.setSeconds(0, 0);

  for (let d = 0; d < daysAhead; d++) {
    const date = new Date(now);
    date.setDate(now.getDate() + d);
    const dow = date.getDay();
    const windowsForDay = availability.filter((a) => a.dayOfWeek === dow);
    for (const window of windowsForDay) {
      for (let h = window.startHour; h < window.endHour; h++) {
        const slotDate = new Date(date);
        slotDate.setHours(h, 0, 0, 0);
        if (slotDate <= now) continue;
        const dayLabel = d === 0 ? "Today" : d === 1 ? "Tomorrow" : `${DAY_NAMES[dow]}, ${MONTH_NAMES[slotDate.getMonth()]} ${slotDate.getDate()}`;
        slots.push({
          date: slotDate,
          label: `${dayLabel} · ${fmtHour(h)}`,
          isoString: slotDate.toISOString(),
        });
      }
    }
  }
  return slots;
}

interface ValidatedDiscount {
  id: number;
  code: string;
  discountType: "percent" | "fixed";
  discountValue: number;
  discountCents: number;
  finalCents: number;
}

export function BookSessionModal({
  coachUserId,
  coachName,
  rateCents,
  accent = C.volt,
  disabled = false,
  disabledReason,
  onClose,
  onSuccess,
}: BookSessionModalProps) {
  const { toast } = useToast();
  const [sessionType, setSessionType] = useState<"online" | "inperson">("online");
  const [note, setNote] = useState("");
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [discountInput, setDiscountInput] = useState("");
  const [appliedDiscount, setAppliedDiscount] = useState<ValidatedDiscount | null>(null);

  const { data: availabilityData, isLoading: availLoading } = useQuery<CoachAvailability[]>({
    queryKey: ["/api/availability", coachUserId],
  });

  const upcomingSlots = useMemo(
    () => (availabilityData ? generateUpcomingSlots(availabilityData) : []),
    [availabilityData]
  );

  const hasAvailability = availabilityData && availabilityData.length > 0;

  const validateDiscount = useMutation({
    mutationFn: async (rawCode: string) => {
      const code = rawCode.trim();
      if (!code) throw new Error("Enter a discount code");
      if (!rateCents || rateCents <= 0) throw new Error("This coach hasn't set a paid rate");
      const res = await apiRequest("POST", `/api/coach/${coachUserId}/discount-codes/validate`, {
        code,
        amountCents: rateCents,
      });
      return (await res.json()) as ValidatedDiscount;
    },
    onSuccess: (d) => {
      setAppliedDiscount(d);
      const savings = (d.discountCents / 100).toFixed(2);
      toast({ title: "Discount applied", description: `You saved $${savings}.` });
    },
    onError: (e: Error) => {
      setAppliedDiscount(null);
      toast({ title: "Code rejected", description: e.message.replace(/^\d+:\s*/, ""), variant: "destructive" });
    },
  });

  const effectiveCents = appliedDiscount ? appliedDiscount.finalCents : (rateCents ?? 0);

  const bookMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/sessions", {
        coachUserId,
        type: sessionType,
        note: note.trim() || undefined,
        scheduledAt: selectedSlot || undefined,
      });
      const session = await res.json();

      // If this coach has a rate, redirect athlete to Stripe checkout.
      // Only skip the payment step if Stripe is explicitly unconfigured (502).
      // Any other error (auth, network, etc.) re-throws so the outer onError
      // handler surfaces it and prevents a silently-unpaid booking.
      if (session.rateCents && session.rateCents > 0) {
        let checkoutErr: Error | null = null;
        try {
          const checkoutBody: { discountCode?: string } = {};
          if (appliedDiscount) checkoutBody.discountCode = appliedDiscount.code;
          const checkoutRes = await apiRequest("POST", `/api/sessions/${session.id}/checkout`, checkoutBody);
          const { url } = await checkoutRes.json();
          if (url) return { checkoutUrl: url };
        } catch (e: unknown) {
          checkoutErr = e instanceof Error ? e : new Error(String(e));
        }
        // 502 means Stripe is not yet configured — silently fall through
        if (checkoutErr && !checkoutErr.message.startsWith("502:")) {
          throw checkoutErr;
        }
      }
      return { checkoutUrl: null };
    },
    onSuccess: ({ checkoutUrl }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/sessions"] });
      if (checkoutUrl) {
        window.location.href = checkoutUrl;
        return;
      }
      toast({ title: "Request sent!", description: `${coachName} will confirm your session.` });
      onSuccess?.();
      onClose();
    },
    onError: (e: Error) => {
      toast({ title: "Couldn't book session", description: e.message, variant: "destructive" });
    },
  });

  function TypeBtn({ val, label }: { val: "online" | "inperson"; label: string }) {
    const active = sessionType === val;
    return (
      <button
        type="button"
        onClick={() => setSessionType(val)}
        data-testid={`radio-session-type-${val}`}
        style={{
          flex: 1,
          padding: "10px 0",
          borderRadius: 8,
          border: `1.5px solid ${active ? accent : C.seam}`,
          background: active ? tint(accent, 12) : C.ink3,
          color: active ? accent : C.t3,
          fontFamily: "'Rajdhani',sans-serif",
          fontWeight: 700,
          fontSize: 13,
          letterSpacing: "0.06em",
          textTransform: "uppercase",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
        }}
      >
        <Ic n={val === "online" ? "cpu" : "map"} sz={13} col={active ? accent : C.t4} />
        {label}
      </button>
    );
  }

  // Allow submission if: not disabled, AND (no availability set OR no upcoming slots exist OR a slot is chosen)
  const canSubmit = !disabled && (!hasAvailability || upcomingSlots.length === 0 || selectedSlot !== null);

  return (
    <div style={OVERLAY} onClick={onClose} data-testid="modal-book-session">
      <div style={SHEET} onClick={(e) => e.stopPropagation()}>
        {/* Bar + title */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
          <div style={{ width: 36, height: 3, borderRadius: 2, background: C.seam }} />
          <div style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div>
              <Label color={accent}>Book a Session</Label>
              <p
                style={{
                  fontFamily: "'Rajdhani',sans-serif",
                  fontWeight: 700,
                  fontSize: 20,
                  color: C.t1,
                  marginTop: 2,
                }}
              >
                {coachName}
              </p>
              {rateCents && (
                <p style={{ fontSize: 11, color: C.t4, marginTop: 2 }} data-testid="text-modal-rate">
                  from ${Math.round(rateCents / 100)} / session
                </p>
              )}
              {disabled && disabledReason && (
                <p style={{ fontSize: 11, color: C.amber, marginTop: 4, fontWeight: 600 }} data-testid="text-modal-disabled-reason">
                  {disabledReason}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              style={{ background: "none", border: "none", cursor: "pointer", padding: 4 }}
              data-testid="button-close-book-modal"
            >
              <Ic n="close" sz={18} col={C.t3} />
            </button>
          </div>
        </div>

        {/* Session type */}
        <div>
          <Label style={{ marginBottom: 8 }}>Session type</Label>
          <div style={RADIO_ROW}>
            <TypeBtn val="online" label="Online" />
            <TypeBtn val="inperson" label="In-Person" />
          </div>
        </div>

        {/* Time slot picker */}
        <div>
          <Label style={{ marginBottom: 8 }}>
            {hasAvailability ? "Pick a time slot" : "Available times"}
          </Label>
          {availLoading ? (
            <div style={{ display: "flex", justifyContent: "center", padding: 12 }}>
              <Dots color={C.t4} />
            </div>
          ) : !hasAvailability ? (
            <div
              style={{
                padding: "10px 14px",
                borderRadius: 8,
                background: C.ink3,
                border: `1px solid ${C.seam}`,
                fontSize: 12,
                color: C.t4,
              }}
              data-testid="text-no-availability"
            >
              This coach hasn't set their schedule yet. They'll confirm a time when they accept your request.
            </div>
          ) : upcomingSlots.length === 0 ? (
            <div
              style={{
                padding: "10px 14px",
                borderRadius: 8,
                background: C.ink3,
                border: `1px solid ${C.seam}`,
                fontSize: 12,
                color: C.t4,
              }}
              data-testid="text-no-slots"
            >
              No available slots in the next 3 weeks. The coach can still confirm a custom time.
            </div>
          ) : (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 6,
                maxHeight: 200,
                overflowY: "auto",
                paddingRight: 4,
              }}
              data-testid="list-time-slots"
            >
              {upcomingSlots.map((slot) => {
                const active = selectedSlot === slot.isoString;
                return (
                  <button
                    key={slot.isoString}
                    type="button"
                    onClick={() => setSelectedSlot(active ? null : slot.isoString)}
                    data-testid={`slot-option-${slot.isoString}`}
                    style={{
                      padding: "9px 14px",
                      borderRadius: 8,
                      border: `1.5px solid ${active ? accent : C.seam}`,
                      background: active ? tint(accent, 12) : C.ink3,
                      color: active ? accent : C.t2,
                      fontFamily: "'DM Sans',sans-serif",
                      fontSize: 13,
                      fontWeight: active ? 600 : 400,
                      cursor: "pointer",
                      textAlign: "left",
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <Ic n="calendar" sz={12} col={active ? accent : C.t4} />
                    {slot.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Note */}
        <div>
          <Label style={{ marginBottom: 8 }}>Note to coach (optional)</Label>
          <Textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Goals, availability, anything you'd like them to know…"
            rows={3}
            className="resize-none"
            style={{ background: C.ink3, border: `1px solid ${C.seam}`, color: C.t1, borderRadius: 8 }}
            data-testid="input-session-note"
          />
        </div>

        {/* Discount code — only when coach has a paid rate */}
        {rateCents && rateCents > 0 && (
          <div>
            <Label style={{ marginBottom: 8 }}>Discount code (optional)</Label>
            {appliedDiscount ? (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "10px 12px",
                  borderRadius: 8,
                  border: `1.5px solid ${accent}`,
                  background: tint(accent, 12),
                }}
                data-testid="status-discount-applied"
              >
                <Ic n="check" sz={14} col={accent} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{
                    fontSize: 12, fontWeight: 700, color: accent,
                    fontFamily: "'Rajdhani',sans-serif", letterSpacing: "0.06em", textTransform: "uppercase",
                  }}>
                    {appliedDiscount.code}
                  </div>
                  <div style={{ fontSize: 11, color: C.t3, marginTop: 1 }}>
                    {appliedDiscount.discountType === "percent"
                      ? `${appliedDiscount.discountValue}% off`
                      : `$${(appliedDiscount.discountValue / 100).toFixed(2)} off`}
                    {" · You pay $"}{(appliedDiscount.finalCents / 100).toFixed(2)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => { setAppliedDiscount(null); setDiscountInput(""); }}
                  data-testid="button-discount-clear"
                  style={{ background: "none", border: "none", cursor: "pointer", padding: 4 }}
                >
                  <Ic n="close" sz={14} col={C.t3} />
                </button>
              </div>
            ) : (
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  type="text"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value.toUpperCase())}
                  placeholder="Enter code"
                  data-testid="input-discount-code"
                  style={{
                    flex: 1,
                    padding: "10px 12px",
                    borderRadius: 8,
                    border: `1px solid ${C.seam}`,
                    background: C.ink3,
                    color: C.t1,
                    fontFamily: "'DM Sans',sans-serif",
                    fontSize: 13,
                    letterSpacing: "0.04em",
                    textTransform: "uppercase",
                    outline: "none",
                  }}
                />
                <button
                  type="button"
                  onClick={() => discountInput.trim() && validateDiscount.mutate(discountInput)}
                  disabled={!discountInput.trim() || validateDiscount.isPending}
                  data-testid="button-discount-apply"
                  style={{
                    padding: "0 16px",
                    borderRadius: 8,
                    border: `1px solid ${C.seam}`,
                    background: !discountInput.trim() ? C.ink4 : C.ink3,
                    color: !discountInput.trim() ? C.t5 : C.t2,
                    fontFamily: "'Rajdhani',sans-serif",
                    fontSize: 12,
                    fontWeight: 700,
                    letterSpacing: "0.06em",
                    textTransform: "uppercase",
                    cursor: !discountInput.trim() ? "not-allowed" : "pointer",
                  }}
                >
                  {validateDiscount.isPending ? <Dots color={C.t4} /> : "Apply"}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Submit */}
        <button
          type="button"
          onClick={() => canSubmit && bookMutation.mutate()}
          disabled={!canSubmit || bookMutation.isPending}
          data-testid="button-submit-book-session"
          style={{
            width: "100%",
            padding: "13px 0",
            borderRadius: 8,
            border: "none",
            background: !canSubmit || bookMutation.isPending ? C.ink4 : accent,
            color: !canSubmit || bookMutation.isPending ? C.t4 : C.ink,
            fontFamily: "'Rajdhani',sans-serif",
            fontWeight: 700,
            fontSize: 14,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            cursor: (!canSubmit || bookMutation.isPending) ? "not-allowed" : "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
          }}
        >
          {bookMutation.isPending ? (
            <Dots color={C.t3} />
          ) : (
            <>
              <Ic n={rateCents ? "scale" : "calendar"} sz={15} col={!canSubmit ? C.t4 : C.ink} />
              {hasAvailability && upcomingSlots.length > 0 && !selectedSlot
                ? "Select a Time Slot"
                : rateCents
                ? `Pay $${(effectiveCents / 100).toFixed(2)} & Request`
                : "Request Session"}
            </>
          )}
        </button>

        <p style={{ fontSize: 10, color: C.t5, textAlign: "center" }}>
          {rateCents
            ? `You'll be redirected to secure checkout to pay $${(effectiveCents / 100).toFixed(2)}${appliedDiscount ? ` (${appliedDiscount.code} applied)` : ""}. ${coachName} confirms once payment clears.`
            : selectedSlot
            ? `Requesting ${upcomingSlots.find((s) => s.isoString === selectedSlot)?.label ?? "selected slot"} — ${coachName} will confirm.`
            : `${coachName} will confirm your request with a time and details.`}
        </p>
      </div>
    </div>
  );
}

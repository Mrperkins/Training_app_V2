import { useState, useMemo } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Textarea } from "@/components/ui/textarea";
import { C, Ic, Label, Dots, tint } from "@/lib/volt";
import { asDate } from "@/lib/dates";
import { sessionPriceLabel } from "@shared/coach-session-price";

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
  // Bottom padding includes the iOS home-indicator safe area so the primary
  // "Book session" button sits above the indicator on iPhones.
  padding: "24px 20px calc(36px + env(safe-area-inset-bottom, 0px))",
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

const DAY_NAMES_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const SLOT_DURATION_MIN = 60;

// Task #260 — booking-info envelope returned by GET /api/coach/:coachUserId/booking-info.
// Bundles the coach's weekly availability with already-booked sessions and the two
// new scheduling rules so the calendar can compute green/grey slots locally.
interface BookedSlot {
  scheduledAt: string;
  durationMinutes: number;
}
interface AvailabilityWindow {
  dayOfWeek: number;
  startHour: number;
  endHour: number;
}
interface BookingInfo {
  availability: AvailabilityWindow[];
  bookedSlots: BookedSlot[];
  bufferMinutes: number;
  minLeadHours: number;
}

function fmtHour(h: number) {
  if (h === 0) return "12:00 AM";
  if (h === 12) return "12:00 PM";
  if (h === 24) return "12:00 AM";
  return h < 12 ? `${h}:00 AM` : `${h - 12}:00 PM`;
}

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function startOfWeek(d: Date): Date {
  const x = startOfDay(d);
  x.setDate(x.getDate() - x.getDay());
  return x;
}

function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

interface DaySlot {
  hour: number;
  isoString: string;
  available: boolean;
  reason?: "past" | "lead" | "booked" | "buffer";
}

// Build the full list of slots for `day`, applying availability windows,
// minLeadHours, and bufferMinutes vs. bookedSlots. A slot is `available`
// only when ALL three checks pass.
function buildDaySlots(
  day: Date,
  info: BookingInfo,
): DaySlot[] {
  const dow = day.getDay();
  const windows = info.availability.filter((w) => w.dayOfWeek === dow);
  if (windows.length === 0) return [];

  const now = new Date();
  const leadCutoff = new Date(now.getTime() + info.minLeadHours * 60 * 60 * 1000);
  const bufferMs = info.bufferMinutes * 60 * 1000;

  const booked = info.bookedSlots.map((b) => {
    const start = new Date(b.scheduledAt);
    const end = new Date(start.getTime() + b.durationMinutes * 60 * 1000);
    return { start, end };
  });

  const slots: DaySlot[] = [];
  const seen = new Set<number>();
  for (const w of windows) {
    for (let h = w.startHour; h < w.endHour; h++) {
      if (seen.has(h)) continue;
      seen.add(h);
      const slotStart = asDate(day);
      slotStart.setHours(h, 0, 0, 0);
      const slotEnd = new Date(slotStart.getTime() + SLOT_DURATION_MIN * 60 * 1000);

      let reason: DaySlot["reason"] | undefined;
      if (slotEnd <= now) {
        reason = "past";
      } else if (slotStart < leadCutoff) {
        reason = "lead";
      } else {
        // Buffer-aware overlap. A slot overlaps a booking if the booking
        // starts before slotEnd+buffer AND ends after slotStart-buffer.
        for (const b of booked) {
          if (
            b.start.getTime() < slotEnd.getTime() + bufferMs &&
            b.end.getTime() > slotStart.getTime() - bufferMs
          ) {
            // Direct overlap (no buffer applied) is "booked"; otherwise "buffer".
            const directOverlap =
              b.start.getTime() < slotEnd.getTime() &&
              b.end.getTime() > slotStart.getTime();
            reason = directOverlap ? "booked" : "buffer";
            break;
          }
        }
      }

      slots.push({
        hour: h,
        isoString: slotStart.toISOString(),
        available: !reason,
        reason,
      });
    }
  }
  slots.sort((a, b) => a.hour - b.hour);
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

  // Week strip state — `weekStart` always points at Sunday of the visible week.
  // Initialize to the current week so today is in view by default.
  const today = useMemo(() => startOfDay(new Date()), []);
  const [weekStart, setWeekStart] = useState<Date>(() => startOfWeek(new Date()));
  const [selectedDay, setSelectedDay] = useState<Date>(() => startOfDay(new Date()));

  // Cap how far ahead athletes can browse to align with the server's 28d
  // booking-info window.
  const MAX_DAYS_AHEAD = 28;
  const maxDay = useMemo(() => addDays(today, MAX_DAYS_AHEAD - 1), [today]);

  const { data: bookingInfo, isLoading: bookingLoading } = useQuery<BookingInfo>({
    queryKey: ["/api/coach", coachUserId, "booking-info"],
  });

  const hasAvailability = !!bookingInfo && bookingInfo.availability.length > 0;

  const daySlots = useMemo(() => {
    if (!bookingInfo) return [];
    return buildDaySlots(selectedDay, bookingInfo);
  }, [bookingInfo, selectedDay]);

  // Days in the visible week (Sun..Sat). Each day reports whether it has any
  // availability window so the strip can dim closed days.
  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(weekStart, i);
      const dow = d.getDay();
      const hasWindow = !!bookingInfo?.availability.some((w) => w.dayOfWeek === dow);
      const inRange = d >= today && d <= maxDay;
      return { date: d, hasWindow, inRange };
    });
  }, [weekStart, bookingInfo, today, maxDay]);

  const canPrevWeek = addDays(weekStart, -7) >= startOfWeek(today);
  const canNextWeek = addDays(weekStart, 7) <= maxDay;

  // Helper: when the visible week changes via prev/next, the previously
  // selected day is no longer in the strip. Auto-select the first in-range
  // day of the new week (preferring one with availability) so the slot grid
  // below stays in sync with the week the user is looking at.
  const goToWeek = (newWeekStart: Date) => {
    setWeekStart(newWeekStart);
    const candidates = Array.from({ length: 7 }, (_, i) => addDays(newWeekStart, i))
      .filter((d) => d >= today && d <= maxDay);
    if (candidates.length === 0) return;
    const dow = (d: Date) => d.getDay();
    const open = candidates.find((d) =>
      bookingInfo?.availability.some((w) => w.dayOfWeek === dow(d))
    );
    setSelectedDay(open ?? candidates[0]);
    setSelectedSlot(null);
  };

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
          fontFamily: "var(--font-display)",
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

  // Allow submission if not disabled AND (no availability set OR a slot is chosen).
  const canSubmit = !disabled && (!hasAvailability || selectedSlot !== null);

  const selectedSlotLabel = useMemo(() => {
    if (!selectedSlot) return null;
    const d = new Date(selectedSlot);
    return `${DAY_NAMES_SHORT[d.getDay()]}, ${MONTH_NAMES[d.getMonth()]} ${d.getDate()} · ${fmtHour(d.getHours())}`;
  }, [selectedSlot]);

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
                  fontFamily: "var(--font-display)",
                  fontWeight: 700,
                  fontSize: 20,
                  color: C.t1,
                  marginTop: 2,
                }}
              >
                {coachName}
              </p>
              {rateCents != null && (
                <p style={{ fontSize: 11, color: C.t4, marginTop: 2 }} data-testid="text-modal-rate">
                  {sessionPriceLabel(rateCents)}
                </p>
              )}
              {disabled && disabledReason && (
                <p style={{ fontSize: 11, color: C.amber, marginTop: 4, fontWeight: 600 }} data-testid="text-modal-disabled-reason">
                  {disabledReason}
                </p>
              )}
            </div>
            <button aria-label="Close book modal"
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

        {/* Week/day calendar — Task #260 */}
        <div>
          <Label style={{ marginBottom: 8 }}>
            {hasAvailability ? "Pick a time" : "Available times"}
          </Label>
          {bookingLoading ? (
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
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {/* Week navigation */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "4px 2px",
                }}
              >
                <button aria-label="Previous week"
                  type="button"
                  onClick={() => canPrevWeek && goToWeek(addDays(weekStart, -7))}
                  disabled={!canPrevWeek}
                  data-testid="button-prev-week"
                  style={{
                    background: "transparent",
                    border: `1px solid ${C.seam}`,
                    borderRadius: 6,
                    padding: 6,
                    cursor: canPrevWeek ? "pointer" : "not-allowed",
                    opacity: canPrevWeek ? 1 : 0.4,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <ChevronLeft style={{ width: 14, height: 14, color: C.t3, strokeWidth: 2 }} />
                </button>
                <span
                  style={{
                    fontFamily: "var(--font-display)",
                    fontWeight: 700,
                    fontSize: 12,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    color: C.t2,
                  }}
                  data-testid="text-week-range"
                >
                  {MONTH_NAMES[weekStart.getMonth()]} {weekStart.getDate()} – {MONTH_NAMES[addDays(weekStart, 6).getMonth()]} {addDays(weekStart, 6).getDate()}
                </span>
                <button aria-label="Next week"
                  type="button"
                  onClick={() => canNextWeek && goToWeek(addDays(weekStart, 7))}
                  disabled={!canNextWeek}
                  data-testid="button-next-week"
                  style={{
                    background: "transparent",
                    border: `1px solid ${C.seam}`,
                    borderRadius: 6,
                    padding: 6,
                    cursor: canNextWeek ? "pointer" : "not-allowed",
                    opacity: canNextWeek ? 1 : 0.4,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <ChevronRight style={{ width: 14, height: 14, color: C.t3, strokeWidth: 2 }} />
                </button>
              </div>

              {/* Day strip */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(7, 1fr)",
                  gap: 4,
                }}
                data-testid="strip-week-days"
              >
                {weekDays.map(({ date, hasWindow, inRange }) => {
                  const isSelected = sameDay(date, selectedDay);
                  const tappable = inRange;
                  const looksOpen = hasWindow && inRange;
                  return (
                    <button
                      key={date.toISOString()}
                      type="button"
                      onClick={() => {
                        if (!tappable) return;
                        // Clear any previously selected slot whenever the
                        // active day changes — slot ids embed an ISO
                        // timestamp, so a stale selection from a different
                        // day would otherwise be submitted on confirm.
                        if (!sameDay(date, selectedDay)) setSelectedSlot(null);
                        setSelectedDay(date);
                      }}
                      disabled={!tappable}
                      data-testid={`day-${date.toISOString().slice(0, 10)}`}
                      style={{
                        padding: "6px 0",
                        borderRadius: 8,
                        border: `1.5px solid ${isSelected ? accent : C.seam}`,
                        background: isSelected
                          ? tint(accent, 14)
                          : looksOpen
                            ? C.ink3
                            : C.ink4,
                        color: isSelected ? accent : looksOpen ? C.t2 : C.t5,
                        cursor: tappable ? "pointer" : "not-allowed",
                        opacity: tappable ? 1 : 0.5,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: 2,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 9,
                          fontWeight: 700,
                          letterSpacing: "0.08em",
                          textTransform: "uppercase",
                          fontFamily: "var(--font-display)",
                        }}
                      >
                        {DAY_NAMES_SHORT[date.getDay()]}
                      </span>
                      <span
                        style={{
                          fontFamily: "var(--font-display)",
                          fontWeight: 700,
                          fontSize: 16,
                          lineHeight: 1,
                        }}
                      >
                        {date.getDate()}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Day's hourly slots */}
              {daySlots.length === 0 ? (
                <div
                  style={{
                    padding: "10px 14px",
                    borderRadius: 8,
                    background: C.ink3,
                    border: `1px solid ${C.seam}`,
                    fontSize: 12,
                    color: C.t4,
                  }}
                  data-testid="text-day-closed"
                >
                  {coachName.split(" ")[0] || "This coach"} isn't available on{" "}
                  {DAY_NAMES_SHORT[selectedDay.getDay()]}, {MONTH_NAMES[selectedDay.getMonth()]} {selectedDay.getDate()}.
                </div>
              ) : (
                <>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(3, 1fr)",
                      gap: 6,
                      maxHeight: 200,
                      overflowY: "auto",
                      paddingRight: 2,
                    }}
                    data-testid="grid-day-slots"
                  >
                    {daySlots.map((slot) => {
                      const isSelected = selectedSlot === slot.isoString;
                      const open = slot.available;
                      const bg = isSelected
                        ? tint(accent, 18)
                        : open
                          ? "rgba(34,197,94,0.10)"  // soft green
                          : C.ink3;
                      const border = isSelected
                        ? accent
                        : open
                          ? "rgba(34,197,94,0.55)"
                          : C.seam;
                      const color = isSelected
                        ? accent
                        : open
                          ? "rgb(132,225,166)"
                          : C.t5;
                      const label = fmtHour(slot.hour).replace(":00 ", " ");
                      const title = open
                        ? "Available"
                        : slot.reason === "past"
                          ? "Time has passed"
                          : slot.reason === "lead"
                            ? `Below the coach's ${bookingInfo?.minLeadHours ?? 0}h lead time`
                            : slot.reason === "booked"
                              ? "Already booked"
                              : "Buffer between sessions";
                      return (
                        <button
                          key={slot.isoString}
                          type="button"
                          disabled={!open}
                          onClick={() => open && setSelectedSlot(isSelected ? null : slot.isoString)}
                          title={title}
                          data-testid={`slot-${slot.isoString}`}
                          style={{
                            padding: "10px 0",
                            borderRadius: 8,
                            border: `1.5px solid ${border}`,
                            background: bg,
                            color,
                            fontFamily: "var(--font-display)",
                            fontWeight: 700,
                            fontSize: 12,
                            letterSpacing: "0.04em",
                            cursor: open ? "pointer" : "not-allowed",
                            textAlign: "center",
                            textDecoration: !open && slot.reason !== "past" ? "line-through" : "none",
                          }}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  {/* Legend */}
                  <div
                    style={{
                      display: "flex",
                      gap: 12,
                      fontSize: 10,
                      color: C.t5,
                      marginTop: 2,
                    }}
                    data-testid="legend-slots"
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <span
                        style={{
                          width: 8, height: 8, borderRadius: 2,
                          background: "rgba(34,197,94,0.55)",
                        }}
                      />
                      Open
                    </span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <span
                        style={{
                          width: 8, height: 8, borderRadius: 2,
                          background: C.seam,
                        }}
                      />
                      Booked or unavailable
                    </span>
                  </div>
                </>
              )}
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
        {rateCents != null && rateCents > 0 && (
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
                    fontFamily: "var(--font-display)", letterSpacing: "0.06em", textTransform: "uppercase",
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
                <button aria-label="Remove discount code"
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
                    fontFamily: "var(--font-sans)",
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
                    fontFamily: "var(--font-display)",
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
            fontFamily: "var(--font-display)",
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
              {hasAvailability && !selectedSlot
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
            : selectedSlotLabel
            ? `Requesting ${selectedSlotLabel} — ${coachName} will confirm.`
            : `${coachName} will confirm your request with a time and details.`}
        </p>
      </div>
    </div>
  );
}

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Textarea } from "@/components/ui/textarea";
import { C, Ic, Label, Dots, tint } from "@/lib/volt";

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
};

const RADIO_ROW: React.CSSProperties = {
  display: "flex",
  gap: 8,
};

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

  const bookMutation = useMutation({
    mutationFn: async () => {
      // apiRequest throws on non-ok responses
      const res = await apiRequest("POST", "/api/sessions", {
        coachUserId,
        type: sessionType,
        note: note.trim() || undefined,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sessions"] });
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

        {/* Submit */}
        <button
          type="button"
          onClick={() => !disabled && bookMutation.mutate()}
          disabled={disabled || bookMutation.isPending}
          data-testid="button-submit-book-session"
          style={{
            width: "100%",
            padding: "13px 0",
            borderRadius: 8,
            border: "none",
            background: disabled || bookMutation.isPending ? C.ink4 : accent,
            color: disabled || bookMutation.isPending ? C.t4 : C.ink,
            fontFamily: "'Rajdhani',sans-serif",
            fontWeight: 700,
            fontSize: 14,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            cursor: (disabled || bookMutation.isPending) ? "not-allowed" : "pointer",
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
              <Ic n="calendar" sz={15} col={C.ink} />
              Request Session
            </>
          )}
        </button>

        <p style={{ fontSize: 10, color: C.t5, textAlign: "center" }}>
          {coachName} will confirm your request with a time and details.
        </p>
      </div>
    </div>
  );
}

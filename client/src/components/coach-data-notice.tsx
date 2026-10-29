import { C } from "@/lib/volt";

/** Keep an unavailable data source distinct from an empty, healthy inbox/roster. */
export function CoachDataNotice({ title, description, onRetry, retrying = false, testId }: {
  title: string;
  description: string;
  onRetry?: () => void;
  retrying?: boolean;
  testId?: string;
}) {
  return (
    <div role="alert" data-testid={testId} className="rounded-xl border p-4 space-y-2"
      style={{ background: C.ink2, borderColor: C.amber, color: C.t1 }}>
      <p className="text-sm font-semibold">{title}</p>
      <p className="text-sm" style={{ color: C.t2 }}>{description}</p>
      {onRetry && <button type="button" onClick={onRetry} disabled={retrying}
        className="min-h-11 rounded-lg border px-4 text-sm font-semibold focus-visible:outline focus-visible:outline-2"
        style={{ borderColor: C.seam, color: C.volt }}>
        {retrying ? "Retrying…" : "Try again"}
      </button>}
    </div>
  );
}

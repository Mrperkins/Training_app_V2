/**
 * client/src/pages/inbox.tsx
 *
 * Page: Inbox. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Bell, BellOff, Check, ChevronRight, Inbox as InboxIcon, X } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  AI_NOTIFICATION_CATEGORIES,
  type AiNotification,
  type AiNotificationCategory,
  type AiNotificationSeverity,
} from "@shared/schema";
import { C, tint } from "@/lib/volt";
import { asDate } from "@/lib/dates";

/**
 * Task #396 — AI Notifications Inbox page (athlete only).
 * One unified feed of engine-generated insights (recovery, training, nutrition,
 * supplements, PR, risk). Rows are tappable: tapping marks read and navigates
 * to the deep-link target. Snooze 24h is a one-tap action per category and
 * persists to user_profiles.inboxSnoozedCategories so the generator stops
 * emitting until the timer expires.
 */

const CATEGORY_LABELS: Record<AiNotificationCategory, string> = {
  training: "Training",
  recovery: "Recovery",
  nutrition: "Nutrition",
  supplements: "Supplements",
  pr: "Records",
  risk: "Risk",
  goal: "Goals",
};

const SEVERITY_COLOR: Record<AiNotificationSeverity, string> = {
  info: C.sapphire,
  low: C.t3,
  medium: C.amber,
  high: C.crimson,
};

function timeAgo(iso: string | Date | null | undefined): string {
  if (!iso) return "";
  const t = asDate(iso).getTime();
  const diff = Date.now() - t;
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d ago`;
  return asDate(iso).toLocaleDateString();
}

export default function InboxPage() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [filter, setFilter] = useState<"all" | AiNotificationCategory>("all");

  const params = useMemo(() => {
    const u = new URLSearchParams();
    if (filter !== "all") u.set("category", filter);
    u.set("limit", "100");
    return u.toString();
  }, [filter]);

  const { data: items = [], isLoading } = useQuery<AiNotification[]>({
    queryKey: ["/api/inbox", filter],
    queryFn: async () => {
      const r = await fetch(`/api/inbox?${params}`, { credentials: "include" });
      if (!r.ok) throw new Error("Failed to load inbox");
      return r.json();
    },
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/inbox"] });
    queryClient.invalidateQueries({ queryKey: ["/api/inbox/unread-count"] });
  };

  const markReadMut = useMutation({
    mutationFn: async (id: number) => apiRequest("POST", `/api/inbox/${id}/read`),
    onSuccess: invalidateAll,
  });
  const dismissMut = useMutation({
    mutationFn: async (id: number) => apiRequest("POST", `/api/inbox/${id}/dismiss`),
    onSuccess: invalidateAll,
  });
  const markAllMut = useMutation({
    mutationFn: async () => apiRequest("POST", "/api/inbox/mark-all-read"),
    onSuccess: invalidateAll,
  });
  const snoozeMut = useMutation({
    mutationFn: async (vars: { category: AiNotificationCategory; hours: number }) =>
      apiRequest("POST", "/api/inbox/snooze", vars),
    onSuccess: () => {
      invalidateAll();
      toast({ title: "Snoozed", description: "We'll quiet that category." });
    },
  });

  const onOpen = (n: AiNotification) => {
    if (!n.readAt) markReadMut.mutate(n.id);
    if (n.deepLink) setLocation(n.deepLink);
  };

  return (
    <div
      style={{
        maxWidth: 430, margin: "0 auto", minHeight: "100vh",
        background: C.ink, color: C.t1, paddingBottom: 96,
        fontFamily: "var(--font-sans)",
      }}
      data-testid="page-inbox"
    >
      <div style={{ padding: "16px 16px 8px 16px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
          <h1 style={{ fontSize: 22, fontWeight: 700, letterSpacing: 0.4 }} data-testid="text-inbox-title">
            Inbox
          </h1>
          <button
            data-testid="button-mark-all-read"
            onClick={() => markAllMut.mutate()}
            disabled={markAllMut.isPending}
            style={{
              background: "transparent", border: `1px solid ${C.seam}`,
              borderRadius: 8, color: C.t3, fontSize: 11, fontWeight: 600,
              padding: "6px 10px", cursor: "pointer",
              display: "flex", alignItems: "center", gap: 6,
            }}
          >
            <Check size={12} /> Mark all read
          </button>
        </div>
        <p style={{ color: C.t4, fontSize: 12, marginTop: 0, marginBottom: 12 }}>
          AI-generated insights from your training, recovery, and nutrition.
        </p>

        <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 8 }}>
          <FilterChip label="All" active={filter === "all"} onClick={() => setFilter("all")} testId="chip-filter-all" />
          {AI_NOTIFICATION_CATEGORIES.map(cat => (
            <FilterChip
              key={cat}
              label={CATEGORY_LABELS[cat]}
              active={filter === cat}
              onClick={() => setFilter(cat)}
              testId={`chip-filter-${cat}`}
            />
          ))}
        </div>
      </div>

      <div style={{ padding: "0 16px" }}>
        {isLoading ? (
          <div style={{ color: C.t4, fontSize: 13, padding: 24, textAlign: "center" }} data-testid="text-inbox-loading">
            Loading…
          </div>
        ) : items.length === 0 ? (
          <EmptyState />
        ) : (
          <GroupedList
            items={items}
            onOpen={onOpen}
            onDismiss={(id) => dismissMut.mutate(id)}
            onSnooze={(cat) => snoozeMut.mutate({ category: cat, hours: 24 })}
          />
        )}
      </div>
    </div>
  );
}

/**
 * Group rows by category so the inbox reads like sections (Recovery,
 * Training, Nutrition, ...) instead of one undifferentiated list. Within
 * each section, newest items first. Sections render in the canonical
 * AI_NOTIFICATION_CATEGORIES order so positions stay stable across
 * refreshes.
 */
function GroupedList({
  items, onOpen, onDismiss, onSnooze,
}: {
  items: AiNotification[];
  onOpen: (n: AiNotification) => void;
  onDismiss: (id: number) => void;
  onSnooze: (cat: AiNotificationCategory) => void;
}) {
  const groups = useMemo(() => {
    const map = new Map<AiNotificationCategory, AiNotification[]>();
    for (const n of items) {
      const cat = n.category as AiNotificationCategory;
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat)!.push(n);
    }
    return AI_NOTIFICATION_CATEGORIES
      .filter(c => map.has(c))
      .map(c => ({ category: c, rows: map.get(c)! }));
  }, [items]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {groups.map(g => {
        const unread = g.rows.filter(r => !r.readAt).length;
        return (
          <section key={g.category} data-testid={`section-${g.category}`}>
            <div style={{
              display: "flex", alignItems: "center", gap: 8,
              padding: "0 4px 6px 4px",
            }}>
              <span style={{
                fontSize: 10, fontWeight: 800, letterSpacing: 1.4,
                textTransform: "uppercase", color: C.t3,
              }}>
                {CATEGORY_LABELS[g.category]}
              </span>
              <span style={{ fontSize: 10, color: C.t4 }}>
                {g.rows.length}{unread > 0 ? ` · ${unread} new` : ""}
              </span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {g.rows.map(n => (
                <InboxRow
                  key={n.id}
                  n={n}
                  onOpen={() => onOpen(n)}
                  onDismiss={() => onDismiss(n.id)}
                  onSnooze={() => onSnooze(n.category as AiNotificationCategory)}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function FilterChip({ label, active, onClick, testId }: { label: string; active: boolean; onClick: () => void; testId: string }) {
  return (
    <button
      onClick={onClick}
      data-testid={testId}
      style={{
        background: active ? C.volt : "transparent",
        color: active ? "#000" : C.t3,
        border: `1px solid ${active ? C.volt : C.seam}`,
        borderRadius: 999,
        padding: "6px 12px",
        fontSize: 11, fontWeight: 700, letterSpacing: 0.4,
        whiteSpace: "nowrap", cursor: "pointer", flexShrink: 0,
      }}
    >
      {label}
    </button>
  );
}

function InboxRow({
  n, onOpen, onDismiss, onSnooze,
}: {
  n: AiNotification;
  onOpen: () => void;
  onDismiss: () => void;
  onSnooze: () => void;
}) {
  const sev = (n.severity as AiNotificationSeverity) ?? "info";
  const isUnread = !n.readAt;
  return (
    <div
      data-testid={`row-inbox-${n.id}`}
      style={{
        background: isUnread ? tint(C.volt, 6) : C.ink2,
        border: `1px solid ${isUnread ? tint(C.volt, 25) : C.seam}`,
        borderLeft: `3px solid ${SEVERITY_COLOR[sev]}`,
        borderRadius: 12,
        padding: 12,
        display: "flex", flexDirection: "column", gap: 8,
      }}
    >
      <div onClick={onOpen} style={{ cursor: n.deepLink ? "pointer" : "default" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
          <span style={{
            fontSize: 9, fontWeight: 800, letterSpacing: 1.2, textTransform: "uppercase",
            color: SEVERITY_COLOR[sev],
          }}>
            {CATEGORY_LABELS[n.category as AiNotificationCategory] ?? n.category}
          </span>
          <span style={{ fontSize: 10, color: C.t4 }} data-testid={`text-inbox-time-${n.id}`}>
            {timeAgo(n.createdAt)}
          </span>
          {isUnread && (
            <span style={{
              width: 6, height: 6, borderRadius: "50%", background: C.volt,
              marginLeft: "auto",
            }} data-testid={`dot-unread-${n.id}`} />
          )}
        </div>
        <div style={{
          fontSize: 14, fontWeight: 700, color: C.t1, marginBottom: 4,
        }} data-testid={`text-headline-${n.id}`}>
          {n.headline}
        </div>
        <div style={{ fontSize: 13, color: C.t3, lineHeight: 1.45 }} data-testid={`text-body-${n.id}`}>
          {n.body}
        </div>
        {n.sourceSignal && (
          <div style={{ fontSize: 11, color: C.t4, marginTop: 6, fontStyle: "italic" }}>
            {n.sourceSignal}
          </div>
        )}
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "center", paddingTop: 6, borderTop: `1px solid ${C.seam}` }}>
        {n.deepLink && (
          <button
            onClick={onOpen}
            data-testid={`button-open-${n.id}`}
            style={{
              background: "transparent", border: "none", color: C.volt,
              fontSize: 11, fontWeight: 700, cursor: "pointer",
              display: "flex", alignItems: "center", gap: 2, padding: "4px 6px",
            }}
          >
            View <ChevronRight size={12} />
          </button>
        )}
        <button
          onClick={onSnooze}
          data-testid={`button-snooze-${n.id}`}
          style={{
            background: "transparent", border: "none", color: C.t4,
            fontSize: 11, cursor: "pointer", marginLeft: "auto",
            display: "flex", alignItems: "center", gap: 4, padding: "4px 6px",
          }}
        >
          <BellOff size={11} /> Snooze 24h
        </button>
        <button
          onClick={onDismiss}
          data-testid={`button-dismiss-${n.id}`}
          style={{
            background: "transparent", border: "none", color: C.t4,
            fontSize: 11, cursor: "pointer",
            display: "flex", alignItems: "center", gap: 4, padding: "4px 6px",
          }}
        >
          <X size={11} /> Dismiss
        </button>
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <div
      style={{
        marginTop: 32, padding: 32, textAlign: "center",
        background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 12,
      }}
      data-testid="text-inbox-empty"
    >
      <div style={{
        width: 56, height: 56, borderRadius: "50%", background: tint(C.volt, 8),
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        marginBottom: 12,
      }}>
        <InboxIcon size={24} color={C.volt} />
      </div>
      <div style={{ fontSize: 14, fontWeight: 700, color: C.t1, marginBottom: 4 }}>
        You're all caught up
      </div>
      <div style={{ fontSize: 12, color: C.t4, lineHeight: 1.5 }}>
        New AI insights will appear here as you train, log meals, and sync wearables.
      </div>
    </div>
  );
}

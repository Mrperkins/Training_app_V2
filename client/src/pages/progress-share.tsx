/**
 * client/src/pages/progress-share.tsx
 *
 * Page: Athlete Progress Sharing — route /progress-share
 * Athletes create shareable read-only links to their progress data.
 *
 * Exports:
 *  - default ProgressShare     (route /progress-share — authenticated)
 *  - ProgressSharePublicView   (route /share/progress/:token — no auth)
 */

import { useState, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useRoute } from "wouter";
import {
  Share2,
  Copy,
  Link,
  Eye,
  Trash2,
  Plus,
  CheckCircle2,
  Lock,
  BarChart2,
  Camera,
  Trophy,
  Target,
  User,
  Calendar,
  ExternalLink,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Label } from "@/components/ui/label";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { C, tint, Label as VLabel, Rule } from "@/lib/volt";

// ── Types ─────────────────────────────────────────────────────────────────────

type VisibilitySettings = {
  showWeight: boolean;
  showWorkoutHistory: boolean;
  showProgressPhotos: boolean;
  showPersonalRecords: boolean;
  showGoals: boolean;
};

type ShareToken = {
  id: number;
  token: string;
  label: string | null;
  visibilitySettings: VisibilitySettings;
  expiresAt: string | null;
  viewCount: number;
  createdAt: string;
};

type PublicProgressData = {
  athlete: {
    firstName: string;
    lastInitial: string;
  };
  visibility: VisibilitySettings;
  weight?: {
    current: number | null;
    unit: string;
    trend: Array<{ date: string; value: number }>;
  };
  bodyComposition?: {
    bodyFatPercent: number | null;
    leanMassLb: number | null;
  };
  workoutHistory?: {
    totalSessions: number;
    recentSessions: Array<{ date: string; name: string; duration: number }>;
  };
  personalRecords?: Array<{ exercise: string; weight: number; unit: string; date: string }>;
  goals?: Array<{ name: string; targetValue: number; currentValue: number; unit: string; percent: number }>;
  expiresAt: string | null;
};

type ExpiryOption = "never" | "30d" | "90d" | "1y";

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function expiryToDate(opt: ExpiryOption): string | null {
  if (opt === "never") return null;
  const d = new Date();
  if (opt === "30d") d.setDate(d.getDate() + 30);
  else if (opt === "90d") d.setDate(d.getDate() + 90);
  else if (opt === "1y") d.setFullYear(d.getFullYear() + 1);
  return d.toISOString();
}

function buildShareUrl(token: string): string {
  const base =
    typeof window !== "undefined"
      ? `${window.location.protocol}//${window.location.host}`
      : "";
  return `${base}/share/progress/${token}`;
}

function isExpired(expiresAt: string | null): boolean {
  if (!expiresAt) return false;
  return new Date(expiresAt) < new Date();
}

// ── Visibility config ─────────────────────────────────────────────────────────

const VISIBILITY_FIELDS: Array<{
  key: keyof VisibilitySettings;
  label: string;
  description: string;
  icon: React.ReactNode;
}> = [
  {
    key: "showWeight",
    label: "Weight / Body Composition",
    description: "Current weight, body fat %, and lean mass",
    icon: <BarChart2 size={14} color={C.sapphire} />,
  },
  {
    key: "showWorkoutHistory",
    label: "Workout History",
    description: "Recent sessions and total training volume",
    icon: <Calendar size={14} color={C.volt} />,
  },
  {
    key: "showProgressPhotos",
    label: "Progress Photos",
    description: "Your logged before / after photos",
    icon: <Camera size={14} color={C.amber} />,
  },
  {
    key: "showPersonalRecords",
    label: "Personal Records",
    description: "Best lifts and PRs across all tracked exercises",
    icon: <Trophy size={14} color={C.orange} />,
  },
  {
    key: "showGoals",
    label: "Goals",
    description: "Active goals and current progress towards targets",
    icon: <Target size={14} color={C.emerald} />,
  },
];

const EXPIRY_OPTIONS: Array<{ value: ExpiryOption; label: string }> = [
  { value: "never", label: "Never expires" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
  { value: "1y", label: "1 year" },
];

const DEFAULT_VISIBILITY: VisibilitySettings = {
  showWeight: false,
  showWorkoutHistory: true,
  showPersonalRecords: true,
  showProgressPhotos: false,
  showGoals: true,
};

// ── Token card ────────────────────────────────────────────────────────────────

function TokenCard({
  token,
  onDelete,
}: {
  token: ShareToken;
  onDelete: (id: number) => void;
}) {
  const { toast } = useToast();
  const url = buildShareUrl(token.token);
  const expired = isExpired(token.token ? token.expiresAt : null);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: "Link copied to clipboard" });
    } catch {
      toast({ title: "Copy failed", description: "Please copy the link manually.", variant: "destructive" });
    }
  };

  return (
    <div
      data-testid={`token-card-${token.id}`}
      style={{
        background: C.ink2,
        border: `1px solid ${expired ? tint(C.crimson, 20) : C.seam}`,
        borderRadius: 10,
        padding: "14px 16px",
        marginBottom: 12,
        opacity: expired ? 0.65 : 1,
      }}
    >
      {/* Top row: label + status */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <Link size={14} color={expired ? C.crimson : C.volt} style={{ flexShrink: 0 }} />
        <div
          style={{
            color: C.t1,
            fontSize: 14,
            fontWeight: 600,
            fontFamily: "'DM Sans',sans-serif",
            flex: 1,
            minWidth: 0,
          }}
        >
          {token.label || "Untitled share"}
        </div>
        {expired && (
          <span
            style={{
              background: tint(C.crimson, 12),
              color: C.crimson,
              fontSize: 10,
              fontWeight: 700,
              fontFamily: "'DM Sans',sans-serif",
              padding: "2px 6px",
              borderRadius: 4,
              letterSpacing: 0.5,
            }}
          >
            EXPIRED
          </span>
        )}
      </div>

      {/* URL row */}
      <div
        style={{
          background: C.ink3,
          border: `1px solid ${C.seam}`,
          borderRadius: 6,
          padding: "7px 10px",
          display: "flex",
          alignItems: "center",
          gap: 8,
          marginBottom: 10,
          overflow: "hidden",
        }}
      >
        <span
          style={{
            color: C.t4,
            fontSize: 11,
            fontFamily: "monospace",
            flex: 1,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {url}
        </span>
        <button
          data-testid={`copy-token-${token.id}`}
          onClick={copyLink}
          disabled={expired}
          style={{
            padding: "4px 8px",
            borderRadius: 4,
            background: tint(C.volt, 12),
            border: `1px solid ${tint(C.volt, 25)}`,
            color: C.volt,
            fontSize: 11,
            fontWeight: 700,
            fontFamily: "'DM Sans',sans-serif",
            cursor: expired ? "default" : "pointer",
            display: "flex",
            alignItems: "center",
            gap: 4,
            flexShrink: 0,
          }}
        >
          <Copy size={11} />
          Copy
        </button>
      </div>

      {/* Meta row */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 14,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <Eye size={12} color={C.t5} />
          <span style={{ fontSize: 11, color: C.t4, fontFamily: "'DM Sans',sans-serif" }}>
            {token.viewCount} views
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <Calendar size={12} color={C.t5} />
          <span style={{ fontSize: 11, color: C.t4, fontFamily: "'DM Sans',sans-serif" }}>
            Created {fmtDate(token.createdAt)}
          </span>
        </div>
        {token.expiresAt && (
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <Lock size={12} color={expired ? C.crimson : C.t5} />
            <span
              style={{
                fontSize: 11,
                color: expired ? C.crimson : C.t4,
                fontFamily: "'DM Sans',sans-serif",
              }}
            >
              {expired ? "Expired" : "Expires"} {fmtDate(token.expiresAt)}
            </span>
          </div>
        )}

        {/* Visibility badges */}
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginLeft: "auto" }}>
          {VISIBILITY_FIELDS.filter(
            (f) => token.visibilitySettings[f.key]
          ).map((f) => (
            <span
              key={f.key}
              style={{
                fontSize: 9,
                fontWeight: 700,
                fontFamily: "'DM Sans',sans-serif",
                padding: "2px 6px",
                borderRadius: 3,
                background: C.ink3,
                color: C.t4,
                letterSpacing: 0.4,
                textTransform: "uppercase",
              }}
            >
              {f.label.split(" ")[0]}
            </span>
          ))}
        </div>

        {/* Delete */}
        <button
          data-testid={`delete-token-${token.id}`}
          onClick={() => onDelete(token.id)}
          style={{
            padding: "4px 8px",
            borderRadius: 4,
            background: "transparent",
            border: `1px solid ${tint(C.crimson, 25)}`,
            color: C.crimson,
            fontSize: 11,
            fontWeight: 600,
            fontFamily: "'DM Sans',sans-serif",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: 4,
            flexShrink: 0,
          }}
        >
          <Trash2 size={11} />
          Delete
        </button>
      </div>
    </div>
  );
}

// ── Create dialog ─────────────────────────────────────────────────────────────

function CreateShareDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (token: ShareToken) => void;
}) {
  const { toast } = useToast();
  const [label, setLabel] = useState("");
  const [visibility, setVisibility] = useState<VisibilitySettings>(DEFAULT_VISIBILITY);
  const [expiry, setExpiry] = useState<ExpiryOption>("never");

  const toggleVisibility = (key: keyof VisibilitySettings) => {
    setVisibility((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const createMut = useMutation({
    mutationFn: async () => {
      const r = await apiRequest("POST", "/api/progress-share/tokens", {
        label: label.trim() || null,
        visibilitySettings: visibility,
        expiresAt: expiryToDate(expiry),
      });
      return r.json() as Promise<ShareToken>;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/progress-share/tokens"] });
      onCreated(data);
      onClose();
      setLabel("");
      setVisibility(DEFAULT_VISIBILITY);
      setExpiry("never");
    },
    onError: (e: Error) =>
      toast({ title: "Could not create link", description: e.message, variant: "destructive" }),
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        style={{
          background: C.ink,
          border: `1px solid ${C.seam}`,
          color: C.t1,
          maxWidth: 480,
        }}
      >
        <DialogHeader>
          <DialogTitle style={{ color: C.t1, fontFamily: "'DM Sans',sans-serif" }}>
            Create Share Link
          </DialogTitle>
          <DialogDescription style={{ color: C.t4, fontSize: 13 }}>
            Anyone with this link can view the metrics you choose — no login required.
          </DialogDescription>
        </DialogHeader>

        <div style={{ padding: "4px 0 8px" }}>
          {/* Label */}
          <div style={{ marginBottom: 18 }}>
            <Label
              htmlFor="share-label"
              style={{ color: C.t3, fontSize: 12, fontWeight: 600, letterSpacing: 0.3 }}
            >
              Label (optional)
            </Label>
            <Input
              id="share-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Coach Sarah, Competition prep"
              maxLength={80}
              style={{
                marginTop: 6,
                background: C.ink3,
                border: `1px solid ${C.seam}`,
                color: C.t1,
                fontSize: 13,
              }}
            />
          </div>

          {/* Visibility */}
          <div style={{ marginBottom: 18 }}>
            <div
              style={{
                color: C.t3,
                fontSize: 12,
                fontWeight: 600,
                letterSpacing: 0.3,
                marginBottom: 10,
              }}
            >
              Visible metrics
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {VISIBILITY_FIELDS.map((f) => (
                <div
                  key={f.key}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "8px 12px",
                    borderRadius: 8,
                    background: visibility[f.key] ? tint(C.volt, 6) : C.ink3,
                    border: `1px solid ${visibility[f.key] ? tint(C.volt, 18) : C.seam}`,
                    gap: 12,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
                    {f.icon}
                    <div>
                      <div style={{ color: C.t2, fontSize: 12, fontWeight: 600, fontFamily: "'DM Sans',sans-serif" }}>
                        {f.label}
                      </div>
                      <div style={{ color: C.t5, fontSize: 10, fontFamily: "'DM Sans',sans-serif" }}>
                        {f.description}
                      </div>
                    </div>
                  </div>
                  <Switch
                    checked={visibility[f.key]}
                    onCheckedChange={() => toggleVisibility(f.key)}
                    data-testid={`vis-toggle-${f.key}`}
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Expiry */}
          <div>
            <div
              style={{
                color: C.t3,
                fontSize: 12,
                fontWeight: 600,
                letterSpacing: 0.3,
                marginBottom: 8,
              }}
            >
              Link expiry
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {EXPIRY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setExpiry(opt.value)}
                  style={{
                    padding: "7px 14px",
                    borderRadius: 6,
                    border: `1px solid ${expiry === opt.value ? C.volt : C.seam}`,
                    background: expiry === opt.value ? tint(C.volt, 12) : C.ink3,
                    color: expiry === opt.value ? C.volt : C.t4,
                    fontSize: 12,
                    fontWeight: expiry === opt.value ? 700 : 500,
                    fontFamily: "'DM Sans',sans-serif",
                    cursor: "pointer",
                    transition: "all 0.15s",
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <DialogFooter style={{ gap: 8 }}>
          <Button
            variant="outline"
            onClick={onClose}
            style={{
              background: "transparent",
              border: `1px solid ${C.seam}`,
              color: C.t3,
            }}
          >
            Cancel
          </Button>
          <Button
            onClick={() => createMut.mutate()}
            disabled={createMut.isPending}
            style={{
              background: C.volt,
              color: C.void,
              fontWeight: 700,
            }}
          >
            {createMut.isPending ? "Creating…" : "Create Link"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Created confirmation dialog ───────────────────────────────────────────────

function CreatedDialog({
  token,
  onClose,
}: {
  token: ShareToken | null;
  onClose: () => void;
}) {
  const { toast } = useToast();
  if (!token) return null;
  const url = buildShareUrl(token.token);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: "Link copied!" });
    } catch {
      toast({ title: "Copy failed", description: "Please copy manually.", variant: "destructive" });
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        style={{
          background: C.ink,
          border: `1px solid ${C.seam}`,
          color: C.t1,
          maxWidth: 440,
          textAlign: "center",
        }}
      >
        <div style={{ padding: "8px 0 4px" }}>
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: "50%",
              background: tint(C.emerald, 14),
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 14px",
            }}
          >
            <CheckCircle2 size={28} color={C.emerald} />
          </div>
          <div
            style={{
              color: C.t1,
              fontSize: 18,
              fontWeight: 700,
              fontFamily: "'DM Sans',sans-serif",
              marginBottom: 6,
            }}
          >
            Share link created
          </div>
          <div style={{ color: C.t4, fontSize: 13, marginBottom: 20 }}>
            Copy the link below to share your progress
          </div>

          <div
            style={{
              background: C.ink3,
              border: `1px solid ${C.seam}`,
              borderRadius: 8,
              padding: "10px 12px",
              display: "flex",
              alignItems: "center",
              gap: 8,
              marginBottom: 16,
              textAlign: "left",
            }}
          >
            <span
              style={{
                color: C.t3,
                fontSize: 11,
                fontFamily: "monospace",
                flex: 1,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {url}
            </span>
            <button
              data-testid="copy-new-token"
              onClick={copyLink}
              style={{
                padding: "5px 10px",
                borderRadius: 5,
                background: tint(C.volt, 14),
                border: `1px solid ${tint(C.volt, 28)}`,
                color: C.volt,
                fontSize: 11,
                fontWeight: 700,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 4,
                flexShrink: 0,
              }}
            >
              <Copy size={11} />
              Copy
            </button>
          </div>

          <Button
            onClick={onClose}
            style={{ background: C.volt, color: C.void, fontWeight: 700, width: "100%" }}
          >
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ── Main authenticated page ───────────────────────────────────────────────────

export default function ProgressShare() {
  const { toast } = useToast();
  const [showCreate, setShowCreate] = useState(false);
  const [newToken, setNewToken] = useState<ShareToken | null>(null);

  const tokensQ = useQuery<ShareToken[]>({
    queryKey: ["/api/progress-share/tokens"],
  });

  const tokens = tokensQ.data ?? [];

  const deleteMut = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/progress-share/tokens/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/progress-share/tokens"] });
      toast({ title: "Share link deleted" });
    },
    onError: (e: Error) =>
      toast({ title: "Delete failed", description: e.message, variant: "destructive" }),
  });

  const activeTokens = useMemo(
    () => tokens.filter((t) => !isExpired(t.expiresAt)),
    [tokens]
  );
  const expiredTokens = useMemo(
    () => tokens.filter((t) => isExpired(t.expiresAt)),
    [tokens]
  );

  return (
    <div
      data-testid="page-progress-share"
      style={{
        minHeight: "100vh",
        background: C.void,
        color: C.t1,
        padding: "16px 16px 64px",
        maxWidth: 620,
        margin: "0 auto",
      }}
    >
      {/* ── Header ── */}
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 12,
          marginBottom: 24,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background: tint(C.volt, 14),
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Share2 size={20} color={C.volt} />
          </div>
          <div>
            <h1
              style={{
                color: C.t1,
                fontSize: 22,
                fontWeight: 700,
                fontFamily: "'Rajdhani',sans-serif",
                letterSpacing: -0.3,
                lineHeight: 1,
                margin: 0,
              }}
            >
              Progress Sharing
            </h1>
            <div
              style={{
                color: C.t4,
                fontSize: 12,
                fontFamily: "'DM Sans',sans-serif",
                marginTop: 3,
              }}
            >
              Share read-only links to your progress data
            </div>
          </div>
        </div>

        <Button
          data-testid="btn-create-share"
          onClick={() => setShowCreate(true)}
          style={{
            background: C.volt,
            color: C.void,
            fontWeight: 700,
            fontFamily: "'DM Sans',sans-serif",
            display: "flex",
            alignItems: "center",
            gap: 6,
            flexShrink: 0,
          }}
        >
          <Plus size={15} />
          Create Link
        </Button>
      </div>

      {/* ── Loading ── */}
      {tokensQ.isLoading && (
        <div>
          <Skeleton className="h-20 w-full mb-3" />
          <Skeleton className="h-20 w-full mb-3" />
          <Skeleton className="h-20 w-full" />
        </div>
      )}

      {/* ── Empty state ── */}
      {!tokensQ.isLoading && tokens.length === 0 && (
        <div
          data-testid="empty-tokens"
          style={{
            textAlign: "center",
            padding: "56px 24px",
            background: C.ink2,
            border: `1px dashed ${C.seam}`,
            borderRadius: 12,
          }}
        >
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: "50%",
              background: tint(C.volt, 10),
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 16px",
            }}
          >
            <Share2 size={24} color={C.volt} />
          </div>
          <div
            style={{
              color: C.t2,
              fontSize: 15,
              fontWeight: 600,
              fontFamily: "'DM Sans',sans-serif",
              marginBottom: 6,
            }}
          >
            No share links yet
          </div>
          <div style={{ color: C.t4, fontSize: 13, fontFamily: "'DM Sans',sans-serif", lineHeight: 1.6, maxWidth: 300, margin: "0 auto 20px" }}>
            Create a shareable link to let coaches, friends, or family view selected parts of your progress.
          </div>
          <Button
            onClick={() => setShowCreate(true)}
            style={{
              background: C.volt,
              color: C.void,
              fontWeight: 700,
              fontFamily: "'DM Sans',sans-serif",
            }}
          >
            Create your first link
          </Button>
        </div>
      )}

      {/* ── Active tokens ── */}
      {activeTokens.length > 0 && (
        <div style={{ marginBottom: 8 }}>
          <VLabel color={C.t4} style={{ marginBottom: 10 }}>
            Active links ({activeTokens.length})
          </VLabel>
          {activeTokens.map((t) => (
            <TokenCard key={t.id} token={t} onDelete={(id) => deleteMut.mutate(id)} />
          ))}
        </div>
      )}

      {/* ── Expired tokens ── */}
      {expiredTokens.length > 0 && (
        <div>
          <VLabel color={C.t5} style={{ marginBottom: 10 }}>
            Expired links ({expiredTokens.length})
          </VLabel>
          {expiredTokens.map((t) => (
            <TokenCard key={t.id} token={t} onDelete={(id) => deleteMut.mutate(id)} />
          ))}
        </div>
      )}

      {/* ── Privacy note ── */}
      <div
        style={{
          marginTop: 24,
          padding: "12px 16px",
          background: tint(C.sapphire, 6),
          border: `1px solid ${tint(C.sapphire, 18)}`,
          borderRadius: 8,
          display: "flex",
          gap: 10,
          alignItems: "flex-start",
        }}
      >
        <Lock size={14} color={C.sapphire} style={{ flexShrink: 0, marginTop: 1 }} />
        <div style={{ color: C.t3, fontSize: 12, fontFamily: "'DM Sans',sans-serif", lineHeight: 1.55 }}>
          Share links are read-only — viewers cannot edit your data. You can delete any link at any
          time to immediately revoke access. Links only show the metrics you explicitly enable.
        </div>
      </div>

      {/* ── Dialogs ── */}
      <CreateShareDialog
        open={showCreate}
        onClose={() => setShowCreate(false)}
        onCreated={(t) => setNewToken(t)}
      />
      <CreatedDialog token={newToken} onClose={() => setNewToken(null)} />
    </div>
  );
}

// ── Public view (no auth) ─────────────────────────────────────────────────────

export function ProgressSharePublicView() {
  const [, params] = useRoute("/share/progress/:token");
  const token = params?.token ?? "";

  const dataQ = useQuery<PublicProgressData>({
    queryKey: [`/api/progress-share/${token}/public`],
    enabled: !!token,
    retry: false,
  });

  if (dataQ.isLoading) {
    return (
      <div
        data-testid="page-progress-share-public"
        style={{
          minHeight: "100vh",
          background: C.void,
          padding: "32px 16px",
          maxWidth: 560,
          margin: "0 auto",
        }}
      >
        <Skeleton className="h-10 w-48 mb-6" />
        <Skeleton className="h-32 w-full mb-4" />
        <Skeleton className="h-32 w-full mb-4" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (dataQ.isError || !dataQ.data) {
    return (
      <div
        data-testid="page-progress-share-public"
        style={{
          minHeight: "100vh",
          background: C.void,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
          textAlign: "center",
        }}
      >
        <div
          style={{
            width: 56,
            height: 56,
            borderRadius: "50%",
            background: tint(C.crimson, 10),
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            margin: "0 auto 16px",
          }}
        >
          <Lock size={24} color={C.crimson} />
        </div>
        <div
          style={{
            color: C.t1,
            fontSize: 18,
            fontWeight: 700,
            fontFamily: "'DM Sans',sans-serif",
            marginBottom: 8,
          }}
        >
          Link unavailable
        </div>
        <div style={{ color: C.t4, fontSize: 13, fontFamily: "'DM Sans',sans-serif", maxWidth: 300 }}>
          This share link may have expired or been deleted by the athlete.
        </div>
      </div>
    );
  }

  const data = dataQ.data;
  const { athlete, visibility } = data;

  const card = {
    background: C.ink2,
    border: `1px solid ${C.seam}`,
    borderRadius: 10,
    padding: "16px 18px",
    marginBottom: 14,
  } as const;

  const sectionTitle = {
    display: "flex",
    alignItems: "center",
    gap: 8,
    color: C.t2,
    fontSize: 13,
    fontWeight: 700,
    fontFamily: "'DM Sans',sans-serif",
    marginBottom: 12,
  } as const;

  return (
    <div
      data-testid="page-progress-share-public"
      style={{
        minHeight: "100vh",
        background: C.void,
        color: C.t1,
        padding: "24px 16px 72px",
        maxWidth: 560,
        margin: "0 auto",
      }}
    >
      {/* ── Athlete header ── */}
      <div style={{ marginBottom: 24 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8 }}>
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: "50%",
              background: tint(C.volt, 16),
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <User size={22} color={C.volt} />
          </div>
          <div>
            <div
              style={{
                color: C.t1,
                fontSize: 22,
                fontWeight: 700,
                fontFamily: "'Rajdhani',sans-serif",
                letterSpacing: -0.3,
                lineHeight: 1,
              }}
            >
              {athlete.firstName} {athlete.lastInitial}.
            </div>
            <div style={{ color: C.t4, fontSize: 12, fontFamily: "'DM Sans',sans-serif", marginTop: 3 }}>
              Athlete progress — read only view
            </div>
          </div>
        </div>

        {data.expiresAt && (
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              background: tint(C.amber, 8),
              border: `1px solid ${tint(C.amber, 22)}`,
              borderRadius: 5,
              padding: "4px 10px",
              fontSize: 11,
              color: C.amber,
              fontFamily: "'DM Sans',sans-serif",
              fontWeight: 600,
            }}
          >
            <Lock size={10} />
            Link expires {fmtDate(data.expiresAt)}
          </div>
        )}
      </div>

      <Rule color={C.seam} my={0} />
      <div style={{ height: 20 }} />

      {/* ── Weight / Body Composition ── */}
      {visibility.showWeight && data.weight && (
        <div style={card} data-testid="public-section-weight">
          <div style={sectionTitle}>
            <BarChart2 size={15} color={C.sapphire} />
            Weight &amp; Body Composition
          </div>
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
            {data.weight.current != null && (
              <div
                style={{
                  background: C.ink3,
                  borderRadius: 8,
                  padding: "12px 16px",
                  flex: 1,
                  minWidth: 100,
                }}
              >
                <VLabel color={C.t5} style={{ marginBottom: 4 }}>
                  Current weight
                </VLabel>
                <div
                  style={{
                    color: C.t1,
                    fontSize: 28,
                    fontWeight: 700,
                    fontFamily: "'Rajdhani',sans-serif",
                  }}
                >
                  {data.weight.current}
                  <span style={{ fontSize: 13, color: C.t4, marginLeft: 3 }}>
                    {data.weight.unit}
                  </span>
                </div>
              </div>
            )}
            {data.bodyComposition?.bodyFatPercent != null && (
              <div
                style={{
                  background: C.ink3,
                  borderRadius: 8,
                  padding: "12px 16px",
                  flex: 1,
                  minWidth: 100,
                }}
              >
                <VLabel color={C.t5} style={{ marginBottom: 4 }}>
                  Body fat
                </VLabel>
                <div
                  style={{
                    color: C.t1,
                    fontSize: 28,
                    fontWeight: 700,
                    fontFamily: "'Rajdhani',sans-serif",
                  }}
                >
                  {data.bodyComposition.bodyFatPercent.toFixed(1)}
                  <span style={{ fontSize: 13, color: C.t4, marginLeft: 2 }}>%</span>
                </div>
              </div>
            )}
            {data.bodyComposition?.leanMassLb != null && (
              <div
                style={{
                  background: C.ink3,
                  borderRadius: 8,
                  padding: "12px 16px",
                  flex: 1,
                  minWidth: 100,
                }}
              >
                <VLabel color={C.t5} style={{ marginBottom: 4 }}>
                  Lean mass
                </VLabel>
                <div
                  style={{
                    color: C.t1,
                    fontSize: 28,
                    fontWeight: 700,
                    fontFamily: "'Rajdhani',sans-serif",
                  }}
                >
                  {data.bodyComposition.leanMassLb.toFixed(1)}
                  <span style={{ fontSize: 13, color: C.t4, marginLeft: 3 }}>lb</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Workout History ── */}
      {visibility.showWorkoutHistory && data.workoutHistory && (
        <div style={card} data-testid="public-section-workouts">
          <div style={sectionTitle}>
            <Calendar size={15} color={C.volt} />
            Workout History
          </div>
          <div
            style={{
              background: C.ink3,
              borderRadius: 8,
              padding: "10px 14px",
              marginBottom: 12,
              display: "inline-block",
            }}
          >
            <VLabel color={C.t5} style={{ marginBottom: 3 }}>
              Total sessions
            </VLabel>
            <div
              style={{
                color: C.volt,
                fontSize: 28,
                fontWeight: 700,
                fontFamily: "'Rajdhani',sans-serif",
              }}
            >
              {data.workoutHistory.totalSessions}
            </div>
          </div>
          {data.workoutHistory.recentSessions.length > 0 && (
            <div>
              <VLabel color={C.t5} style={{ marginBottom: 8 }}>
                Recent sessions
              </VLabel>
              {data.workoutHistory.recentSessions.map((s, i) => (
                <div
                  key={i}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "8px 0",
                    borderBottom: i < data.workoutHistory!.recentSessions.length - 1
                      ? `1px solid ${C.seam}`
                      : "none",
                  }}
                >
                  <div>
                    <div style={{ color: C.t2, fontSize: 13, fontWeight: 600, fontFamily: "'DM Sans',sans-serif" }}>
                      {s.name}
                    </div>
                    <div style={{ color: C.t5, fontSize: 11, fontFamily: "'DM Sans',sans-serif" }}>
                      {fmtDate(s.date)}
                    </div>
                  </div>
                  <div style={{ color: C.t4, fontSize: 12, fontFamily: "'DM Sans',sans-serif" }}>
                    {s.duration} min
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Personal Records ── */}
      {visibility.showPersonalRecords && data.personalRecords && data.personalRecords.length > 0 && (
        <div style={card} data-testid="public-section-prs">
          <div style={sectionTitle}>
            <Trophy size={15} color={C.orange} />
            Personal Records
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {data.personalRecords.map((pr, i) => (
              <div
                key={i}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "10px 12px",
                  background: C.ink3,
                  borderRadius: 7,
                }}
              >
                <div>
                  <div style={{ color: C.t2, fontSize: 13, fontWeight: 600, fontFamily: "'DM Sans',sans-serif" }}>
                    {pr.exercise}
                  </div>
                  <div style={{ color: C.t5, fontSize: 11, fontFamily: "'DM Sans',sans-serif" }}>
                    {fmtDate(pr.date)}
                  </div>
                </div>
                <div
                  style={{
                    color: C.orange,
                    fontSize: 18,
                    fontWeight: 700,
                    fontFamily: "'Rajdhani',sans-serif",
                  }}
                >
                  {pr.weight}
                  <span style={{ fontSize: 11, color: C.t4, marginLeft: 2, fontWeight: 500 }}>
                    {pr.unit}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Goals ── */}
      {visibility.showGoals && data.goals && data.goals.length > 0 && (
        <div style={card} data-testid="public-section-goals">
          <div style={sectionTitle}>
            <Target size={15} color={C.emerald} />
            Goals
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {data.goals.map((g, i) => (
              <div key={i}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "baseline",
                    marginBottom: 6,
                  }}
                >
                  <div style={{ color: C.t2, fontSize: 13, fontWeight: 600, fontFamily: "'DM Sans',sans-serif" }}>
                    {g.name}
                  </div>
                  <div style={{ color: C.t4, fontSize: 11, fontFamily: "'DM Sans',sans-serif" }}>
                    {g.currentValue} / {g.targetValue} {g.unit}
                  </div>
                </div>
                <div
                  style={{
                    height: 6,
                    background: C.seam,
                    borderRadius: 3,
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      height: "100%",
                      width: `${Math.min(100, Math.max(0, g.percent))}%`,
                      background: g.percent >= 100 ? C.emerald : C.volt,
                      borderRadius: 3,
                      transition: "width 1s cubic-bezier(.4,0,.2,1)",
                    }}
                  />
                </div>
                <div
                  style={{
                    color: g.percent >= 100 ? C.emerald : C.t5,
                    fontSize: 10,
                    fontFamily: "'DM Sans',sans-serif",
                    marginTop: 4,
                    textAlign: "right",
                  }}
                >
                  {g.percent >= 100 ? "Achieved!" : `${Math.round(g.percent)}%`}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Progress Photos notice ── */}
      {visibility.showProgressPhotos && (
        <div style={card} data-testid="public-section-photos">
          <div style={sectionTitle}>
            <Camera size={15} color={C.amber} />
            Progress Photos
          </div>
          <div style={{ color: C.t4, fontSize: 13, fontFamily: "'DM Sans',sans-serif" }}>
            Progress photo sharing is available in the VOLT mobile app.
          </div>
        </div>
      )}

      {/* ── VOLT footer ── */}
      <div
        data-testid="volt-footer"
        style={{
          marginTop: 32,
          padding: "16px 0",
          borderTop: `1px solid ${C.seam}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
        }}
      >
        <div
          style={{
            width: 20,
            height: 20,
            borderRadius: 5,
            background: C.volt,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <ExternalLink size={11} color={C.void} />
        </div>
        <span
          style={{
            color: C.t5,
            fontSize: 12,
            fontFamily: "'DM Sans',sans-serif",
          }}
        >
          Tracked with{" "}
          <span style={{ color: C.volt, fontWeight: 700 }}>VOLT</span>
        </span>
      </div>
    </div>
  );
}

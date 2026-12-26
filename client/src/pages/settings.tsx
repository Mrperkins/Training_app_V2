// Task #397 — Athlete Settings hub. Six sections backed by /api/me/preferences,
// /api/me/account, /api/me/change-password, /api/me/export, /api/me, and the
// existing Stripe portal endpoint. The UI deliberately uses the standard
// shadcn primitives (Card / Button / Input / Switch) so it inherits the
// Aithōs dark-only theme tokens without any per-page color work.
import { WEARABLES_ENABLED } from "@shared/features";
import { SKINS, resolveSkinId } from "@/lib/skins";
import { AiUsagePanel } from "@/components/ai-usage";
import { useTenant, PoweredBy } from "@/lib/tenant";
import { TenantPlans } from "@/components/tenant-plans";
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { useSubscription, getTierLabel } from "@/hooks/use-subscription";
import {
  DEFAULT_USER_PREFERENCES,
  type UserPreferences,
  type NotificationPrefKey,
} from "@shared/schema";
import {
  Ruler, Bell, Plug, UserCog, Database, CreditCard,
  Download, LogOut, Trash2, Loader2, ArrowLeft, ExternalLink,
  Sparkles as SparklesIcon,
} from "lucide-react";
import { asDate } from "@/lib/dates";

const NOTIFICATION_ROWS: Array<{ key: NotificationPrefKey; label: string; hint: string }> = [
  { key: "notifTraining",      label: "Training",        hint: "Session reminders, deload alerts" },
  { key: "notifRecovery",      label: "Recovery",        hint: "Readiness, fatigue, sleep nudges" },
  { key: "notifNutrition",     label: "Nutrition",       hint: "Macro, hydration, meal-plan changes" },
  { key: "notifSupplements",   label: "Supplements",     hint: "Loading phases, refill reminders" },
  { key: "notifPrs",           label: "Personal records", hint: "PR celebrations and milestones" },
  { key: "notifCoachMessages", label: "Coach messages",  hint: "Direct messages and broadcasts" },
];

function SectionCard({
  icon: Icon, title, description, children, testId,
}: {
  icon: any; title: string; description: string; children: React.ReactNode; testId: string;
}) {
  return (
    <Card data-testid={testId}>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="rounded-md bg-muted p-2 text-primary">
            <Icon className="h-4 w-4" />
          </div>
          <div>
            <CardTitle className="text-base">{title}</CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}

function YourCoach() {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const { data } = useQuery<{ coachProfile: { businessName: string | null } | null } | null>({ queryKey: ["/api/me/coach"] });
  const leave = useMutation({
    mutationFn: () => apiRequest("DELETE", "/api/me/coach"),
    // The menu, plan and branding all depend on having a coach.
    onSuccess: () => { queryClient.clear(); window.location.href = "/"; },
    onError: (e: any) => { setOpen(false); toast({ title: "You're still with your coach", description: e.message, variant: "destructive" }); },
  });
  if (!data) return null;
  const name = data.coachProfile?.businessName || "your coach";
  return (
    <SectionCard icon={UserCog} title="Your coach" description={`${name.charAt(0).toUpperCase()}${name.slice(1)} can see your training, food, body and health entries.`} testId="card-settings-coach">
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild><Button variant="outline" data-testid="button-leave-coach">Leave {name}</Button></DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Leave {name}?</DialogTitle>
            <DialogDescription>They stop seeing your data right away. Your program and everything you logged stay with you. To come back you'll need a new invite.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>Stay</Button>
            <Button variant="destructive" onClick={() => leave.mutate()} disabled={leave.isPending} data-testid="button-confirm-leave-coach">{leave.isPending ? "Leaving…" : "Leave coach"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SectionCard>
  );
}

function UnitsAndDisplay({ prefs }: { prefs: UserPreferences }) {
  const tenantSkinLocked = !!useTenant().tenant?.skin;
  const { toast } = useToast();
  const mutation = useMutation({
    mutationFn: async (patch: Partial<UserPreferences>) => {
      await apiRequest("PATCH", "/api/me/preferences", patch);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/me/preferences"] });
      toast({ title: "Preferences saved" });
    },
    onError: (e: any) => toast({ title: "Couldn't save", description: e.message, variant: "destructive" }),
  });

  return (
    <SectionCard icon={Ruler} title="Units & display" description="How weights, distances, and times are shown across the app." testId="card-settings-units">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <Label>Weight</Label>
          <Select value={prefs.unitWeight} onValueChange={(v) => mutation.mutate({ unitWeight: v as "lb" | "kg" })}>
            <SelectTrigger aria-label="Weight unit" data-testid="select-unit-weight"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="lb">Pounds (lb)</SelectItem>
              <SelectItem value="kg">Kilograms (kg)</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Distance</Label>
          <Select value={prefs.unitDistance} onValueChange={(v) => mutation.mutate({ unitDistance: v as "mi" | "km" })}>
            <SelectTrigger aria-label="Distance unit" data-testid="select-unit-distance"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="mi">Miles (mi)</SelectItem>
              <SelectItem value="km">Kilometers (km)</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Time format</Label>
          <Select value={prefs.timeFormat} onValueChange={(v) => mutation.mutate({ timeFormat: v as "12h" | "24h" })}>
            <SelectTrigger aria-label="Time format" data-testid="select-time-format"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="12h">12-hour (1:30 PM)</SelectItem>
              <SelectItem value="24h">24-hour (13:30)</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Language</Label>
          <Select value={prefs.language} onValueChange={(v) => mutation.mutate({ language: v })}>
            <SelectTrigger aria-label="Language" data-testid="select-language"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="en">English</SelectItem>
              <SelectItem value="es">Español (preview)</SelectItem>
              <SelectItem value="pt">Português (preview)</SelectItem>
              <SelectItem value="fr">Français (preview)</SelectItem>
              <SelectItem value="de">Deutsch (preview)</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {!tenantSkinLocked && <div>
          <Label>Style</Label>
          <Select value={resolveSkinId((prefs as any).skinPreference)} onValueChange={(v) => mutation.mutate({ skinPreference: v } as any)}>
            <SelectTrigger aria-label="Look" data-testid="select-skin"><SelectValue /></SelectTrigger>
            <SelectContent>
              {SKINS.map((sk) => <SelectItem key={sk.id} value={sk.id}>{sk.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>}
        <div>
          <Label>Theme</Label>
          <Select value={prefs.themePreference} onValueChange={(v) => mutation.mutate({ themePreference: v as "light" | "dark" | "system" })}>
            <SelectTrigger aria-label="Light or dark" data-testid="select-theme"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="system">Match my device</SelectItem>
              <SelectItem value="light">Light</SelectItem>
              <SelectItem value="dark">Dark</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
    </SectionCard>
  );
}

function NotificationsSection({ prefs }: { prefs: UserPreferences }) {
  const { toast } = useToast();
  const mutation = useMutation({
    mutationFn: async (patch: Partial<UserPreferences>) => {
      await apiRequest("PATCH", "/api/me/preferences", patch);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/me/preferences"] }),
    onError: (e: any) => toast({ title: "Couldn't save", description: e.message, variant: "destructive" }),
  });

  const [start, setStart] = useState(prefs.quietHoursStart);
  const [end, setEnd] = useState(prefs.quietHoursEnd);
  useEffect(() => { setStart(prefs.quietHoursStart); setEnd(prefs.quietHoursEnd); }, [prefs.quietHoursStart, prefs.quietHoursEnd]);

  return (
    <SectionCard icon={Bell} title="Notifications" description="Per-category toggles and a quiet-hours window. Drives your AI Inbox." testId="card-settings-notifications">
      <div className="space-y-3">
        {NOTIFICATION_ROWS.map((row) => (
          <div key={row.key} className="flex items-center justify-between gap-4 py-1">
            <div>
              <Label className="text-sm">{row.label}</Label>
              <p className="text-xs text-muted-foreground">{row.hint}</p>
            </div>
            <Switch
              checked={prefs[row.key]}
              aria-label={row.label}
              onCheckedChange={(v) => mutation.mutate({ [row.key]: v } as Partial<UserPreferences>)}
              data-testid={`switch-${row.key}`}
            />
          </div>
        ))}
      </div>
      <Separator />
      <div>
        <Label className="text-sm">Quiet hours</Label>
        <p className="text-xs text-muted-foreground mb-2">No notifications between these times. Leave both blank to disable.</p>
        <div className="flex items-center gap-2">
          <Input
            type="time"
            value={start}
            onChange={(e) => setStart(e.target.value)}
            onBlur={() => start !== prefs.quietHoursStart && mutation.mutate({ quietHoursStart: start })}
            className="w-32"
            aria-label="Quiet hours start" data-testid="input-quiet-start"
          />
          <span className="text-muted-foreground">to</span>
          <Input
            type="time"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
            onBlur={() => end !== prefs.quietHoursEnd && mutation.mutate({ quietHoursEnd: end })}
            className="w-32"
            aria-label="Quiet hours end" data-testid="input-quiet-end"
          />
        </div>
      </div>
    </SectionCard>
  );
}

function ConnectionsSection() {
  // Surface the live sync status for each provider so athletes can spot
  // a stalled connection without leaving Settings. Mirrors the shape
  // returned by /api/wearables/connections (provider id, label, status,
  // lastSuccessfulSyncAt). We render a small chip per provider; the
  // full management UI still lives at /connections.
  type ProviderRow = {
    id: string;
    label: string;
    connected: boolean;
    status: string;
    lastSuccessfulSyncAt: string | null;
    lastError: string | null;
    deviceLabel: string | null;
  };
  const { data, isLoading } = useQuery<{ providers: ProviderRow[] }>({
    queryKey: ["/api/wearables/connections"],
  });
  const providers = data?.providers ?? [];
  const fmtSync = (iso: string | null) => {
    if (!iso) return "never synced";
    const d = asDate(iso);
    const mins = Math.round((Date.now() - d.getTime()) / 60000);
    if (mins < 1) return "synced just now";
    if (mins < 60) return `synced ${mins}m ago`;
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return `synced ${hrs}h ago`;
    const days = Math.round(hrs / 24);
    return `synced ${days}d ago`;
  };
  return (
    <SectionCard icon={Plug} title="Connections" description="Wearables and external sources feeding your training data." testId="card-settings-connections">
      <div className="space-y-2">
        {isLoading && (
          <p className="text-sm text-muted-foreground" data-testid="text-connections-loading">Loading connections…</p>
        )}
        {!isLoading && providers.length === 0 && (
          <p className="text-sm text-muted-foreground">No providers available.</p>
        )}
        {providers.map(p => {
          const failing = p.connected && p.lastError;
          const dotColor = !p.connected ? "bg-muted" : failing ? "bg-destructive" : "bg-emerald-500";
          return (
            <div
              key={p.id}
              className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2"
              data-testid={`row-connection-${p.id}`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className={`inline-block h-2 w-2 rounded-full ${dotColor}`} />
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate" data-testid={`text-connection-name-${p.id}`}>
                    {p.label}
                    {p.deviceLabel ? <span className="text-muted-foreground font-normal"> · {p.deviceLabel}</span> : null}
                  </p>
                  <p className="text-xs text-muted-foreground" data-testid={`text-connection-status-${p.id}`}>
                    {!p.connected
                      ? "Not connected"
                      : failing
                      ? `Sync failing — ${p.lastError}`
                      : fmtSync(p.lastSuccessfulSyncAt)}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
        <Link href="/connections">
          <Button variant="outline" className="w-full sm:w-auto mt-2" data-testid="link-manage-connections">
            Manage connections <ExternalLink className="ml-2 h-3.5 w-3.5" />
          </Button>
        </Link>
      </div>
    </SectionCard>
  );
}

function ConfirmEmailNote({ email, confirmed }: { email: string | null; confirmed: boolean }) {
  const { data } = useQuery<{ emailDelivery?: boolean }>({ queryKey: ["/api/auth/providers"] });
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!email || confirmed || !data?.emailDelivery) return null;
  const send = async () => {
    setBusy(true);
    const r = await fetch("/api/auth/send-confirmation", { method: "POST", credentials: "include" }).catch(() => null);
    setNote((await r?.json().catch(() => null))?.message ?? "Couldn't send the email. Try again.");
    setBusy(false);
  };
  return (
    <p className="text-sm text-muted-foreground mt-2" data-testid="text-email-unconfirmed">
      {note ?? <>Not confirmed yet. <button type="button" onClick={send} disabled={busy} className="underline" data-testid="button-send-confirmation">Send the link again</button></>}
    </p>
  );
}

function AccountSection() {
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const [firstName, setFirstName] = useState(user?.firstName ?? "");
  const [lastName, setLastName] = useState(user?.lastName ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);

  useEffect(() => {
    setFirstName(user?.firstName ?? "");
    setLastName(user?.lastName ?? "");
    setEmail(user?.email ?? "");
  }, [user?.firstName, user?.lastName, user?.email]);

  const accountMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("PATCH", "/api/me/account", { firstName, lastName: lastName || null, email });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auth/user"] });
      toast({ title: "Account updated" });
    },
    onError: (e: any) => toast({ title: "Couldn't update", description: e.message, variant: "destructive" }),
  });

  const passwordMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/me/change-password", { currentPassword, newPassword });
    },
    onSuccess: () => {
      setCurrentPassword(""); setNewPassword("");
      toast({ title: "Password updated" });
    },
    onError: (e: any) => toast({ title: "Couldn't change password", description: e.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("DELETE", "/api/me", { confirm: "DELETE" });
    },
    onSuccess: () => {
      window.location.href = "/";
    },
    onError: (e: any) => toast({ title: "Couldn't delete account", description: e.message, variant: "destructive" }),
  });

  return (
    <SectionCard icon={UserCog} title="Account" description="Profile basics, password, and sign out." testId="card-settings-account">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <Label>First name</Label>
          <Input value={firstName} onChange={(e) => setFirstName(e.target.value)} aria-label="First name" data-testid="input-first-name" />
        </div>
        <div>
          <Label>Last name</Label>
          <Input value={lastName} onChange={(e) => setLastName(e.target.value)} aria-label="Last name" data-testid="input-last-name" />
        </div>
        <div className="sm:col-span-2">
          <Label>Email</Label>
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Email" data-testid="input-email" />
          <ConfirmEmailNote email={user?.email ?? null} confirmed={!!(user as any)?.emailVerifiedAt} />
        </div>
      </div>
      <Button
        onClick={() => accountMutation.mutate()}
        disabled={accountMutation.isPending}
        data-testid="button-save-account"
      >
        {accountMutation.isPending && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
        Save profile
      </Button>

      <Separator />
      <div className="space-y-3">
        <Label className="text-sm">Change password</Label>
        <Input type="password" placeholder="Current password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} data-testid="input-current-password" />
        <Input type="password" placeholder="New password (min 8 chars)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} data-testid="input-new-password" />
        <Button
          variant="outline"
          onClick={() => passwordMutation.mutate()}
          disabled={passwordMutation.isPending || !currentPassword || newPassword.length < 8}
          data-testid="button-change-password"
        >
          {passwordMutation.isPending && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
          Update password
        </Button>
      </div>

      <Separator />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => logout()} data-testid="button-sign-out">
          <LogOut className="mr-2 h-3.5 w-3.5" /> Sign out
        </Button>
        <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
          <DialogTrigger asChild>
            <Button variant="destructive" data-testid="button-open-delete-account">
              <Trash2 className="mr-2 h-3.5 w-3.5" /> Delete account
            </Button>
          </DialogTrigger>
          <DialogContent data-testid="dialog-delete-account">
            <DialogHeader>
              <DialogTitle>Delete your account?</DialogTitle>
              <DialogDescription>
                You'll be signed out everywhere and any subscription stops renewing. Sign in within 30 days to restore your account. After that, your data is permanently erased. Type <strong>DELETE</strong> to confirm.
              </DialogDescription>
            </DialogHeader>
            <Input
              placeholder='Type "DELETE" to confirm'
              value={deleteConfirm}
              onChange={(e) => setDeleteConfirm(e.target.value)}
              data-testid="input-delete-confirm"
            />
            <DialogFooter>
              <Button variant="outline" onClick={() => setDeleteOpen(false)} data-testid="button-cancel-delete">Cancel</Button>
              <Button
                variant="destructive"
                disabled={deleteConfirm !== "DELETE" || deleteMutation.isPending}
                onClick={() => deleteMutation.mutate()}
                data-testid="button-confirm-delete"
              >
                {deleteMutation.isPending && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
                Delete account
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </SectionCard>
  );
}

function DataSection() {
  const { toast } = useToast();
  const [downloading, setDownloading] = useState(false);

  async function handleExport() {
    setDownloading(true);
    try {
      const res = await fetch("/api/me/export", { credentials: "include" });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `aithos-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      toast({ title: "Export failed", description: e.message, variant: "destructive" });
    } finally {
      setDownloading(false);
    }
  }

  return (
    <SectionCard icon={Database} title="Data" description="Download a JSON copy of your training history or request a full deletion." testId="card-settings-data">
      <div className="flex flex-wrap gap-2">
        <Button onClick={handleExport} disabled={downloading} data-testid="button-export-data">
          {downloading ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : <Download className="mr-2 h-3.5 w-3.5" />}
          Export my data (JSON)
        </Button>
        <Button asChild variant="outline" data-testid="button-request-deletion">
          <a href="mailto:privacy@aithos.fit?subject=Data%20deletion%20request">
            Request full deletion
          </a>
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Export includes your profile, body composition, daily check-ins, supplements, progress photos and the last 12 months of nutrition logs.
      </p>
    </SectionCard>
  );
}

function SubscriptionSection() {
  const { toast } = useToast();
  const { data: sub } = useSubscription();
  const portalMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/me/billing-portal", {});
      return res.json() as Promise<{ url?: string; configured: boolean; message?: string }>;
    },
    onSuccess: (result) => {
      if (result.url) window.location.href = result.url;
      else toast({ title: "Stripe portal unavailable", description: result.message ?? "No active subscription", variant: "destructive" });
    },
    onError: (e: any) => toast({ title: "Couldn't open billing portal", description: e.message, variant: "destructive" }),
  });

  const renewal = sub?.currentPeriodEnd
    ? new Date(sub.currentPeriodEnd).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
    : null;

  return (
    <SectionCard icon={CreditCard} title="Subscription" description="Your plan, renewal, and Stripe billing portal." testId="card-settings-subscription">
      <div className="grid grid-cols-2 gap-4 text-sm">
        <div>
          <p className="text-xs text-muted-foreground uppercase tracking-wider">Plan</p>
          <p className="font-medium" data-testid="text-current-plan">{getTierLabel(sub?.tier ?? "free")}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground uppercase tracking-wider">Status</p>
          <p className="font-medium capitalize" data-testid="text-subscription-status">{sub?.status ?? "—"}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground uppercase tracking-wider">Renews</p>
          <p className="font-medium" data-testid="text-renewal-date">{renewal ?? "—"}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground uppercase tracking-wider">Billing</p>
          <p className="font-medium capitalize" data-testid="text-billing-interval">{sub?.billingInterval ?? "—"}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 pt-2">
        <Button
          onClick={() => portalMutation.mutate()}
          disabled={portalMutation.isPending || !sub?.hasStripeCustomer}
          data-testid="button-billing-portal"
        >
          {portalMutation.isPending && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
          Manage in Stripe
        </Button>
        <Link href="/pricing">
          <Button variant="outline" data-testid="link-change-plan">Change plan</Button>
        </Link>
      </div>
      {!sub?.hasStripeCustomer && (
        <p className="text-xs text-muted-foreground" data-testid="text-portal-disabled-note">
          The Stripe portal becomes available once you have an active paid subscription.
        </p>
      )}
    </SectionCard>
  );
}

export default function SettingsPage() {
  const { data, isLoading } = useQuery<UserPreferences>({
    queryKey: ["/api/me/preferences"],
  });
  const prefs = data ?? DEFAULT_USER_PREFERENCES;
  const { tenant } = useTenant();
  const { toast } = useToast();
  // Back from a coach-plan checkout.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("plan") !== "success") return;
    toast({ title: "You're subscribed", description: "Your plan is active. It can take a moment to show here." });
    queryClient.invalidateQueries({ queryKey: ["/api/tenant/subscription"] });
    queryClient.invalidateQueries({ queryKey: ["/api/profile"] });
    window.history.replaceState(null, "", window.location.pathname);
  }, [toast]);

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 space-y-4 pb-24" data-testid="page-settings">
      <div className="flex items-center gap-3 mb-2">
        <Link href="/profile">
          <Button aria-label="Back" variant="ghost" size="icon" data-testid="link-back-profile"><ArrowLeft className="h-4 w-4" /></Button>
        </Link>
        <div>
          <h1 className="text-xl font-semibold">Settings</h1>
          <p className="text-xs text-muted-foreground">Units, notifications, account, data and your subscription.</p>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-12" data-testid="loading-settings">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <>
          <UnitsAndDisplay prefs={prefs} />
          <SectionCard icon={SparklesIcon} title="AI coaching usage" description="Your plan's AI allowance and extra credits." testId="section-ai-usage">
            <AiUsagePanel />
          </SectionCard>
          <NotificationsSection prefs={prefs} />
          {WEARABLES_ENABLED && <ConnectionsSection />}
          <YourCoach />
          <AccountSection />
          <DataSection />
          {tenant ? (
            <SectionCard icon={CreditCard} title={tenant.sellsPlans ? "Your plan" : "Membership"} description={`Your ${tenant.appName} membership.`} testId="section-tenant-plan">
              <TenantPlans />
            </SectionCard>
          ) : <SubscriptionSection />}
          <PoweredBy style={{ paddingTop: 8 }} />
        </>
      )}
    </div>
  );
}

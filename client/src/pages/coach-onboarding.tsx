import { useState, useEffect, type ReactNode, type CSSProperties } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useLocation } from "wouter";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Form, FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { C, Ic, tint } from "@/lib/volt";
import { COACH_TIERS, type CoachTierId } from "@shared/schema";
import { CoachPricingCredentials } from "@/components/coach-pricing-credentials";
import {
  Check, Copy, ExternalLink, ChevronRight, ChevronLeft,
  Users, Zap, BarChart3, Megaphone, Brain, Video, AlertTriangle,
} from "lucide-react";

const TOTAL_STEPS = 6;

// Popular tier ids — avoids (t as any) casts
const POPULAR_TIERS: ReadonlySet<CoachTierId> = new Set<CoachTierId>(["studio"]);

const brandSchema = z.object({
  businessName: z.string().min(1, "Business name is required").max(80),
  tagline: z.string().max(120).optional().or(z.literal("")),
  slug: z
    .string()
    .min(2, "Minimum 2 characters")
    .max(40)
    .regex(/^[a-z0-9-]+$/, "Only lowercase letters, numbers, and hyphens")
    .optional()
    .or(z.literal("")),
  bio: z.string().max(500).optional().or(z.literal("")),
});
type BrandForm = z.infer<typeof brandSchema>;

function slugify(v: string) {
  return v
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}

function ProgressBar({ step }: { step: number }) {
  const pct = Math.round(((step - 1) / (TOTAL_STEPS - 1)) * 100);
  return (
    <div style={{ width: "100%", height: 2, background: C.ink4, position: "relative" }}>
      <div
        style={{
          position: "absolute", left: 0, top: 0, bottom: 0,
          width: `${pct}%`,
          background: C.volt,
          transition: "width 0.35s ease",
        }}
      />
    </div>
  );
}

function StepHeader({ step, title, sub }: { step: number; title: string; sub: string }) {
  return (
    <div style={{ padding: "0 0 20px" }}>
      <div style={{ color: C.t4, fontSize: 11, fontWeight: 600, letterSpacing: 2.5, textTransform: "uppercase", fontFamily: "'Rajdhani',sans-serif", marginBottom: 6 }}>
        Step {step} of {TOTAL_STEPS}
      </div>
      <h1 style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 28, fontWeight: 700, color: C.t1, letterSpacing: 1.5, margin: "0 0 6px" }}>
        {title}
      </h1>
      <p style={{ color: C.t3, fontSize: 14, lineHeight: 1.5, margin: 0 }}>{sub}</p>
    </div>
  );
}

function NavRow({
  onBack,
  onNext,
  nextLabel = "Next",
  nextDisabled = false,
  nextLoading = false,
  skipLabel,
  onSkip,
}: {
  onBack?: () => void;
  onNext?: () => void;
  nextLabel?: string;
  nextDisabled?: boolean;
  nextLoading?: boolean;
  skipLabel?: string;
  onSkip?: () => void;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 24, gap: 12 }}>
      <div>
        {onBack && (
          <button
            onClick={onBack}
            data-testid="button-onboarding-back"
            style={{ background: "none", border: "none", color: C.t3, fontSize: 13, cursor: "pointer", padding: "8px 0", display: "flex", alignItems: "center", gap: 4 }}
          >
            <ChevronLeft size={14} /> Back
          </button>
        )}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        {skipLabel && onSkip && (
          <button
            onClick={onSkip}
            data-testid="button-onboarding-skip"
            style={{ background: "none", border: "none", color: C.t3, fontSize: 13, cursor: "pointer", padding: "8px 0" }}
          >
            {skipLabel}
          </button>
        )}
        {onNext && (
          <button
            onClick={onNext}
            disabled={nextDisabled || nextLoading}
            data-testid="button-onboarding-next"
            style={{
              background: nextDisabled ? C.ink4 : C.volt,
              color: nextDisabled ? C.t4 : "#000",
              border: "none",
              borderRadius: 6,
              padding: "10px 22px",
              fontSize: 13,
              fontWeight: 700,
              fontFamily: "'Rajdhani',sans-serif",
              letterSpacing: 1.5,
              textTransform: "uppercase",
              cursor: nextDisabled ? "default" : "pointer",
              display: "flex", alignItems: "center", gap: 6,
              transition: "background 0.15s",
            }}
          >
            {nextLoading ? "Saving…" : nextLabel}
            {!nextLoading && <ChevronRight size={14} />}
          </button>
        )}
      </div>
    </div>
  );
}

function FeatureChip({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderRadius: 8, border: `1px solid ${C.seam}`, background: C.ink3 }}>
      {icon}
      <span style={{ color: C.t2, fontSize: 13, fontFamily: "'DM Sans',sans-serif" }}>{label}</span>
    </div>
  );
}

function Step1Welcome({ onNext }: { onNext: () => void }) {
  return (
    <div>
      <div style={{ textAlign: "center", padding: "24px 0 32px" }}>
        <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 64, height: 64, borderRadius: 16, background: C.volt, marginBottom: 20 }}>
          <Ic n="bolt" sz={32} col="#000" />
        </div>
        <h1 style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 32, fontWeight: 700, letterSpacing: 2, color: C.t1, margin: "0 0 8px" }}>
          WELCOME TO VOLT COACH
        </h1>
        <p style={{ color: C.t3, fontSize: 14, lineHeight: 1.6, maxWidth: 340, margin: "0 auto" }}>
          You're 6 quick steps away from running your coaching business like a pro. Let's get you set up.
        </p>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 32 }}>
        <FeatureChip icon={<Brain size={16} color={C.volt} />} label="AI Daily Briefings — your roster summarised every morning" />
        <FeatureChip icon={<Video size={16} color={C.volt} />} label="Form Audits — AI analysis on every client video" />
        <FeatureChip icon={<AlertTriangle size={16} color={C.volt} />} label="Smart Triage — flag at-risk clients before they go quiet" />
        <FeatureChip icon={<Megaphone size={16} color={C.volt} />} label="Broadcast — message your whole roster in one tap" />
        <FeatureChip icon={<Users size={16} color={C.volt} />} label="Client Roster — track progress, assign programs, log payments" />
      </div>

      <button
        onClick={onNext}
        data-testid="button-onboarding-start"
        style={{
          width: "100%",
          background: C.volt,
          color: "#000",
          border: "none",
          borderRadius: 8,
          padding: "14px",
          fontSize: 15,
          fontWeight: 700,
          fontFamily: "'Rajdhani',sans-serif",
          letterSpacing: 2,
          textTransform: "uppercase",
          cursor: "pointer",
          display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
        }}
      >
        Start Setup <ChevronRight size={16} />
      </button>
    </div>
  );
}

function useSlugCheck(slug: string, debounceMs = 600) {
  const [status, setStatus] = useState<"idle" | "checking" | "available" | "taken">("idle");

  useEffect(() => {
    if (!slug || slug.length < 2) { setStatus("idle"); return; }
    setStatus("checking");
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/coach/slug-check?slug=${encodeURIComponent(slug)}`, { credentials: "include" });
        const data: { available: boolean } = await res.json();
        setStatus(data.available ? "available" : "taken");
      } catch {
        setStatus("idle");
      }
    }, debounceMs);
    return () => clearTimeout(timer);
  }, [slug, debounceMs]);

  return status;
}

function Step2Brand({ onBack, onNext }: { onBack: () => void; onNext: () => void }) {
  const { toast } = useToast();
  const { data: profile } = useQuery<{
    businessName?: string | null;
    tagline?: string | null;
    slug?: string | null;
    bio?: string | null;
  } | null>({
    queryKey: ["/api/coach/profile"],
  });

  const form = useForm<BrandForm>({
    resolver: zodResolver(brandSchema),
    defaultValues: { businessName: "", tagline: "", slug: "", bio: "" },
  });

  useEffect(() => {
    if (profile) {
      form.reset({
        businessName: profile.businessName || "",
        tagline: profile.tagline || "",
        slug: profile.slug || "",
        bio: profile.bio || "",
      });
    }
  }, [profile]);

  const businessName = form.watch("businessName");
  const slugValue = form.watch("slug") ?? "";
  const slugCheckStatus = useSlugCheck(slugValue);

  useEffect(() => {
    const currentSlug = form.getValues("slug");
    if (businessName && !currentSlug) {
      form.setValue("slug", slugify(businessName), { shouldValidate: false });
    }
  }, [businessName]);

  const saveMutation = useMutation({
    mutationFn: async (data: BrandForm) => {
      // Normalize empty strings to null so unique columns (slug) don't
      // collide on the database unique constraint when multiple coaches
      // leave optional fields blank.
      const payload = {
        ...data,
        slug: data.slug?.trim() || null,
        tagline: data.tagline?.trim() || null,
        bio: data.bio?.trim() || null,
      };
      const res = await apiRequest("PATCH", "/api/coach/profile", payload);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as { message?: string }).message || "Failed to save");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/profile"] });
      onNext();
    },
    onError: (e: unknown) => {
      toast({ title: e instanceof Error ? e.message : "Failed to save brand", variant: "destructive" });
    },
  });

  const fieldStyle = {
    background: C.ink3,
    border: `1px solid ${C.seam}`,
    borderRadius: 6,
    color: C.t1,
    fontSize: 14,
    padding: "10px 12px",
    fontFamily: "'DM Sans',sans-serif",
    width: "100%",
    outline: "none",
  };
  const labelStyle: CSSProperties = {
    color: C.t3, fontSize: 11, fontWeight: 600, letterSpacing: 2,
    textTransform: "uppercase", fontFamily: "'Rajdhani',sans-serif",
    display: "block", marginBottom: 6,
  };

  const slugHint = (() => {
    if (!slugValue || slugValue.length < 2) return null;
    if (slugCheckStatus === "checking") return { color: C.t4, text: "Checking availability…" };
    if (slugCheckStatus === "taken") return { color: C.crimson, text: "That slug is already taken" };
    if (slugCheckStatus === "available") return { color: C.emerald, text: "Available" };
    return null;
  })();

  const canSubmit = !saveMutation.isPending && slugCheckStatus !== "taken" && slugCheckStatus !== "checking";

  return (
    <div>
      <StepHeader step={2} title="Your Brand" sub="How clients will see your business. You can change this any time in Settings." />
      <Form {...form}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <FormField
            control={form.control}
            name="businessName"
            render={({ field }) => (
              <FormItem>
                <label style={labelStyle}>Business Name <span style={{ color: C.volt }}>*</span></label>
                <FormControl>
                  <Input {...field} placeholder="e.g. Peak Performance Coaching" data-testid="input-business-name" style={fieldStyle} />
                </FormControl>
                <FormMessage style={{ color: "#f87171", fontSize: 12 }} />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="tagline"
            render={({ field }) => (
              <FormItem>
                <label style={labelStyle}>Tagline <span style={{ color: C.t4 }}>(optional)</span></label>
                <FormControl>
                  <Input {...field} placeholder="e.g. Train smarter. Live stronger." data-testid="input-tagline" style={fieldStyle} />
                </FormControl>
                <FormMessage style={{ color: "#f87171", fontSize: 12 }} />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="slug"
            render={({ field }) => (
              <FormItem>
                <label style={labelStyle}>Public URL Slug <span style={{ color: C.t4 }}>(optional)</span></label>
                <FormControl>
                  <Input {...field} placeholder="e.g. peak-performance" data-testid="input-slug" style={{
                    ...fieldStyle,
                    borderColor: slugCheckStatus === "taken" ? C.crimson : slugCheckStatus === "available" ? C.emerald : C.seam,
                  }} />
                </FormControl>
                {field.value && field.value.length >= 2 && (
                  <p style={{ color: C.t4, fontSize: 11, marginTop: 4 }}>
                    volt.app/c/<span style={{ color: C.t2 }}>{field.value}</span>
                  </p>
                )}
                {slugHint && (
                  <p style={{ color: slugHint.color, fontSize: 11, marginTop: 2 }}>{slugHint.text}</p>
                )}
                <FormMessage style={{ color: "#f87171", fontSize: 12 }} />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="bio"
            render={({ field }) => (
              <FormItem>
                <label style={labelStyle}>Short Bio <span style={{ color: C.t4 }}>(optional)</span></label>
                <FormControl>
                  <Textarea
                    {...field}
                    placeholder="Tell clients what makes your coaching unique…"
                    data-testid="input-bio"
                    rows={3}
                    style={{ ...fieldStyle, resize: "none" }}
                  />
                </FormControl>
                <FormMessage style={{ color: "#f87171", fontSize: 12 }} />
              </FormItem>
            )}
          />
        </div>
      </Form>
      <NavRow
        onBack={onBack}
        onNext={form.handleSubmit((data) => saveMutation.mutate(data))}
        nextLabel="Save & Continue"
        nextLoading={saveMutation.isPending}
        nextDisabled={!canSubmit}
      />
    </div>
  );
}

function Step3Pricing({ onBack, onNext }: { onBack: () => void; onNext: () => void }) {
  // Gate: at least one ACTIVE rate must exist before the coach can continue.
  // Accolades / certifications / promos remain optional (no extra blocking).
  const { data: rates } = useQuery<Array<{ id: number; isActive: boolean }>>({
    queryKey: ["/api/coach/rates"],
    staleTime: 0,
  });
  const hasActiveRate = (rates ?? []).some((r) => r.isActive);

  return (
    <div>
      <StepHeader
        step={3}
        title="PRICING & CREDENTIALS"
        sub="Add at least one rate so athletes can book you. Promo banner, discount codes, accolades, and certifications are optional — you can add them now or later from settings."
      />

      <CoachPricingCredentials />

      {!hasActiveRate && (
        <p
          data-testid="text-rates-required"
          style={{
            margin: "12px 0 4px",
            padding: "10px 12px",
            borderRadius: 8,
            border: `1px solid ${tint(C.amber, 35)}`,
            background: tint(C.amber, 10),
            color: C.amber,
            fontSize: 12,
            lineHeight: 1.5,
          }}
        >
          Add at least one active rate above to continue.
        </p>
      )}

      <NavRow
        onBack={onBack}
        onNext={onNext}
        nextLabel="Continue"
        nextDisabled={!hasActiveRate}
      />
    </div>
  );
}

function Step4Plan({ onBack, onNext }: { onBack: () => void; onNext: () => void }) {
  const { toast } = useToast();
  const [selectedTier, setSelectedTier] = useState<CoachTierId | null>(null);
  const [interval, setInterval] = useState<"month" | "year">("month");

  const checkoutMutation = useMutation({
    mutationFn: async ({ tierId, interval }: { tierId: CoachTierId; interval: "month" | "year" }) => {
      const res = await apiRequest("POST", "/api/coach/billing/checkout", { tierId, interval });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as { message?: string }).message || "Checkout failed");
      }
      return res.json() as Promise<{ url?: string }>;
    },
    onSuccess: (data) => {
      if (data.url) window.location.href = data.url;
      else toast({ title: "Checkout session created — redirecting…" });
    },
    onError: (e: unknown) => {
      toast({ title: e instanceof Error ? e.message : "Could not start checkout", variant: "destructive" });
    },
  });

  function handleChooseTier(tierId: CoachTierId) {
    if (tierId === "solo") {
      // Solo is the free (default) tier — no checkout needed, just advance
      onNext();
    } else {
      checkoutMutation.mutate({ tierId, interval });
    }
  }

  return (
    <div>
      <StepHeader step={4} title="Choose Your Plan" sub="Start free with Solo (5 clients). Upgrade any time — or pick a plan now to unlock the full platform." />

      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        {(["month", "year"] as const).map((i) => (
          <button
            key={i}
            onClick={() => setInterval(i)}
            data-testid={`button-interval-${i}`}
            style={{
              flex: 1, padding: "8px", borderRadius: 6,
              background: interval === i ? C.volt : C.ink3,
              color: interval === i ? "#000" : C.t3,
              border: `1px solid ${interval === i ? C.volt : C.seam}`,
              fontSize: 12, fontWeight: 700, fontFamily: "'Rajdhani',sans-serif",
              letterSpacing: 1.5, textTransform: "uppercase", cursor: "pointer",
            }}
          >
            {i === "month" ? "Monthly" : "Yearly (save 17%)"}
          </button>
        ))}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 8 }}>
        {COACH_TIERS.map((t) => {
          const isPopular = POPULAR_TIERS.has(t.id);
          const isSolo = t.id === "solo";
          const cents = interval === "year" ? t.yearlyCents : t.monthlyCents;
          const dollars = Math.floor(cents / 100);
          const isSelected = selectedTier === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setSelectedTier(t.id)}
              data-testid={`card-onboarding-tier-${t.id}`}
              style={{
                width: "100%",
                textAlign: "left",
                border: isSelected
                  ? `1px solid ${C.volt}`
                  : isPopular
                    ? `1px solid ${tint(C.volt, 50)}`
                    : `1px solid ${C.seam}`,
                borderRadius: 8,
                padding: "14px 16px",
                background: isSelected ? tint(C.volt, 10) : isPopular ? tint(C.ink, 93) : C.ink3,
                position: "relative",
                cursor: "pointer",
              }}
            >
              {isPopular && (
                <span style={{ position: "absolute", top: -1, right: 14, background: C.volt, color: "#000", fontSize: 9, fontWeight: 800, letterSpacing: 1.8, textTransform: "uppercase", padding: "2px 8px", borderRadius: "0 0 4px 4px", fontFamily: "'Rajdhani',sans-serif" }}>
                  Popular
                </span>
              )}
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                    <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 16, fontWeight: 700, color: C.t1, letterSpacing: 1 }}>
                      {t.name}
                    </div>
                    {isSelected && <Check size={14} color={C.volt} />}
                  </div>
                  <div style={{ color: C.t3, fontSize: 12, lineHeight: 1.5 }}>{t.blurb}</div>
                </div>
                <div style={{ textAlign: "right", flexShrink: 0 }}>
                  <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 18, fontWeight: 700, color: isSolo ? C.t2 : C.volt }}>
                    ${dollars}
                    <span style={{ fontSize: 11, fontWeight: 400, color: C.t4 }}>/{interval === "year" ? "yr" : "mo"}</span>
                  </div>
                  <div style={{ color: C.t4, fontSize: 11 }}>
                    {t.activeClientCap} clients
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <div style={{ paddingTop: 16, display: "flex", flexDirection: "column", gap: 10 }}>
        {selectedTier && selectedTier !== "solo" ? (
          <button
            onClick={() => handleChooseTier(selectedTier)}
            disabled={checkoutMutation.isPending}
            data-testid="button-start-checkout"
            style={{
              width: "100%",
              background: C.volt,
              color: "#000",
              border: "none",
              borderRadius: 8,
              padding: "13px",
              fontSize: 14,
              fontWeight: 700,
              fontFamily: "'Rajdhani',sans-serif",
              letterSpacing: 1.8,
              textTransform: "uppercase",
              cursor: checkoutMutation.isPending ? "default" : "pointer",
            }}
          >
            {checkoutMutation.isPending ? "Opening Checkout…" : `Subscribe to ${COACH_TIERS.find(t => t.id === selectedTier)?.name} →`}
          </button>
        ) : selectedTier === "solo" ? (
          <button
            onClick={() => handleChooseTier("solo")}
            data-testid="button-choose-solo"
            style={{
              width: "100%",
              background: C.volt,
              color: "#000",
              border: "none",
              borderRadius: 8,
              padding: "13px",
              fontSize: 14,
              fontWeight: 700,
              fontFamily: "'Rajdhani',sans-serif",
              letterSpacing: 1.8,
              textTransform: "uppercase",
              cursor: "pointer",
            }}
          >
            Continue with Solo (Free)
          </button>
        ) : null}
        <NavRow
          onBack={onBack}
          skipLabel="Skip — start free"
          onSkip={onNext}
        />
      </div>
    </div>
  );
}

function Step5Invite({ onBack, onNext }: { onBack: () => void; onNext: () => void }) {
  const { toast } = useToast();
  const [invite, setInvite] = useState<{ token: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const inviteMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/coach/invite");
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as { message?: string }).message || "Could not generate invite");
      }
      return res.json() as Promise<{ token: string }>;
    },
    onSuccess: (data) => setInvite(data),
    onError: (e: unknown) => toast({ title: e instanceof Error ? e.message : "Could not generate invite link", variant: "destructive" }),
  });

  const inviteUrl = invite ? `${window.location.origin}/join/${invite.token}` : "";

  function copyLink() {
    if (!inviteUrl) return;
    navigator.clipboard.writeText(inviteUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    });
  }

  return (
    <div>
      <StepHeader step={5} title="Invite Your First Client" sub="Share a unique invite link. Clients click it, sign up, and land straight on your roster." />

      {!invite ? (
        <button
          onClick={() => inviteMutation.mutate()}
          disabled={inviteMutation.isPending}
          data-testid="button-generate-invite"
          style={{
            width: "100%",
            background: C.volt,
            color: "#000",
            border: "none",
            borderRadius: 8,
            padding: "14px",
            fontSize: 14,
            fontWeight: 700,
            fontFamily: "'Rajdhani',sans-serif",
            letterSpacing: 1.8,
            textTransform: "uppercase",
            cursor: inviteMutation.isPending ? "default" : "pointer",
            marginBottom: 8,
          }}
        >
          {inviteMutation.isPending ? "Generating…" : "Generate Invite Link"}
        </button>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 14px", borderRadius: 8, border: `1px solid ${C.seam}`, background: C.ink3 }}>
            <span style={{ flex: 1, color: C.t2, fontSize: 12, fontFamily: "'DM Sans',sans-serif", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} data-testid="text-invite-url">
              {inviteUrl}
            </span>
            <button
              onClick={copyLink}
              data-testid="button-copy-invite"
              style={{ background: "none", border: "none", cursor: "pointer", color: copied ? C.volt : C.t3, display: "flex", alignItems: "center", gap: 4, flexShrink: 0, padding: 0 }}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              <span style={{ fontSize: 12, fontWeight: 600, fontFamily: "'DM Sans',sans-serif" }}>{copied ? "Copied!" : "Copy"}</span>
            </button>
          </div>
          <p style={{ color: C.t4, fontSize: 12, margin: 0 }}>
            Link expires in 7 days. Generate more from the Connections page.
          </p>
        </div>
      )}

      <NavRow
        onBack={onBack}
        onNext={invite ? onNext : undefined}
        nextLabel="Continue"
        skipLabel="Skip for now"
        onSkip={onNext}
      />
    </div>
  );
}

function Step6Live({ onBack, onFinish, finishing }: { onBack: () => void; onFinish: () => void; finishing: boolean }) {
  const { data: profile } = useQuery<{ slug?: string | null; businessName?: string | null } | null>({
    queryKey: ["/api/coach/profile"],
    staleTime: 0,
  });

  const publicUrl = profile?.slug ? `${window.location.origin}/c/${profile.slug}` : null;

  return (
    <div>
      <div style={{ textAlign: "center", padding: "24px 0 28px" }}>
        <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 64, height: 64, borderRadius: "50%", border: `2px solid ${C.volt}`, marginBottom: 20 }}>
          <Check size={28} color={C.volt} strokeWidth={2.5} />
        </div>
        <h1 style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 30, fontWeight: 700, letterSpacing: 2, color: C.t1, margin: "0 0 8px" }}>
          YOU'RE LIVE
        </h1>
        <p style={{ color: C.t3, fontSize: 14, lineHeight: 1.6, maxWidth: 320, margin: "0 auto" }}>
          Your VOLT Coach account is ready. Here's what to do next:
        </p>
      </div>

      {publicUrl && (
        <div style={{ marginBottom: 16, padding: "12px 14px", borderRadius: 8, border: `1px solid ${tint(C.volt, 30)}`, background: tint(C.volt, 8) }}>
          <div style={{ color: C.t3, fontSize: 11, fontWeight: 600, letterSpacing: 2, textTransform: "uppercase", fontFamily: "'Rajdhani',sans-serif", marginBottom: 4 }}>
            Your Public Page
          </div>
          <a
            href={publicUrl}
            target="_blank"
            rel="noreferrer"
            data-testid="link-public-page"
            style={{ color: C.volt, fontSize: 13, fontFamily: "'DM Sans',sans-serif", wordBreak: "break-all", textDecoration: "none" }}
          >
            {publicUrl}
          </a>
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 28 }}>
        {[
          { icon: <Zap size={16} color={C.volt} />, label: "Check your AI Daily Briefing every morning", href: "/coach" },
          { icon: <Users size={16} color={C.volt} />, label: "View your client roster and send your first invite", href: "/coach/roster" },
          { icon: <BarChart3 size={16} color={C.volt} />, label: "Review incoming form audits from clients", href: "/coach/form-audit" },
        ].map((item) => (
          <a
            key={item.href}
            href={item.href}
            data-testid={`link-live-${item.href.replace(/\//g, "-")}`}
            style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", borderRadius: 8, border: `1px solid ${C.seam}`, background: C.ink3, textDecoration: "none" }}
          >
            {item.icon}
            <span style={{ flex: 1, color: C.t2, fontSize: 13, fontFamily: "'DM Sans',sans-serif" }}>{item.label}</span>
            <ExternalLink size={12} color={C.t4} />
          </a>
        ))}
      </div>

      <button
        onClick={onFinish}
        disabled={finishing}
        data-testid="button-open-dashboard"
        style={{
          width: "100%",
          background: C.volt,
          color: "#000",
          border: "none",
          borderRadius: 8,
          padding: "14px",
          fontSize: 15,
          fontWeight: 700,
          fontFamily: "'Rajdhani',sans-serif",
          letterSpacing: 2,
          textTransform: "uppercase",
          cursor: finishing ? "default" : "pointer",
          display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
        }}
      >
        {finishing ? "Setting up…" : "Open Command Center"}
        {!finishing && <ChevronRight size={16} />}
      </button>

      <div style={{ paddingTop: 12, textAlign: "center" }}>
        <button
          onClick={onBack}
          style={{ background: "none", border: "none", color: C.t4, fontSize: 12, cursor: "pointer" }}
        >
          Go back
        </button>
      </div>
    </div>
  );
}

export default function CoachOnboarding() {
  const [step, setStep] = useState(1);
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  // Guard: completed coaches should never see the wizard again.
  // If onboardingComplete is true, immediately redirect to the command center.
  const { data: guardProfile } = useQuery<{ onboardingComplete?: boolean } | null>({
    queryKey: ["/api/coach/profile"],
    staleTime: 0,
  });
  useEffect(() => {
    if (guardProfile?.onboardingComplete === true) {
      setLocation("/coach");
    }
  }, [guardProfile]);

  const finishMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("PATCH", "/api/coach/onboarding-complete");
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as { message?: string }).message || "Could not save");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/profile"] });
      setLocation("/coach/settings?tab=marketplace");
    },
    onError: (e: unknown) => {
      toast({ title: e instanceof Error ? e.message : "Could not save progress — please try again", variant: "destructive" });
    },
  });

  function next() { setStep((s) => Math.min(s + 1, TOTAL_STEPS)); }
  function back() { setStep((s) => Math.max(s - 1, 1)); }

  return (
    <div
      className="min-h-screen"
      style={{ background: C.ink, color: C.t1, display: "flex", flexDirection: "column" }}
      data-testid="page-coach-onboarding"
    >
      <ProgressBar step={step} />

      <div style={{ flex: 1, maxWidth: 480, width: "100%", margin: "0 auto", padding: "24px 20px 40px" }}>
        {step === 1 && <Step1Welcome onNext={next} />}
        {step === 2 && <Step2Brand onBack={back} onNext={next} />}
        {step === 3 && <Step3Pricing onBack={back} onNext={next} />}
        {step === 4 && <Step4Plan onBack={back} onNext={next} />}
        {step === 5 && <Step5Invite onBack={back} onNext={next} />}
        {step === 6 && (
          <Step6Live
            onBack={back}
            onFinish={() => finishMutation.mutate()}
            finishing={finishMutation.isPending}
          />
        )}
      </div>
    </div>
  );
}

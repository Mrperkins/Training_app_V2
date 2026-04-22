import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Form, FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Dumbbell, X } from "lucide-react";
import { useLocation } from "wouter";
import { applyBrandColor } from "@/lib/branding";
import { C, Ic, Label, Dots, tint } from "@/lib/volt";
import type { CoachAvailability } from "@shared/schema";

interface CoachProfile {
  businessName: string | null;
  slug: string | null;
  bio: string | null;
  tagline: string | null;
  logoUrl: string | null;
  brandColorHex: string | null;
  accentColorHex: string | null;
  heroImageUrl: string | null;
  philosophy: string | null;
  isPubliclyListed: boolean;
  coachingStyle: string | null;
  sessionRateCents: number | null;
  specialties: string[] | null;
  certifications: string[] | null;
  location: string | null;
  pronouns: string | null;
  yearsExperience: number | null;
}

const brandSchema = z.object({
  businessName: z.string().max(80).optional(),
  slug: z.string().min(2).max(40).regex(/^[a-z0-9-]+$/, "Only lowercase letters, numbers, and hyphens").optional().or(z.literal("")),
  bio: z.string().max(500).optional(),
  tagline: z.string().max(120).optional(),
  logoUrl: z.string().optional(),
  heroImageUrl: z.string().url("Must be a valid URL").optional().or(z.literal("")),
  brandColorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Must be a valid hex color like #ff6b00").optional().or(z.literal("")),
  accentColorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Must be a valid hex color like #ff6b00").optional().or(z.literal("")),
  philosophy: z.string().max(800).optional(),
});

const marketplaceSchema = z.object({
  isPubliclyListed: z.boolean(),
  coachingStyle: z.enum(["online", "inperson", "hybrid"]).nullable().optional(),
  sessionRateDollars: z.string().optional(),
  specialties: z.array(z.string()).max(6),
  certifications: z.array(z.string()),
  location: z.string().max(100).optional(),
  pronouns: z.string().max(40).optional(),
  yearsExperience: z.string().optional(),
});

type BrandValues = z.infer<typeof brandSchema>;
type MarketplaceValues = z.infer<typeof marketplaceSchema>;

const SPECIALTIES = [
  "Strength", "Hypertrophy", "Fat Loss", "Endurance",
  "Mobility", "Nutrition", "Sports Performance", "Powerlifting",
  "Olympic Lifting", "HIIT", "Rehabilitation", "Running",
  "Yoga / Flexibility", "CrossFit",
];

const COACHING_STYLES = [
  { id: "online", label: "Online" },
  { id: "inperson", label: "In-Person" },
  { id: "hybrid", label: "Hybrid" },
] as const;

const PRONOUNS_OPTIONS = ["He/Him", "She/Her", "They/Them", "Other"];

const PRESET_COLORS = [
  "#eab308", "#f97316", "#ef4444", "#ec4899",
  "#a855f7", "#3b82f6", "#06b6d4", "#10b981",
];

const sectionStyle: React.CSSProperties = {
  background: C.ink2,
  border: `1px solid ${C.seam}`,
  borderRadius: 12,
  padding: 16,
};

const inputPanelStyle: React.CSSProperties = {
  background: C.ink3,
  border: `1px solid ${C.seam}`,
  borderRadius: 8,
};

const ctaStyle: React.CSSProperties = {
  background: C.volt,
  color: C.ink,
  borderRadius: 8,
  padding: "12px 16px",
  fontFamily: "'Rajdhani',sans-serif",
  fontWeight: 700,
  letterSpacing: "0.05em",
  textTransform: "uppercase",
  border: "none",
  width: "100%",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
};

const ghostStyle: React.CSSProperties = {
  background: "transparent",
  border: `1px solid ${C.seam}`,
  color: C.t2,
  borderRadius: 8,
  padding: "10px 14px",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
};

const SectionHeader = ({ icon, title }: { icon: string; title: string }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
    <Ic n={icon} sz={14} col={C.volt} />
    <Label color={C.t3}>{title}</Label>
  </div>
);

const FieldLabel = ({ children }: { children: React.ReactNode }) => (
  <div style={{ marginBottom: 6 }}>
    <Label color={C.t4}>{children}</Label>
  </div>
);

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const HOURS = Array.from({ length: 24 }, (_, i) => i);

function fmtHour(h: number) {
  if (h === 0) return "12 AM";
  if (h === 12) return "12 PM";
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

interface DaySlot {
  enabled: boolean;
  startHour: number;
  endHour: number;
}

export default function CoachSettings() {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [tab, setTab] = useState<"brand" | "marketplace" | "availability">(() => {
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("tab") === "marketplace") {
      return "marketplace";
    }
    return "brand";
  });
  const [daySlots, setDaySlots] = useState<DaySlot[]>(
    Array.from({ length: 7 }, () => ({ enabled: false, startHour: 9, endHour: 17 }))
  );
  const [previewColor, setPreviewColor] = useState<string | null>(null);
  const [copiedSlug, setCopiedSlug] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [certInput, setCertInput] = useState("");
  const [pronounsPreset, setPronounsPreset] = useState<string>("");

  const { data: profile, isLoading } = useQuery<CoachProfile | null>({
    queryKey: ["/api/coach/profile"],
  });

  const { data: availabilityData } = useQuery<CoachAvailability[]>({
    queryKey: ["/api/coach/availability"],
  });

  useEffect(() => {
    if (availabilityData) {
      const slots: DaySlot[] = Array.from({ length: 7 }, (_, i) => {
        const match = availabilityData.find((a) => a.dayOfWeek === i);
        return match
          ? { enabled: true, startHour: match.startHour, endHour: match.endHour }
          : { enabled: false, startHour: 9, endHour: 17 };
      });
      setDaySlots(slots);
    }
  }, [availabilityData]);

  const availabilityMutation = useMutation({
    mutationFn: async () => {
      const slots = daySlots
        .map((s, i) => ({ ...s, dayOfWeek: i }))
        .filter((s) => s.enabled)
        .map(({ dayOfWeek, startHour, endHour }) => ({ dayOfWeek, startHour, endHour }));
      return apiRequest("POST", "/api/coach/availability", { slots });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/availability"] });
      toast({ title: "Availability saved", description: "Athletes can now see your open time slots." });
    },
    onError: (err: Error) => {
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    },
  });

  const brandForm = useForm<BrandValues>({
    resolver: zodResolver(brandSchema),
    defaultValues: {
      businessName: "", slug: "", bio: "", tagline: "",
      logoUrl: "", heroImageUrl: "", brandColorHex: "", accentColorHex: "", philosophy: "",
    },
  });

  const marketplaceForm = useForm<MarketplaceValues>({
    resolver: zodResolver(marketplaceSchema),
    defaultValues: {
      isPubliclyListed: false,
      coachingStyle: null,
      sessionRateDollars: "",
      specialties: [],
      certifications: [],
      location: "",
      pronouns: "",
      yearsExperience: "",
    },
  });

  useEffect(() => {
    if (profile) {
      brandForm.reset({
        businessName: profile.businessName || "",
        slug: profile.slug || "",
        bio: profile.bio || "",
        tagline: profile.tagline || "",
        logoUrl: profile.logoUrl || "",
        heroImageUrl: profile.heroImageUrl || "",
        brandColorHex: profile.brandColorHex || "",
        accentColorHex: profile.accentColorHex || "",
        philosophy: profile.philosophy || "",
      });
      const savedPronouns = profile.pronouns || "";
      const isPreset = PRONOUNS_OPTIONS.slice(0, 3).includes(savedPronouns);
      setPronounsPreset(savedPronouns ? (isPreset ? savedPronouns : "Other") : "");
      marketplaceForm.reset({
        isPubliclyListed: profile.isPubliclyListed ?? false,
        coachingStyle: (profile.coachingStyle as "online" | "inperson" | "hybrid" | null) ?? null,
        sessionRateDollars: profile.sessionRateCents ? String(Math.round(profile.sessionRateCents / 100)) : "",
        specialties: profile.specialties ?? [],
        certifications: profile.certifications ?? [],
        location: profile.location || "",
        pronouns: savedPronouns,
        yearsExperience: profile.yearsExperience != null ? String(profile.yearsExperience) : "",
      });
      if (profile.brandColorHex) setPreviewColor(profile.brandColorHex);
      if (profile.logoUrl) setLogoPreview(profile.logoUrl);
    }
  }, [profile]);

  const brandMutation = useMutation({
    mutationFn: async (data: BrandValues) => {
      const body: Record<string, string | null> = {};
      for (const [k, v] of Object.entries(data)) {
        body[k] = v === "" ? null : (v as string);
      }
      return apiRequest("PATCH", "/api/coach/profile", body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/profile"] });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/branding"] });
      if (previewColor) applyBrandColor(previewColor);
      toast({ title: "Branding saved", description: "Your changes are live." });
    },
    onError: (err: Error) => {
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    },
  });

  const marketplaceMutation = useMutation({
    mutationFn: async (data: MarketplaceValues) => {
      const rateStr = data.sessionRateDollars?.trim();
      const sessionRateCents = rateStr && !isNaN(Number(rateStr)) && Number(rateStr) > 0
        ? Math.round(Number(rateStr) * 100)
        : null;
      const yoe = data.yearsExperience?.trim();
      const yearsExperience = yoe && !isNaN(Number(yoe)) ? Number(yoe) : null;
      return apiRequest("PATCH", "/api/coach/profile", {
        isPubliclyListed: data.isPubliclyListed,
        coachingStyle: data.coachingStyle ?? null,
        sessionRateCents,
        specialties: data.specialties.length ? data.specialties : null,
        certifications: data.certifications.length ? data.certifications : null,
        location: data.location?.trim() || null,
        pronouns: data.pronouns?.trim() || null,
        yearsExperience,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/profile"] });
      toast({ title: "Marketplace profile saved", description: "Your directory listing is updated." });
    },
    onError: (err: Error) => {
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    },
  });

  const watchedColor = brandForm.watch("brandColorHex");
  const watchedAccent = brandForm.watch("accentColorHex");
  const watchedSlug = brandForm.watch("slug");
  const watchedBizName = brandForm.watch("businessName");
  const watchedTagline = brandForm.watch("tagline");
  const specialties = marketplaceForm.watch("specialties");
  const certifications = marketplaceForm.watch("certifications");
  const coachingStyle = marketplaceForm.watch("coachingStyle");
  const isPubliclyListed = marketplaceForm.watch("isPubliclyListed");

  const onColorChange = (hex: string, field: "brandColorHex" | "accentColorHex") => {
    brandForm.setValue(field, hex);
    if (field === "brandColorHex") setPreviewColor(hex);
  };

  const copySlugLink = () => {
    if (!watchedSlug) return;
    const url = `${window.location.origin}/c/${watchedSlug}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopiedSlug(true);
      setTimeout(() => setCopiedSlug(false), 2000);
    });
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast({ title: "Invalid file", description: "Please upload an image file.", variant: "destructive" });
      return;
    }
    if (file.size > 500 * 1024) {
      toast({ title: "File too large", description: "Logo must be under 500KB.", variant: "destructive" });
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      setLogoPreview(dataUrl);
      brandForm.setValue("logoUrl", dataUrl);
    };
    reader.readAsDataURL(file);
  };

  const toggleSpecialty = (s: string) => {
    const curr = specialties ?? [];
    if (curr.includes(s)) {
      marketplaceForm.setValue("specialties", curr.filter((x) => x !== s));
    } else if (curr.length < 6) {
      marketplaceForm.setValue("specialties", [...curr, s]);
    }
  };

  const addCert = () => {
    const val = certInput.trim();
    if (!val || certifications.includes(val)) return;
    marketplaceForm.setValue("certifications", [...certifications, val]);
    setCertInput("");
  };

  const removeCert = (cert: string) => {
    marketplaceForm.setValue("certifications", certifications.filter((c) => c !== cert));
  };

  if (isLoading) {
    return (
      <div style={{ background: C.ink, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: "80px 0" }}>
        <Dots />
      </div>
    );
  }

  return (
    <div style={{ background: C.ink, minHeight: "100vh" }}>
      <div className="max-w-lg mx-auto pb-24" data-testid="page-coach-settings">
        <div className="px-4 pt-6 pb-4">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <h1 style={{ fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, fontSize: 28, letterSpacing: "-0.5px", color: C.t1, textTransform: "uppercase" }}>
                Coach Settings
              </h1>
              <p style={{ color: C.t4, fontSize: 13, marginTop: 4 }}>Customize your brand and marketplace profile.</p>
            </div>
            <button
              type="button"
              style={{ ...ghostStyle, padding: "8px 12px", fontSize: 12 }}
              onClick={() => setLocation("/")}
              data-testid="button-my-training-settings"
            >
              <Dumbbell style={{ width: 14, height: 14, strokeWidth: 1.6 }} />
              My Training
            </button>
          </div>
        </div>

        {/* Tab navigation */}
        <div className="px-4 mb-4">
          <div style={{ display: "flex", background: C.ink2, borderRadius: 10, padding: 3, gap: 2, border: `1px solid ${C.seam}` }}>
            {(["brand", "marketplace", "availability"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                style={{
                  flex: 1,
                  padding: "8px 0",
                  borderRadius: 8,
                  fontFamily: "'Rajdhani',sans-serif",
                  fontWeight: 700,
                  fontSize: 12,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                  border: "none",
                  cursor: "pointer",
                  background: tab === t ? C.volt : "transparent",
                  color: tab === t ? C.ink : C.t3,
                  transition: "all 0.15s",
                }}
                data-testid={`tab-${t}`}
              >
                {t === "brand" ? "Brand" : t === "marketplace" ? "Marketplace" : "Schedule"}
              </button>
            ))}
          </div>
        </div>

        {/* ── BRAND TAB ─────────────────────────────────────────────────── */}
        {tab === "brand" && (
          <Form {...brandForm}>
            <form onSubmit={brandForm.handleSubmit((d) => brandMutation.mutate(d))} className="space-y-4 px-4">

              <div style={sectionStyle}>
                <SectionHeader icon="person" title="Business Identity" />
                <div className="space-y-3">
                  <FormField control={brandForm.control} name="businessName" render={({ field }) => (
                    <FormItem>
                      <FieldLabel>Business Name</FieldLabel>
                      <FormControl>
                        <Input {...field} placeholder="Elite Performance Coaching" data-testid="input-business-name" style={inputPanelStyle} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={brandForm.control} name="tagline" render={({ field }) => (
                    <FormItem>
                      <FieldLabel>Tagline</FieldLabel>
                      <FormControl>
                        <Input {...field} placeholder="Train smarter. Live stronger." data-testid="input-tagline" style={inputPanelStyle} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={brandForm.control} name="bio" render={({ field }) => (
                    <FormItem>
                      <FieldLabel>Bio</FieldLabel>
                      <FormControl>
                        <Textarea {...field} rows={3} placeholder="Tell prospective clients about your coaching philosophy..." data-testid="input-bio" style={inputPanelStyle} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={brandForm.control} name="philosophy" render={({ field }) => (
                    <FormItem>
                      <FieldLabel>Coaching Philosophy (used by AI auto-replies)</FieldLabel>
                      <FormControl>
                        <Textarea {...field} rows={5} placeholder="Describe how you'd answer common client questions about training, recovery, nutrition, and motivation. The AI uses this to draft replies in your voice." data-testid="input-philosophy" style={inputPanelStyle} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                </div>
              </div>

              <div style={sectionStyle}>
                <SectionHeader icon="activity" title="Public Page" />
                <div className="space-y-3">
                  <FormField control={brandForm.control} name="slug" render={({ field }) => (
                    <FormItem>
                      <FieldLabel>URL Slug</FieldLabel>
                      <FormControl>
                        <div className="flex items-center gap-2">
                          <div className="flex items-center flex-1 overflow-hidden" style={inputPanelStyle}>
                            <span style={{ padding: "8px 12px", fontSize: 11, color: C.t4, background: C.ink4, borderRight: `1px solid ${C.seam}`, flexShrink: 0 }}>/c/</span>
                            <Input {...field} className="border-0 focus-visible:ring-0" placeholder="your-brand" data-testid="input-slug" style={{ background: "transparent", border: "none" }} />
                          </div>
                          {watchedSlug && (
                            <button type="button" style={{ ...ghostStyle, padding: 8, width: 36, height: 36 }} onClick={copySlugLink} data-testid="button-copy-slug">
                              <Ic n={copiedSlug ? "check" : "arrow"} sz={16} col={copiedSlug ? C.emerald : C.t3} />
                            </button>
                          )}
                        </div>
                      </FormControl>
                      {watchedSlug && (
                        <p style={{ fontSize: 10, color: C.t5, marginTop: 4 }}>{window.location.origin}/c/{watchedSlug}</p>
                      )}
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={brandForm.control} name="heroImageUrl" render={({ field }) => (
                    <FormItem>
                      <FieldLabel>Hero Image URL</FieldLabel>
                      <FormControl>
                        <Input {...field} placeholder="https://..." data-testid="input-hero-image" style={inputPanelStyle} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                </div>
              </div>

              <div style={sectionStyle}>
                <SectionHeader icon="drop" title="Brand Colors & Logo" />
                <div className="space-y-4">
                  <div>
                    <FieldLabel>Logo</FieldLabel>
                    <div className="flex items-center gap-3">
                      {logoPreview && (
                        <img src={logoPreview} alt="Logo preview" style={{ width: 48, height: 48, borderRadius: 8, objectFit: "cover", border: `1px solid ${C.seam}` }} data-testid="img-logo-preview" />
                      )}
                      <div className="flex-1 space-y-2">
                        <button
                          type="button"
                          style={{ ...ghostStyle, width: "100%" }}
                          onClick={() => logoInputRef.current?.click()}
                          data-testid="button-upload-logo"
                        >
                          <Ic n="arrow" sz={14} col={C.t3} sx={{ transform: "rotate(-90deg)" }} />
                          Upload Logo
                        </button>
                        <input ref={logoInputRef} type="file" accept="image/*" className="sr-only" onChange={handleLogoUpload} data-testid="input-logo-file" />
                        <FormField control={brandForm.control} name="logoUrl" render={({ field }) => (
                          <FormItem>
                            <FormControl>
                              <Input {...field} placeholder="or paste URL..." style={{ ...inputPanelStyle, fontSize: 12 }} data-testid="input-logo-url" onChange={(e) => { field.onChange(e); setLogoPreview(e.target.value || null); }} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )} />
                      </div>
                    </div>
                  </div>

                  <div>
                    <FieldLabel>Primary Brand Color</FieldLabel>
                    <div className="flex flex-wrap gap-2 mb-2">
                      {PRESET_COLORS.map((color) => (
                        <button
                          key={color}
                          type="button"
                          style={{ width: 32, height: 32, borderRadius: "50%", background: color, border: `2px solid ${watchedColor === color ? C.t1 : "transparent"}` }}
                          onClick={() => onColorChange(color, "brandColorHex")}
                          data-testid={`button-color-${color.replace("#", "")}`}
                        />
                      ))}
                      <label style={{ width: 32, height: 32, borderRadius: "50%", border: `2px dashed ${C.t5}`, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
                        <input type="color" className="sr-only" value={watchedColor || "#eab308"} onChange={(e) => onColorChange(e.target.value, "brandColorHex")} data-testid="input-custom-color" />
                        <span style={{ fontSize: 10, color: C.t4 }}>+</span>
                      </label>
                    </div>
                    <FormField control={brandForm.control} name="brandColorHex" render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <Input {...field} placeholder="#eab308" data-testid="input-brand-color-hex" style={inputPanelStyle} onChange={(e) => { field.onChange(e); if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) setPreviewColor(e.target.value); }} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>

                  <div>
                    <FieldLabel>Accent Color</FieldLabel>
                    <div className="flex flex-wrap gap-2 mb-2">
                      {PRESET_COLORS.map((color) => (
                        <button
                          key={color}
                          type="button"
                          style={{ width: 32, height: 32, borderRadius: "50%", background: color, border: `2px solid ${watchedAccent === color ? C.t1 : "transparent"}` }}
                          onClick={() => onColorChange(color, "accentColorHex")}
                          data-testid={`button-accent-${color.replace("#", "")}`}
                        />
                      ))}
                      <label style={{ width: 32, height: 32, borderRadius: "50%", border: `2px dashed ${C.t5}`, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
                        <input type="color" className="sr-only" value={watchedAccent || "#f97316"} onChange={(e) => onColorChange(e.target.value, "accentColorHex")} data-testid="input-custom-accent" />
                        <span style={{ fontSize: 10, color: C.t4 }}>+</span>
                      </label>
                    </div>
                    <FormField control={brandForm.control} name="accentColorHex" render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <Input {...field} placeholder="#f97316" data-testid="input-accent-color-hex" style={inputPanelStyle} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>
                </div>
              </div>

              <button
                type="button"
                style={{ ...ghostStyle, width: "100%" }}
                onClick={() => setShowPreview(!showPreview)}
                data-testid="button-preview-brand"
              >
                <Ic n={showPreview ? "close" : "check"} sz={14} col={C.t3} />
                {showPreview ? "Hide Preview" : "Preview Your Branded App"}
              </button>

              {showPreview && (
                <div style={{ ...sectionStyle, borderStyle: "dashed" }} data-testid="card-brand-preview">
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
                    <Ic n="check" sz={12} col={C.t3} />
                    <Label color={C.t3}>Branded App Preview</Label>
                  </div>
                  <div style={{ borderRadius: 8, overflow: "hidden", border: `1px solid ${C.seam}`, background: C.ink3 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", background: C.ink2, borderBottom: `1px solid ${C.seam}` }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        {logoPreview ? (
                          <img src={logoPreview} alt="Logo" style={{ width: 32, height: 32, borderRadius: 8, objectFit: "cover" }} />
                        ) : (
                          <div style={{ width: 32, height: 32, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", background: previewColor || C.volt }}>
                            <Dumbbell style={{ width: 16, height: 16, color: C.ink, strokeWidth: 1.6 }} />
                          </div>
                        )}
                        <span style={{ fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, fontSize: 16, letterSpacing: "-0.3px", color: previewColor || C.t1 }}>
                          {watchedBizName || "Your Brand"}
                        </span>
                      </div>
                      <div style={{ width: 32, height: 32, borderRadius: "50%", background: previewColor ? tint(previewColor, 20) : C.ink4 }} />
                    </div>
                    {watchedTagline && (
                      <p style={{ fontSize: 10, textAlign: "center", color: C.t4, padding: "8px 0", fontStyle: "italic" }}>{watchedTagline}</p>
                    )}
                    <div style={{ padding: "12px 16px", display: "flex", flexDirection: "column", gap: 8 }}>
                      <div style={{ height: 12, borderRadius: 4, background: C.ink4, width: "75%" }} />
                      <div style={{ height: 32, borderRadius: 4, background: previewColor ? tint(previewColor, 13) : C.ink4 }} />
                      <div style={{ height: 12, borderRadius: 4, background: C.ink4, width: "50%" }} />
                    </div>
                    <div style={{ padding: "0 16px 12px", display: "flex", gap: 8 }}>
                      {[1, 2, 3].map((i) => (
                        <div key={i} style={{ flex: 1, height: 64, borderRadius: 8, background: previewColor ? tint(previewColor, 10) : C.ink4 }} />
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <button
                type="submit"
                style={{ ...ctaStyle, opacity: brandMutation.isPending ? 0.7 : 1 }}
                disabled={brandMutation.isPending}
                data-testid="button-save-branding"
              >
                {brandMutation.isPending ? <Dots color={C.ink} /> : <Ic n="check" sz={16} col={C.ink} />}
                Save Branding
              </button>
            </form>
          </Form>
        )}

        {/* ── MARKETPLACE TAB ──────────────────────────────────────────── */}
        {tab === "marketplace" && (
          <Form {...marketplaceForm}>
            <form onSubmit={marketplaceForm.handleSubmit((d) => marketplaceMutation.mutate(d))} className="space-y-4 px-4">

              {/* Public listing toggle — most prominent */}
              <div style={{ ...sectionStyle, borderColor: isPubliclyListed ? C.volt : C.seam }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div>
                    <p style={{ fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, fontSize: 15, color: C.t1, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                      List Me Publicly
                    </p>
                    <p style={{ fontSize: 12, color: C.t4, marginTop: 2 }}>
                      {isPubliclyListed ? "You appear in the Find a Coach directory." : "Hidden — only reachable by your invite link."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => marketplaceForm.setValue("isPubliclyListed", !isPubliclyListed)}
                    style={{
                      width: 48, height: 26, borderRadius: 13, border: "none", cursor: "pointer",
                      background: isPubliclyListed ? C.volt : C.ink4,
                      position: "relative", flexShrink: 0, transition: "background 0.2s",
                    }}
                    data-testid="toggle-publicly-listed"
                  >
                    <span style={{
                      position: "absolute", top: 3, left: isPubliclyListed ? 25 : 3,
                      width: 20, height: 20, borderRadius: "50%",
                      background: isPubliclyListed ? C.ink : C.t3,
                      transition: "left 0.2s",
                    }} />
                  </button>
                </div>
              </div>

              {/* Coaching style */}
              <div style={sectionStyle}>
                <SectionHeader icon="activity" title="Coaching Style" />
                <div style={{ display: "flex", gap: 8 }}>
                  {COACHING_STYLES.map(({ id, label }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => marketplaceForm.setValue("coachingStyle", coachingStyle === id ? null : id)}
                      style={{
                        flex: 1, padding: "9px 0", borderRadius: 8, border: "none", cursor: "pointer",
                        fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, fontSize: 12,
                        letterSpacing: "0.05em", textTransform: "uppercase",
                        background: coachingStyle === id ? C.volt : C.ink3,
                        color: coachingStyle === id ? C.ink : C.t3,
                        outline: coachingStyle === id ? "none" : `1px solid ${C.seam}`,
                      }}
                      data-testid={`button-style-${id}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Session rate */}
              <div style={sectionStyle}>
                <SectionHeader icon="bolt" title="Session Rate" />
                <FormField control={marketplaceForm.control} name="sessionRateDollars" render={({ field }) => (
                  <FormItem>
                    <FieldLabel>Price per session (USD) — display only</FieldLabel>
                    <FormControl>
                      <div className="flex items-center" style={inputPanelStyle}>
                        <span style={{ padding: "8px 12px", fontSize: 13, color: C.t4, background: C.ink4, borderRight: `1px solid ${C.seam}`, flexShrink: 0 }}>$</span>
                        <Input {...field} type="number" min="0" placeholder="80" data-testid="input-session-rate" style={{ background: "transparent", border: "none" }} />
                      </div>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
              </div>

              {/* Specialties */}
              <div style={sectionStyle}>
                <SectionHeader icon="brain" title="Specialties" />
                <p style={{ fontSize: 11, color: C.t4, marginBottom: 10 }}>Pick up to 6 that describe your coaching focus.</p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {SPECIALTIES.map((s) => {
                    const active = specialties.includes(s);
                    const disabled = !active && specialties.length >= 6;
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => toggleSpecialty(s)}
                        disabled={disabled}
                        style={{
                          padding: "5px 12px", borderRadius: 20, border: "none", cursor: disabled ? "default" : "pointer",
                          fontFamily: "'DM Sans',sans-serif", fontSize: 12, fontWeight: 500,
                          background: active ? C.volt : C.ink3,
                          color: active ? C.ink : disabled ? C.t5 : C.t2,
                          outline: active ? "none" : `1px solid ${disabled ? C.ink4 : C.seam}`,
                          opacity: disabled ? 0.5 : 1,
                        }}
                        data-testid={`chip-specialty-${s.replace(/\s/g, "-").toLowerCase()}`}
                      >
                        {s}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Certifications */}
              <div style={sectionStyle}>
                <SectionHeader icon="check" title="Certifications & Accolades" />
                <div style={{ display: "flex", gap: 8, marginBottom: certifications.length ? 10 : 0 }}>
                  <Input
                    value={certInput}
                    onChange={(e) => setCertInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCert(); } }}
                    placeholder="NASM, ACE, CSCS, 10+ Years…"
                    data-testid="input-cert"
                    style={{ ...inputPanelStyle, flex: 1 }}
                  />
                  <button type="button" onClick={addCert} style={{ ...ghostStyle, padding: "8px 14px", flexShrink: 0 }} data-testid="button-add-cert">
                    Add
                  </button>
                </div>
                {certifications.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {certifications.map((cert) => (
                      <div
                        key={cert}
                        style={{ display: "flex", alignItems: "center", gap: 4, padding: "4px 10px", borderRadius: 20, background: C.ink3, border: `1px solid ${C.seam}` }}
                        data-testid={`chip-cert-${cert}`}
                      >
                        <span style={{ fontSize: 12, color: C.t2 }}>{cert}</span>
                        <button type="button" onClick={() => removeCert(cert)} style={{ background: "none", border: "none", cursor: "pointer", padding: 0, display: "flex" }} data-testid={`button-remove-cert-${cert}`}>
                          <X style={{ width: 12, height: 12, color: C.t4 }} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* About me fields */}
              <div style={sectionStyle}>
                <SectionHeader icon="person" title="About You" />
                <div className="space-y-3">
                  <FormField control={marketplaceForm.control} name="yearsExperience" render={({ field }) => (
                    <FormItem>
                      <FieldLabel>Years of coaching experience</FieldLabel>
                      <FormControl>
                        <Input {...field} type="number" min="0" max="80" placeholder="5" data-testid="input-years-experience" style={inputPanelStyle} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={marketplaceForm.control} name="location" render={({ field }) => (
                    <FormItem>
                      <FieldLabel>Location (city / country)</FieldLabel>
                      <FormControl>
                        <Input {...field} placeholder="London, UK" data-testid="input-location" style={inputPanelStyle} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <div>
                    <FieldLabel>Pronouns</FieldLabel>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: pronounsPreset === "Other" ? 8 : 0 }}>
                      {PRONOUNS_OPTIONS.map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => {
                            if (pronounsPreset === p) {
                              setPronounsPreset("");
                              marketplaceForm.setValue("pronouns", "");
                            } else {
                              setPronounsPreset(p);
                              if (p !== "Other") marketplaceForm.setValue("pronouns", p);
                            }
                          }}
                          style={{
                            padding: "5px 12px", borderRadius: 20, border: "none", cursor: "pointer",
                            fontFamily: "'DM Sans',sans-serif", fontSize: 12,
                            background: pronounsPreset === p ? C.volt : C.ink3,
                            color: pronounsPreset === p ? C.ink : C.t2,
                            outline: pronounsPreset === p ? "none" : `1px solid ${C.seam}`,
                          }}
                          data-testid={`chip-pronoun-${p.replace("/", "-").toLowerCase()}`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                    {pronounsPreset === "Other" && (
                      <FormField control={marketplaceForm.control} name="pronouns" render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <Input {...field} placeholder="e.g. Ze/Zir" data-testid="input-pronouns-custom" style={inputPanelStyle} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                    )}
                  </div>
                </div>
              </div>

              <button
                type="submit"
                style={{ ...ctaStyle, opacity: marketplaceMutation.isPending ? 0.7 : 1 }}
                disabled={marketplaceMutation.isPending}
                data-testid="button-save-marketplace"
              >
                {marketplaceMutation.isPending ? <Dots color={C.ink} /> : <Ic n="check" sz={16} col={C.ink} />}
                Save Marketplace Profile
              </button>
            </form>
          </Form>
        )}

        {/* ── AVAILABILITY TAB ─────────────────────────────────────────── */}
        {tab === "availability" && (
          <div className="space-y-4 px-4">
            <div style={sectionStyle}>
              <SectionHeader icon="calendar" title="Weekly Availability" />
              <p style={{ fontSize: 12, color: C.t4, marginBottom: 16 }}>
                Set the days and hours you're available each week. Athletes will see these when booking a session.
              </p>
              <div className="space-y-3">
                {DAYS.map((day, i) => {
                  const slot = daySlots[i];
                  return (
                    <div key={day} data-testid={`availability-row-${i}`}>
                      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        <button
                          type="button"
                          onClick={() => {
                            const next = [...daySlots];
                            next[i] = { ...next[i], enabled: !next[i].enabled };
                            setDaySlots(next);
                          }}
                          data-testid={`toggle-day-${i}`}
                          style={{
                            width: 44,
                            height: 24,
                            borderRadius: 12,
                            border: "none",
                            cursor: "pointer",
                            background: slot.enabled ? C.volt : C.ink4,
                            position: "relative",
                            flexShrink: 0,
                            transition: "background 0.15s",
                          }}
                        >
                          <div style={{
                            position: "absolute",
                            top: 3,
                            left: slot.enabled ? 23 : 3,
                            width: 18,
                            height: 18,
                            borderRadius: "50%",
                            background: slot.enabled ? C.ink : C.t4,
                            transition: "left 0.15s",
                          }} />
                        </button>
                        <span style={{
                          fontFamily: "'Rajdhani',sans-serif",
                          fontWeight: 700,
                          fontSize: 14,
                          letterSpacing: "0.05em",
                          color: slot.enabled ? C.t1 : C.t4,
                          width: 36,
                          flexShrink: 0,
                        }}>
                          {day}
                        </span>
                        {slot.enabled && (
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1 }}>
                            <select
                              value={slot.startHour}
                              onChange={(e) => {
                                const next = [...daySlots];
                                const newStart = parseInt(e.target.value, 10);
                                next[i] = {
                                  ...next[i],
                                  startHour: newStart,
                                  endHour: Math.max(next[i].endHour, newStart + 1),
                                };
                                setDaySlots(next);
                              }}
                              data-testid={`select-start-hour-${i}`}
                              style={{
                                background: C.ink3,
                                border: `1px solid ${C.seam}`,
                                borderRadius: 6,
                                color: C.t1,
                                padding: "5px 8px",
                                fontSize: 12,
                                fontFamily: "'DM Sans',sans-serif",
                                flex: 1,
                                minWidth: 0,
                              }}
                            >
                              {HOURS.map((h) => (
                                <option key={h} value={h}>{fmtHour(h)}</option>
                              ))}
                            </select>
                            <span style={{ color: C.t4, fontSize: 12, flexShrink: 0 }}>to</span>
                            <select
                              value={slot.endHour}
                              onChange={(e) => {
                                const next = [...daySlots];
                                next[i] = { ...next[i], endHour: parseInt(e.target.value, 10) };
                                setDaySlots(next);
                              }}
                              data-testid={`select-end-hour-${i}`}
                              style={{
                                background: C.ink3,
                                border: `1px solid ${C.seam}`,
                                borderRadius: 6,
                                color: C.t1,
                                padding: "5px 8px",
                                fontSize: 12,
                                fontFamily: "'DM Sans',sans-serif",
                                flex: 1,
                                minWidth: 0,
                              }}
                            >
                              {HOURS.filter((h) => h > slot.startHour).concat([24]).map((h) => (
                                <option key={h} value={h}>{h === 24 ? "12 AM (+1)" : fmtHour(h)}</option>
                              ))}
                            </select>
                          </div>
                        )}
                        {!slot.enabled && (
                          <span style={{ fontSize: 12, color: C.t5, fontStyle: "italic" }}>Unavailable</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => availabilityMutation.mutate()}
              disabled={availabilityMutation.isPending}
              style={{ ...ctaStyle, opacity: availabilityMutation.isPending ? 0.7 : 1 }}
              data-testid="button-save-availability"
            >
              {availabilityMutation.isPending ? <Dots color={C.ink} /> : <Ic n="check" sz={16} col={C.ink} />}
              Save Availability
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

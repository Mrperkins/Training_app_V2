import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Form, FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Dumbbell } from "lucide-react";
import { useLocation } from "wouter";
import { applyBrandColor } from "@/lib/branding";
import { C, Ic, Label, Dots, tint } from "@/lib/volt";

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
}

const settingsSchema = z.object({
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

type SettingsValues = z.infer<typeof settingsSchema>;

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

export default function CoachSettings() {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [previewColor, setPreviewColor] = useState<string | null>(null);
  const [copiedSlug, setCopiedSlug] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const { data: profile, isLoading } = useQuery<CoachProfile | null>({
    queryKey: ["/api/coach/profile"],
  });

  const form = useForm<SettingsValues>({
    resolver: zodResolver(settingsSchema),
    defaultValues: {
      businessName: "",
      slug: "",
      bio: "",
      tagline: "",
      logoUrl: "",
      heroImageUrl: "",
      brandColorHex: "",
      accentColorHex: "",
      philosophy: "",
    },
  });

  useEffect(() => {
    if (profile) {
      form.reset({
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
      if (profile.brandColorHex) setPreviewColor(profile.brandColorHex);
      if (profile.logoUrl) setLogoPreview(profile.logoUrl);
    }
  }, [profile]);

  const saveMutation = useMutation({
    mutationFn: async (data: SettingsValues) => {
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

  const watchedColor = form.watch("brandColorHex");
  const watchedAccent = form.watch("accentColorHex");
  const watchedSlug = form.watch("slug");
  const watchedBizName = form.watch("businessName");
  const watchedTagline = form.watch("tagline");

  const onColorChange = (hex: string, field: "brandColorHex" | "accentColorHex") => {
    form.setValue(field, hex);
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
      form.setValue("logoUrl", dataUrl);
    };
    reader.readAsDataURL(file);
  };

  if (isLoading) {
    return (
      <div style={{ background: C.ink, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: "80px 0" }}>
        <Dots />
      </div>
    );
  }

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

  return (
    <div style={{ background: C.ink, minHeight: "100vh" }}>
      <div className="max-w-lg mx-auto pb-24" data-testid="page-coach-settings">
        <div className="px-4 pt-6 pb-4">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <h1 style={{ fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, fontSize: 28, letterSpacing: "-0.5px", color: C.t1, textTransform: "uppercase" }}>
                Brand Settings
              </h1>
              <p style={{ color: C.t4, fontSize: 13, marginTop: 4 }}>Customize how your clients experience the app.</p>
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

        <Form {...form}>
          <form onSubmit={form.handleSubmit((d) => saveMutation.mutate(d))} className="space-y-4 px-4">

            <div style={sectionStyle}>
              <SectionHeader icon="person" title="Business Identity" />
              <div className="space-y-3">
                <FormField control={form.control} name="businessName" render={({ field }) => (
                  <FormItem>
                    <FieldLabel>Business Name</FieldLabel>
                    <FormControl>
                      <Input {...field} placeholder="Elite Performance Coaching" data-testid="input-business-name" style={inputPanelStyle} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={form.control} name="tagline" render={({ field }) => (
                  <FormItem>
                    <FieldLabel>Tagline</FieldLabel>
                    <FormControl>
                      <Input {...field} placeholder="Train smarter. Live stronger." data-testid="input-tagline" style={inputPanelStyle} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={form.control} name="bio" render={({ field }) => (
                  <FormItem>
                    <FieldLabel>Bio</FieldLabel>
                    <FormControl>
                      <Textarea {...field} rows={3} placeholder="Tell prospective clients about your coaching philosophy..." data-testid="input-bio" style={inputPanelStyle} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={form.control} name="philosophy" render={({ field }) => (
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
                <FormField control={form.control} name="slug" render={({ field }) => (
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
                <FormField control={form.control} name="heroImageUrl" render={({ field }) => (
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
                      <FormField control={form.control} name="logoUrl" render={({ field }) => (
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
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: "50%",
                          background: color,
                          border: `2px solid ${watchedColor === color ? C.t1 : "transparent"}`,
                        }}
                        onClick={() => onColorChange(color, "brandColorHex")}
                        data-testid={`button-color-${color.replace("#", "")}`}
                      />
                    ))}
                    <label style={{ width: 32, height: 32, borderRadius: "50%", border: `2px dashed ${C.t5}`, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
                      <input type="color" className="sr-only" value={watchedColor || "#eab308"} onChange={(e) => onColorChange(e.target.value, "brandColorHex")} data-testid="input-custom-color" />
                      <span style={{ fontSize: 10, color: C.t4 }}>+</span>
                    </label>
                  </div>
                  <FormField control={form.control} name="brandColorHex" render={({ field }) => (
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
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: "50%",
                          background: color,
                          border: `2px solid ${watchedAccent === color ? C.t1 : "transparent"}`,
                        }}
                        onClick={() => onColorChange(color, "accentColorHex")}
                        data-testid={`button-accent-${color.replace("#", "")}`}
                      />
                    ))}
                    <label style={{ width: 32, height: 32, borderRadius: "50%", border: `2px dashed ${C.t5}`, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
                      <input type="color" className="sr-only" value={watchedAccent || "#f97316"} onChange={(e) => onColorChange(e.target.value, "accentColorHex")} data-testid="input-custom-accent" />
                      <span style={{ fontSize: 10, color: C.t4 }}>+</span>
                    </label>
                  </div>
                  <FormField control={form.control} name="accentColorHex" render={({ field }) => (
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
                        <div
                          style={{ width: 32, height: 32, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", background: previewColor || C.volt }}
                        >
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
              style={{ ...ctaStyle, opacity: saveMutation.isPending ? 0.7 : 1 }}
              disabled={saveMutation.isPending}
              data-testid="button-save-branding"
            >
              {saveMutation.isPending ? (
                <Dots color={C.ink} />
              ) : (
                <Ic n="check" sz={16} col={C.ink} />
              )}
              Save Branding
            </button>
          </form>
        </Form>
      </div>
    </div>
  );
}

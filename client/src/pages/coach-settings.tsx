import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Dumbbell, Palette, Globe, Eye, Link, Loader2, Save, Check, Briefcase } from "lucide-react";
import { applyBrandColor } from "@/lib/branding";

interface CoachProfile {
  businessName: string | null;
  slug: string | null;
  bio: string | null;
  tagline: string | null;
  logoUrl: string | null;
  brandColorHex: string | null;
  heroImageUrl: string | null;
}

const settingsSchema = z.object({
  businessName: z.string().max(80).optional(),
  slug: z.string().min(2).max(40).regex(/^[a-z0-9-]+$/, "Only lowercase letters, numbers, and hyphens").optional().or(z.literal("")),
  bio: z.string().max(500).optional(),
  tagline: z.string().max(120).optional(),
  logoUrl: z.string().url("Must be a valid URL").optional().or(z.literal("")),
  heroImageUrl: z.string().url("Must be a valid URL").optional().or(z.literal("")),
  brandColorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Must be a valid hex color like #ff6b00").optional().or(z.literal("")),
});

type SettingsValues = z.infer<typeof settingsSchema>;

const PRESET_COLORS = [
  "#eab308", "#f97316", "#ef4444", "#ec4899",
  "#a855f7", "#3b82f6", "#06b6d4", "#10b981",
];

export default function CoachSettings() {
  const { toast } = useToast();
  const [previewColor, setPreviewColor] = useState<string | null>(null);
  const [copiedSlug, setCopiedSlug] = useState(false);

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
      });
      if (profile.brandColorHex) setPreviewColor(profile.brandColorHex);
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
  const watchedSlug = form.watch("slug");
  const watchedBizName = form.watch("businessName");
  const watchedLogo = form.watch("logoUrl");
  const watchedTagline = form.watch("tagline");

  const onColorChange = (hex: string) => {
    form.setValue("brandColorHex", hex);
    setPreviewColor(hex);
  };

  const copySlugLink = () => {
    if (!watchedSlug) return;
    const url = `${window.location.origin}/c/${watchedSlug}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopiedSlug(true);
      setTimeout(() => setCopiedSlug(false), 2000);
    });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto pb-24" data-testid="page-coach-settings">
      <div className="px-4 pt-6 pb-4">
        <h1 className="text-2xl font-black tracking-tight">Brand Settings</h1>
        <p className="text-sm text-muted-foreground mt-1">Customize how your clients experience the app.</p>
      </div>

      <Form {...form}>
        <form onSubmit={form.handleSubmit((d) => saveMutation.mutate(d))} className="space-y-4 px-4">

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Briefcase className="h-4 w-4 text-primary" />
                Business Identity
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <FormField control={form.control} name="businessName" render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs">Business Name</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder="Elite Performance Coaching" data-testid="input-business-name" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="tagline" render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs">Tagline</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder="Train smarter. Live stronger." data-testid="input-tagline" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="bio" render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs">Bio</FormLabel>
                  <FormControl>
                    <Textarea {...field} rows={3} placeholder="Tell prospective clients about your coaching philosophy..." data-testid="input-bio" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Globe className="h-4 w-4 text-primary" />
                Public Page
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <FormField control={form.control} name="slug" render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs">URL Slug</FormLabel>
                  <FormControl>
                    <div className="flex items-center gap-2">
                      <div className="flex items-center flex-1 border border-input rounded-md overflow-hidden">
                        <span className="px-3 py-2 text-xs text-muted-foreground bg-muted border-r border-input shrink-0">/c/</span>
                        <Input {...field} className="border-0 focus-visible:ring-0" placeholder="your-brand" data-testid="input-slug" />
                      </div>
                      {watchedSlug && (
                        <Button type="button" variant="outline" size="icon" className="shrink-0" onClick={copySlugLink} data-testid="button-copy-slug">
                          {copiedSlug ? <Check className="h-4 w-4 text-green-400" /> : <Link className="h-4 w-4" />}
                        </Button>
                      )}
                    </div>
                  </FormControl>
                  {watchedSlug && (
                    <p className="text-[10px] text-muted-foreground">{window.location.origin}/c/{watchedSlug}</p>
                  )}
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="heroImageUrl" render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs">Hero Image URL</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder="https://..." data-testid="input-hero-image" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Palette className="h-4 w-4 text-primary" />
                Brand Colors & Logo
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormField control={form.control} name="logoUrl" render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs">Logo URL</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder="https://..." data-testid="input-logo-url" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )} />

              <div>
                <p className="text-xs font-medium mb-2">Brand Color</p>
                <div className="flex flex-wrap gap-2 mb-2">
                  {PRESET_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      className={`w-8 h-8 rounded-full border-2 transition-all ${watchedColor === color ? "border-white scale-110" : "border-transparent"}`}
                      style={{ backgroundColor: color }}
                      onClick={() => onColorChange(color)}
                      data-testid={`button-color-${color.replace("#", "")}`}
                    />
                  ))}
                  <label className="w-8 h-8 rounded-full border-2 border-dashed border-muted-foreground flex items-center justify-center cursor-pointer" title="Custom color">
                    <input
                      type="color"
                      className="sr-only"
                      value={watchedColor || "#eab308"}
                      onChange={(e) => onColorChange(e.target.value)}
                      data-testid="input-custom-color"
                    />
                    <span className="text-[10px] text-muted-foreground">+</span>
                  </label>
                </div>
                <FormField control={form.control} name="brandColorHex" render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <Input {...field} placeholder="#eab308" data-testid="input-brand-color-hex" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
              </div>
            </CardContent>
          </Card>

          {(watchedBizName || watchedLogo || previewColor) && (
            <Card className="border-dashed" data-testid="card-brand-preview">
              <CardHeader className="pb-2">
                <CardTitle className="text-xs font-bold flex items-center gap-2">
                  <Eye className="h-3.5 w-3.5" />
                  Branded Header Preview
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="rounded-lg overflow-hidden border border-border/30 bg-background/50">
                  <div className="flex items-center justify-between px-4 py-3 bg-background border-b border-border/20">
                    <div className="flex items-center gap-2.5">
                      {watchedLogo ? (
                        <img src={watchedLogo} alt="Logo" className="w-8 h-8 rounded-lg object-cover" />
                      ) : (
                        <div
                          className="w-8 h-8 rounded-lg flex items-center justify-center"
                          style={{ background: previewColor || "hsl(var(--primary))" }}
                        >
                          <Dumbbell className="h-4 w-4 text-white" />
                        </div>
                      )}
                      <span
                        className="font-extrabold text-base tracking-tight"
                        style={{ color: previewColor || undefined }}
                      >
                        {watchedBizName || "Your Brand"}
                      </span>
                    </div>
                    <div
                      className="w-8 h-8 rounded-full"
                      style={{ background: previewColor ? `${previewColor}33` : "hsl(var(--muted))" }}
                    />
                  </div>
                  {watchedTagline && (
                    <p className="text-[10px] text-center text-muted-foreground py-2 italic">{watchedTagline}</p>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          <Button
            type="submit"
            className="w-full"
            disabled={saveMutation.isPending}
            data-testid="button-save-branding"
          >
            {saveMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
            ) : (
              <Save className="h-4 w-4 mr-2" />
            )}
            Save Branding
          </Button>
        </form>
      </Form>
    </div>
  );
}


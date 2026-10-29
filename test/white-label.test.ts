import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canWhiteLabel, canRemoveCredit, defaultFeatures, normalizeFeatures, featureForPath, isPathEnabled, featureForAi,
  feeFor, validatePlanPrice, validateSubdomain, normalizeCustomDomain, lookupFromHost, ensureContrast, contrastRatio,
  brandAccents, deriveShortName, WL_FEATURES, WL_FEATURE_KEYS,
} from "../shared/white-label";
import { AI_FEATURES } from "../shared/ai-metering";

test("only active Pro and Agency coaches get the white-label app", () => {
  assert.equal(canWhiteLabel("pro", "active"), true);
  assert.equal(canWhiteLabel("agency", "trialing"), true);
  assert.equal(canWhiteLabel("studio", "active"), false);
  assert.equal(canWhiteLabel("pro", "past_due"), false);
  assert.equal(canWhiteLabel(null, "active"), false);
  assert.equal(canRemoveCredit("agency"), true);
  assert.equal(canRemoveCredit("pro"), false);
});

test("features normalise from stored JSON and fill gaps from defaults", () => {
  const f = normalizeFeatures({ nutrition: false, bogus: true, recovery: "yes" });
  assert.equal(f.nutrition, false);
  assert.equal(f.recovery, defaultFeatures().recovery);
  assert.equal("bogus" in f, false);
  assert.deepEqual(Object.keys(normalizeFeatures(null)).sort(), [...WL_FEATURE_KEYS].sort());
});

test("routes map to the feature that owns them; core routes are always on", () => {
  assert.equal(featureForPath("/nutrition/tools"), "nutrition");
  assert.equal(featureForPath("/recovery-hub"), "recovery");
  assert.equal(featureForPath("/video-coach?exercise=Squat"), "video_coach");
  assert.equal(featureForPath("/micro-session"), "ai_programs");
  assert.equal(featureForPath("/"), null);
  assert.equal(featureForPath("/train"), null);
  assert.equal(featureForPath("/workout"), null);
  assert.equal(featureForPath("/messages/12"), null);
  assert.equal(featureForPath("/recoveryx"), null);
  const off = { ...defaultFeatures(), nutrition: false };
  assert.equal(isPathEnabled("/nutrition", off), false);
  assert.equal(isPathEnabled("/progress", off), true);
  assert.equal(isPathEnabled("/nutrition", null), true);
});

test("every metered AI feature belongs to at most one switch, and the always-on ones to none", () => {
  const owners = new Map<string, string[]>();
  for (const k of WL_FEATURE_KEYS) for (const a of WL_FEATURES[k].ai) owners.set(a, [...(owners.get(a) ?? []), k]);
  for (const [, ks] of owners) assert.equal(ks.length, 1);
  for (const a of owners.keys()) assert.ok(a in AI_FEATURES, `${a} is a real metered feature`);
  assert.equal(featureForAi("meal_photo"), "nutrition");
  assert.equal(featureForAi("daily_read"), null);
  assert.equal(featureForAi("workout_chat"), null);
});

test("platform fee is a percentage with a per-athlete monthly minimum", () => {
  // $30/mo on Pro: 10% = $3.00, which equals the minimum.
  assert.deepEqual(feeFor("pro", 3000, "month"), { feePercent: 10, feeCents: 300, coachCents: 2700 });
  // $15/mo on Pro: 10% would be $1.50, so the $3 minimum applies (20%).
  assert.deepEqual(feeFor("pro", 1500, "month"), { feePercent: 20, feeCents: 300, coachCents: 1200 });
  // $99/mo on Agency: 7%.
  assert.equal(feeFor("agency", 9900, "month").feePercent, 7);
  // Yearly minimum is 12× the monthly one: $99/yr on Pro → $36 → 36.37% (rounded up).
  const y = feeFor("pro", 9900, "year");
  assert.ok(y.feeCents >= 3600, `${y.feeCents}`);
  assert.equal(y.feePercent, 36.37);
});

test("plan prices are bounded", () => {
  assert.equal(validatePlanPrice(999, "month"), null);
  assert.match(validatePlanPrice(500, "month")!, /Minimum/);
  assert.match(validatePlanPrice(5000, "year")!, /Minimum/);
  assert.match(validatePlanPrice(10.5, "month")!, /whole/);
});

test("subdomains and custom domains are validated", () => {
  assert.equal(validateSubdomain("mike-strength"), null);
  assert.ok(validateSubdomain("www"));
  assert.ok(validateSubdomain("ab"));
  assert.ok(validateSubdomain("-mike"));
  assert.ok(validateSubdomain("Mike_Fit"));
  assert.equal(normalizeCustomDomain("https://App.MikeFit.com/join?x=1", "aithos.app"), "app.mikefit.com");
  assert.equal(normalizeCustomDomain("mikefit", "aithos.app"), null);
  assert.equal(normalizeCustomDomain("mike.aithos.app", "aithos.app"), null);
  assert.equal(normalizeCustomDomain("aithos.app", "aithos.app"), null);
});

test("request hosts resolve to a tenant subdomain, a custom domain, or the platform", () => {
  assert.deepEqual(lookupFromHost("mike.aithos.app", "aithos.app"), { kind: "subdomain", value: "mike" });
  assert.deepEqual(lookupFromHost("Mike.Aithos.App:443", "aithos.app"), { kind: "subdomain", value: "mike" });
  assert.deepEqual(lookupFromHost("train.mikefit.com", "aithos.app"), { kind: "custom", value: "train.mikefit.com" });
  assert.equal(lookupFromHost("aithos.app", "aithos.app"), null);
  assert.equal(lookupFromHost("www.aithos.app", "aithos.app"), null);
  assert.equal(lookupFromHost("api.aithos.app", "aithos.app"), null);
  assert.equal(lookupFromHost("a.b.aithos.app", "aithos.app"), null);
  assert.equal(lookupFromHost("aithos-abc123.a.run.app", "aithos.app"), null);
  assert.equal(lookupFromHost("10.0.0.4", "aithos.app"), null);
  assert.equal(lookupFromHost("aithos.fit", "aithos.app", ["aithos.fit"]), null);
  // Local development: *.localhost works in browsers.
  assert.deepEqual(lookupFromHost("mike.localhost:5055", "localhost"), { kind: "subdomain", value: "mike" });
});

test("brand colours are adjusted to stay readable on light and dark themes", () => {
  const paleYellow = "#FFE66D";
  const onLight = ensureContrast(paleYellow, "#F2F4F7");
  assert.ok(contrastRatio(onLight, "#F2F4F7") >= 3, onLight);
  const navy = "#14213D";
  const onDark = ensureContrast(navy, "#0A0E15");
  assert.ok(contrastRatio(onDark, "#0A0E15") >= 3, onDark);
  // A colour that already reads is left alone.
  assert.equal(ensureContrast("#3C6FA8", "#F2F4F7"), "#3C6FA8");
  const { accent, accent2 } = brandAccents("#E4572E", "#FFFFFF");
  assert.ok(contrastRatio(accent, "#FFFFFF") >= 3);
  assert.notEqual(accent2, accent);
});

test("home-screen names fit", () => {
  assert.equal(deriveShortName("Mike Strength Lab"), "Mike");
  assert.equal(deriveShortName("FitByMia"), "FitByMia");
  assert.equal(deriveShortName("Anything", "MSL Coaching Team"), "MSL Coaching");
});

test("a coach plan grants its tier while live and removes it when it ends", async () => {
  const { tierAfterCoachPlanChange: t } = await import("../shared/white-label");
  assert.equal(t({ currentTier: "free", hasOwnAithosSubscription: false, planLevel: "pro", status: "active" }), "pro");
  assert.equal(t({ currentTier: "pro", hasOwnAithosSubscription: false, planLevel: "pro", status: "past_due" }), null);
  assert.equal(t({ currentTier: "pro", hasOwnAithosSubscription: false, planLevel: "pro", status: "canceled" }), "free");
  // Never downgrades someone who pays Aithōs directly or owns Lifetime.
  assert.equal(t({ currentTier: "elite", hasOwnAithosSubscription: true, planLevel: "pro", status: "active" }), null);
  assert.equal(t({ currentTier: "elite", hasOwnAithosSubscription: true, planLevel: "pro", status: "canceled" }), null);
  assert.equal(t({ currentTier: "lifetime", hasOwnAithosSubscription: false, planLevel: "starter", status: "canceled" }), null);
  // A higher coach plan still raises access for a direct subscriber.
  assert.equal(t({ currentTier: "starter", hasOwnAithosSubscription: true, planLevel: "elite", status: "active" }), "elite");
});

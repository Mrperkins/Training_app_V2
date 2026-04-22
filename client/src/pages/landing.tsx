import { useEffect } from "react";
import { C } from "@/lib/volt";
import {
  LandingNav,
  HeroSection,
  MetricsStrip,
  FeaturesSection,
  PathwaysSection,
  QuoteBanner,
  PricingSection,
  AffiliateSection,
  EmailCaptureSection,
  LandingFooter,
} from "@/components/landing/Sections";

export default function Landing() {
  useEffect(() => {
    document.title = "VOLT — Train Smarter. Coach Sharper.";
  }, []);

  return (
    <div
      style={{
        minHeight: "100vh",
        background: C.ink,
        color: C.t1,
        fontFamily: "'DM Sans',sans-serif",
      }}
      data-testid="page-landing"
    >
      <LandingNav />
      <main>
        <HeroSection />
        <MetricsStrip />
        <FeaturesSection />
        <PathwaysSection />
        <QuoteBanner />
        <PricingSection />
        <AffiliateSection />
        <EmailCaptureSection />
      </main>
      <LandingFooter />
    </div>
  );
}

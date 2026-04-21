import { Dumbbell, Brain, BarChart3, Video, Shield, Zap, ArrowRight, ChevronRight, Users, Briefcase } from "lucide-react";
import { Button } from "@/components/ui/button";
import heroImage from "@/assets/images/hero-fitness-new.webp";

export default function Landing() {
  return (
    <div className="min-h-screen bg-background">
      <nav className="fixed top-0 left-0 right-0 z-50 backdrop-blur-xl bg-background/80 border-b border-border/50">
        <div className="max-w-6xl mx-auto flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg gradient-primary flex items-center justify-center shadow-sm">
              <Zap className="h-4 w-4 text-primary-foreground" fill="currentColor" />
            </div>
            <span className="font-display text-xl tracking-wider">VOLT</span>
          </div>
          <div className="flex items-center gap-3">
            <a href="/pricing" data-testid="link-pricing-nav">
              <Button variant="ghost" size="sm">Pricing</Button>
            </a>
            <a href="/login-choice" data-testid="button-login-nav">
              <Button variant="ghost" size="sm">Log In</Button>
            </a>
            <a href="/login-choice" data-testid="button-signup-nav">
              <Button size="sm" className="gradient-primary text-primary-foreground shadow-sm">
                Get Started
              </Button>
            </a>
          </div>
        </div>
      </nav>

      <section className="relative min-h-[85vh] flex items-center overflow-hidden pt-16">
        <div className="absolute inset-0">
          <img
            src={heroImage}
            alt=""
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/60 to-black/40" />
          <div className="absolute inset-0 bg-gradient-to-t from-background via-transparent to-transparent" />
        </div>
        <div className="relative z-10 max-w-6xl mx-auto px-4 py-16 md:py-24">
          <div className="max-w-xl">
            <div className="inline-flex items-center gap-2 bg-white/10 backdrop-blur-md rounded-full px-4 py-1.5 mb-6 text-sm text-white/80">
              <Zap className="h-3.5 w-3.5 text-yellow-400" />
              AI-Powered Fitness Tracking
            </div>
            <h1 className="text-4xl md:text-6xl font-extrabold text-white leading-tight tracking-tight mb-5">
              Train Smarter.<br />
              <span className="bg-clip-text text-transparent bg-gradient-to-r from-blue-400 via-purple-400 to-pink-400">
                Lift Stronger.
              </span>
            </h1>
            <p className="text-lg text-white/70 mb-8 max-w-md leading-relaxed">
              Real-time AI form coaching, smart progressive overload,
              body recomposition tracking, and personalized programs
              that adapt to you.
            </p>
            <div className="flex flex-col sm:flex-row gap-3">
              <a href="/api/login?intent=athlete" data-testid="button-get-started-hero">
                <Button size="lg" className="gradient-primary text-primary-foreground shadow-lg px-7 text-base">
                  <Dumbbell className="h-4 w-4 mr-2" />
                  I'm an Athlete
                  <ArrowRight className="h-4 w-4 ml-2" />
                </Button>
              </a>
              <a href="/api/login?intent=coach" data-testid="button-coach-login-hero">
                <Button size="lg" variant="outline" className="border-white/30 text-white hover:bg-white/10 hover:border-white/50 px-7 text-base bg-transparent">
                  <Briefcase className="h-4 w-4 mr-2" />
                  I'm a Coach
                </Button>
              </a>
            </div>
            <div className="flex items-center gap-4 mt-5 text-sm text-white/50">
              <span>No credit card required</span>
              <span className="w-1 h-1 rounded-full bg-white/30" />
              <span>Free forever plan</span>
            </div>
          </div>
        </div>
      </section>

      <section className="py-20 px-4">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-14">
            <h2 className="text-3xl md:text-4xl font-extrabold tracking-tight mb-3">
              Everything You Need to Level Up
            </h2>
            <p className="text-muted-foreground max-w-md mx-auto">
              Built for serious lifters who want data-driven results without the complexity.
            </p>
          </div>
          <div className="grid md:grid-cols-3 gap-5">
            {[
              {
                icon: Video,
                title: "AI Video Coach",
                description: "Real-time pose detection analyzes your form rep-by-rep. Get instant AI feedback on your technique.",
                gradient: "from-blue-500/10 to-cyan-500/10",
                iconColor: "text-blue-500",
              },
              {
                icon: Brain,
                title: "Smart Progression",
                description: "Automatic weight recommendations based on RPE, rep performance, and plateau detection.",
                gradient: "from-purple-500/10 to-pink-500/10",
                iconColor: "text-purple-500",
              },
              {
                icon: BarChart3,
                title: "Deep Analytics",
                description: "Volume tracking, strength curves, muscle group balance, weekly report cards, and personal records.",
                gradient: "from-amber-500/10 to-orange-500/10",
                iconColor: "text-amber-500",
              },
              {
                icon: Shield,
                title: "Recovery Guidance",
                description: "Daily wellness check-ins that compute a readiness score and adjust your training intensity.",
                gradient: "from-green-500/10 to-emerald-500/10",
                iconColor: "text-green-500",
              },
              {
                icon: Zap,
                title: "AI Program Generator",
                description: "Answer a quiz, get a complete custom program generated by GPT-4o tailored to your goals.",
                gradient: "from-red-500/10 to-rose-500/10",
                iconColor: "text-red-500",
              },
              {
                icon: Dumbbell,
                title: "Body Recomp Quest",
                description: "Gamified body composition tracking with muscle XP, achievement badges, and AI photo analysis.",
                gradient: "from-indigo-500/10 to-violet-500/10",
                iconColor: "text-indigo-500",
              },
            ].map((feature) => (
              <div
                key={feature.title}
                className={`group rounded-xl border border-border/50 bg-gradient-to-br ${feature.gradient} p-6 transition-all duration-300 hover:border-border hover:shadow-sm`}
                data-testid={`card-feature-${feature.title.toLowerCase().replace(/\s/g, "-")}`}
              >
                <div className={`w-10 h-10 rounded-lg bg-background/80 flex items-center justify-center mb-4 ${feature.iconColor}`}>
                  <feature.icon className="h-5 w-5" />
                </div>
                <h3 className="font-bold text-lg mb-2">{feature.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{feature.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-16 px-4 border-t border-border/50">
        <div className="max-w-6xl mx-auto text-center">
          <h2 className="text-2xl md:text-3xl font-extrabold tracking-tight mb-3">
            Ready to Transform Your Training?
          </h2>
          <p className="text-muted-foreground mb-8 max-w-md mx-auto">
            Join VOLT — whether you're here to train or to coach.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <a href="/api/login?intent=athlete" data-testid="button-cta-athlete">
              <Button size="lg" className="gradient-primary text-primary-foreground shadow-lg px-8 text-base">
                <Dumbbell className="h-4 w-4 mr-2" />
                Start Training Free
                <ChevronRight className="h-4 w-4 ml-1" />
              </Button>
            </a>
            <a href="/api/login?intent=coach" data-testid="button-cta-coach">
              <Button size="lg" variant="outline" className="px-8 text-base">
                <Users className="h-4 w-4 mr-2" />
                Coach Platform
                <ChevronRight className="h-4 w-4 ml-1" />
              </Button>
            </a>
          </div>
        </div>
      </section>

      <footer className="border-t border-border/50 py-8 px-4">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-md gradient-primary flex items-center justify-center">
              <Zap className="h-3 w-3 text-primary-foreground" fill="currentColor" />
            </div>
            <span className="font-display text-base tracking-wider">VOLT</span>
          </div>
          <div className="flex items-center gap-6 text-xs text-muted-foreground">
            <a href="/pricing" className="hover:text-foreground transition-colors">Pricing</a>
            <a href="/privacy" className="hover:text-foreground transition-colors">Privacy Policy</a>
            <a href="/terms" className="hover:text-foreground transition-colors">Terms of Service</a>
          </div>
          <p className="text-xs text-muted-foreground">
            &copy; {new Date().getFullYear()} VOLT. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}

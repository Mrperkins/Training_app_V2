import { Dumbbell, Users, ChevronRight, Zap, BarChart3, Video, Briefcase, Brain } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function LoginChoice() {
  return (
    <div className="min-h-screen bg-background flex flex-col">
      <nav className="flex items-center justify-between px-5 py-4 border-b border-border/30">
        <a href="/" className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg gradient-primary flex items-center justify-center shadow-sm">
            <Zap className="h-4 w-4 text-primary-foreground" fill="currentColor" />
          </div>
          <span className="font-display text-xl tracking-wider">VOLT</span>
        </a>
        <a href="/" className="text-sm text-muted-foreground hover:text-foreground transition-colors">
          Back
        </a>
      </nav>

      <div className="flex-1 flex flex-col items-center justify-center px-4 py-12">
        <div className="w-full max-w-lg">
          <div className="text-center mb-10">
            <h1 className="text-3xl font-extrabold tracking-tight mb-2">
              How are you using VOLT?
            </h1>
            <p className="text-muted-foreground">
              Choose your experience to get started.
            </p>
          </div>

          <div className="flex flex-col gap-4">
            <a
              href="/api/login?intent=athlete"
              data-testid="link-login-athlete"
              className="group block"
            >
              <div className="rounded-2xl border border-border/50 bg-card hover:border-primary/40 hover:bg-card/80 transition-all duration-200 p-6 cursor-pointer hover:shadow-lg hover:shadow-primary/5">
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center shrink-0 group-hover:bg-primary/20 transition-colors">
                    <Dumbbell className="h-6 w-6 text-primary" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-1">
                      <h2 className="text-xl font-bold">I'm an Athlete</h2>
                      <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
                    </div>
                    <p className="text-sm text-muted-foreground leading-relaxed mb-4">
                      Track your workouts, follow training programs, and get AI-powered coaching to hit your goals.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { icon: Video, label: "AI Form Coach" },
                        { icon: BarChart3, label: "Progress Tracking" },
                        { icon: Brain, label: "Smart Programs" },
                      ].map(({ icon: Icon, label }) => (
                        <span
                          key={label}
                          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground bg-muted/50 rounded-full px-2.5 py-1"
                        >
                          <Icon className="h-3 w-3" />
                          {label}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </a>

            <a
              href="/api/login?intent=coach"
              data-testid="link-login-coach"
              className="group block"
            >
              <div className="rounded-2xl border border-border/50 bg-card hover:border-blue-500/40 hover:bg-card/80 transition-all duration-200 p-6 cursor-pointer hover:shadow-lg hover:shadow-blue-500/5">
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-xl bg-blue-500/10 flex items-center justify-center shrink-0 group-hover:bg-blue-500/20 transition-colors">
                    <Briefcase className="h-6 w-6 text-blue-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-1">
                      <h2 className="text-xl font-bold">I'm a Coach / Trainer</h2>
                      <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-blue-400 group-hover:translate-x-0.5 transition-all" />
                    </div>
                    <p className="text-sm text-muted-foreground leading-relaxed mb-4">
                      Manage your clients, assign programs, and get AI-generated performance insights for everyone you train.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { icon: Users, label: "Client Management" },
                        { icon: BarChart3, label: "AI Reports" },
                        { icon: Zap, label: "White-Label Platform" },
                      ].map(({ icon: Icon, label }) => (
                        <span
                          key={label}
                          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground bg-muted/50 rounded-full px-2.5 py-1"
                        >
                          <Icon className="h-3 w-3" />
                          {label}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </a>
          </div>

          <p className="text-center text-xs text-muted-foreground mt-8">
            Already have an account? Your role is saved — just sign in and you'll land in the right place.
          </p>
        </div>
      </div>

      <footer className="border-t border-border/30 py-5 px-4 text-center">
        <p className="text-xs text-muted-foreground">
          &copy; {new Date().getFullYear()} VOLT. All rights reserved.{" "}
          <a href="/privacy" className="hover:text-foreground transition-colors">Privacy</a>
          {" · "}
          <a href="/terms" className="hover:text-foreground transition-colors">Terms</a>
        </p>
      </footer>
    </div>
  );
}

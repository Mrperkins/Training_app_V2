import { Switch, Route, useLocation, Link } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider, useTheme } from "@/lib/theme";
import { useAuth } from "@/hooks/use-auth";
import { ErrorBoundary } from "@/components/error-boundary";
import NotFound from "@/pages/not-found";
import Landing from "@/pages/landing";
import Dashboard from "@/pages/dashboard";
import Programs from "@/pages/programs";
import ProgramDetail from "@/pages/program-detail";
import Workout from "@/pages/workout";
import BodyCompositionPage from "@/pages/body-composition";
import ExercisesPage from "@/pages/exercises";
import ActivityPage from "@/pages/activity";
import Recovery from "@/pages/recovery";
import Volume from "@/pages/volume";
import Cardio from "@/pages/cardio";
import CreatinePage from "@/pages/creatine";
import ProfilePage from "@/pages/profile";
import RecompQuest from "@/pages/recomp";
import AIProgramBuilder from "@/pages/ai-program";
import Analytics from "@/pages/analytics";
import ShareCard from "@/pages/share-card";
import RecordsPage from "@/pages/records";
import NutritionPage from "@/pages/nutrition";
import ReportCardPage from "@/pages/report-card";
import { Dumbbell, BarChart3, Sun, Moon, User, Loader2, Settings, BookOpen, Briefcase } from "lucide-react";
import { Button } from "@/components/ui/button";
import VideoCoach from "@/pages/video-coach";
import ProgramBuilder from "@/pages/program-builder";
import RecoveryScore from "@/pages/recovery-score";
import Challenges from "@/pages/challenges";
import WorkoutMusic from "@/pages/workout-music";
import AISpotter from "@/pages/ai-spotter";
import ImportProgram from "@/pages/import-program";
import Privacy from "@/pages/privacy";
import Terms from "@/pages/terms";
import Pricing from "@/pages/pricing";
import CustomizePlan from "@/pages/customize-plan";
import { PWAInstallPrompt } from "@/components/pwa-install-prompt";
import CoachDashboard from "@/pages/coach-dashboard";
import CoachClientDetail from "@/pages/coach-client-detail";
import CoachAiReport from "@/pages/coach-ai-report";
import CoachSettings from "@/pages/coach-settings";
import CoachLanding from "@/pages/coach-landing";
import JoinInvite from "@/pages/join-invite";
import { BrandingProvider, useBranding } from "@/lib/branding";

function Router() {
  return (
    <Switch>
      <Route path="/" component={Dashboard} />
      <Route path="/programs" component={Programs} />
      <Route path="/import-program" component={ImportProgram} />
      <Route path="/pricing" component={Pricing} />
      <Route path="/privacy" component={Privacy} />
      <Route path="/terms" component={Terms} />
      <Route path="/programs/:id" component={ProgramDetail} />
      <Route path="/workout" component={Workout} />
      <Route path="/body" component={BodyCompositionPage} />
      <Route path="/exercises" component={ExercisesPage} />
      <Route path="/activity" component={ActivityPage} />
      <Route path="/recovery" component={Recovery} />
      <Route path="/volume" component={Volume} />
      <Route path="/cardio" component={Cardio} />
      <Route path="/creatine" component={CreatinePage} />
      <Route path="/recomp" component={RecompQuest} />
      <Route path="/ai-program" component={AIProgramBuilder} />
      <Route path="/analytics" component={Analytics} />
      <Route path="/records" component={RecordsPage} />
      <Route path="/nutrition" component={NutritionPage} />
      <Route path="/report-card" component={ReportCardPage} />
      <Route path="/share/:id" component={ShareCard} />
      <Route path="/video-coach" component={VideoCoach} />
      <Route path="/program-builder" component={ProgramBuilder} />
      <Route path="/recovery-score" component={RecoveryScore} />
      <Route path="/challenges" component={Challenges} />
      <Route path="/workout-music" component={WorkoutMusic} />
      <Route path="/ai-spotter" component={AISpotter} />
      <Route path="/customize-plan" component={CustomizePlan} />
      <Route path="/profile" component={ProfilePage} />
      <Route path="/coach" component={CoachDashboard} />
      <Route path="/coach/settings" component={CoachSettings} />
      <Route path="/coach/client/:clientId" component={CoachClientDetail} />
      <Route path="/coach/report/:reportId" component={CoachAiReport} />
      <Route path="/join/:token" component={JoinInvite} />
      <Route path="/c/:slug" component={CoachLanding} />
      <Route component={NotFound} />
    </Switch>
  );
}

function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  return (
    <Button variant="ghost" size="icon" onClick={toggleTheme} className="rounded-full h-9 w-9 transition-all duration-200" data-testid="button-theme-toggle">
      {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}

function BottomNav() {
  const [location] = useLocation();
  const { user } = useAuth();

  const { data: roleData } = useQuery<{ role: string }>({
    queryKey: ["/api/me/role"],
    enabled: !!user,
  });

  const isCoach = roleData?.role === "coach";

  const baseItems = [
    { href: "/", icon: Dumbbell, label: "Workout", match: ["/", "/workout", "/customize-plan", "/video-coach", "/ai-spotter"] },
    { href: "/exercises", icon: User, label: "Exercises", match: ["/exercises"] },
    { href: "/programs", icon: BookOpen, label: "Library", match: ["/programs", "/program-builder", "/ai-program", "/import-program"] },
    { href: "/analytics", icon: BarChart3, label: "Progress", match: ["/analytics", "/body", "/activity", "/volume", "/records", "/report-card", "/nutrition", "/challenges", "/recomp"] },
    { href: "/profile", icon: Settings, label: "Settings", match: ["/profile", "/pricing", "/recovery", "/recovery-score", "/cardio", "/creatine", "/workout-music"] },
  ];

  const coachItem = { href: "/coach", icon: Briefcase, label: "Coach", match: ["/coach", "/coach/settings"] };
  const items = isCoach ? [...baseItems.slice(0, 4), coachItem, baseItems[4]] : baseItems;

  return (
    <nav className="fixed bottom-0 left-0 right-0 bg-card/95 backdrop-blur-xl border-t border-border/30 z-50 safe-area-bottom" data-testid="nav-bottom">
      <div className="max-w-lg mx-auto flex">
        {items.map((item) => {
          const isActive = item.match.some(m => m === "/" ? location === "/" : location.startsWith(m));

          return (
            <Link key={item.href} href={item.href} className="flex-1">
              <div
                className={`flex flex-col items-center py-2 gap-0.5 cursor-pointer transition-all duration-200 relative ${
                  isActive ? "text-primary" : "text-muted-foreground"
                }`}
                data-testid={`nav-${item.label.toLowerCase()}`}
              >
                <item.icon className={`h-5 w-5 ${isActive ? "stroke-[2.5px]" : ""}`} />
                <span className={`text-[10px] ${isActive ? "font-bold" : "font-medium"}`}>{item.label}</span>
              </div>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function BrandedHeader({ user }: { user: { firstName?: string | null; profileImageUrl?: string | null } }) {
  const { branding } = useBranding();
  const appName = branding?.businessName || "LiftIQ";
  return (
    <div className="max-w-lg mx-auto flex items-center justify-between gap-2 px-4 py-2.5">
      <Link href="/">
        <div className="flex items-center gap-2.5 cursor-pointer">
          {branding?.logoUrl ? (
            <img src={branding.logoUrl} alt={appName} className="w-8 h-8 rounded-lg object-cover" />
          ) : (
            <div className="w-8 h-8 rounded-lg gradient-primary flex items-center justify-center shadow-sm">
              <Dumbbell className="h-4 w-4 text-primary-foreground" />
            </div>
          )}
          <span className="font-extrabold text-base tracking-tight" data-testid="text-app-name">{appName}</span>
        </div>
      </Link>
      <div className="flex items-center gap-1">
        {user.profileImageUrl ? (
          <Link href="/profile">
            <img
              src={user.profileImageUrl}
              alt={user.firstName || "Profile"}
              className="w-8 h-8 rounded-full object-cover border border-border/50 cursor-pointer"
              data-testid="img-user-avatar"
            />
          </Link>
        ) : (
          <Link href="/profile">
            <Button variant="ghost" size="icon" className="rounded-full h-9 w-9" data-testid="button-profile-header">
              <User className="h-4 w-4" />
            </Button>
          </Link>
        )}
        <ThemeToggle />
      </div>
    </div>
  );
}

function AppLayout() {
  const { user, isLoading } = useAuth();
  const [location] = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-xl gradient-primary flex items-center justify-center shadow-lg">
            <Dumbbell className="h-6 w-6 text-primary-foreground" />
          </div>
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      </div>
    );
  }

  if (!user) {
    if (location === "/privacy") return <Privacy />;
    if (location === "/terms") return <Terms />;
    if (location === "/pricing") return <Pricing />;
    if (location.startsWith("/join/")) return <JoinInvite />;
    if (location.startsWith("/coach/report/")) return <CoachAiReport />;
    if (location.startsWith("/c/")) return <CoachLanding />;
    return <Landing />;
  }

  const hideHeader = location === "/workout";

  return (
    <BrandingProvider>
      <div className="min-h-screen bg-background">
        {!hideHeader && (
          <header className="sticky top-0 z-50 bg-background/90 backdrop-blur-xl border-b border-border/20">
            <BrandedHeader user={user} />
          </header>
        )}
        <main className="pb-20">
          <ErrorBoundary>
            <Router />
          </ErrorBoundary>
        </main>
        <BottomNav />
        <PWAInstallPrompt />
      </div>
    </BrandingProvider>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <TooltipProvider>
          <AppLayout />
          <Toaster />
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

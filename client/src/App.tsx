import { Switch, Route, useLocation, useParams, Link, Redirect } from "wouter";
import { WEARABLES_ENABLED } from "@shared/features";
import { queryClient } from "./lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { ABOVE_CHAT_PILL_BOTTOM_CSS } from "@/lib/workout-chat-geometry";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider, SkinProvider } from "@/lib/theme";
import { TenantProvider, useTenant, useTabVisible } from "@/lib/tenant";
import { useAuth } from "@/hooks/use-auth";
import { ErrorBoundary } from "@/components/error-boundary";
import NotFound from "@/pages/not-found";
import { AIcon } from "@/components/aithos/atoms";
import { AiLimitSheet } from "@/components/ai-usage";
import {
  BarChart3, Zap, User, Loader2,
  Settings, BookOpen, Users, Briefcase, Inbox, Megaphone, Home, Apple, Heart, HeartPulse, Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PWAInstallPrompt } from "@/components/pwa-install-prompt";
import { NEXT_KEY } from "@/lib/return-to";
import { TenantPlansPage, PENDING_PLAN_KEY, startPlanCheckout } from "@/components/tenant-plans";
import { BrandingProvider } from "@/lib/branding";
import { MedicalGate } from "@/components/medical-gate";
import { PlanGate } from "@/components/plan-lock";
import { InviteSignedOut, SignInToOpen } from "@/components/invite-link";
import { useEffect, ElementType, useState, Suspense } from "react";
import { CoachSlideMenu, CoachDesktopSidebar } from "@/components/coach-slide-menu";
import { VoltClientHeader, VoltSlideMenu, AFFILIATE_NAV_GROUPS } from "@/components/volt-client-shell";
import { resolveUiMode } from "@shared/ui-mode";
import { C, Ic, Dots, tint } from "@/lib/volt";
import { track } from "@/lib/monitor";
import { lazyPage } from "@/lib/lazy-page";
import { friendlyError } from "@/lib/errors";

// Each page is its own download: a visitor reading the landing page used to
// fetch the whole app (3.8 MB) first.
const Landing = lazyPage(() => import("@/pages/landing"));
const AithosScreen = lazyPage(() => import("@/aithos/screens").then((m) => ({ default: m.AithosScreen })));
const LandingAithos = lazyPage(() => import("@/pages/landing-aithos"));
const Dashboard = lazyPage(() => import("@/pages/dashboard"));
const Programs = lazyPage(() => import("@/pages/programs"));
const ProgramDetail = lazyPage(() => import("@/pages/program-detail"));
const Workout = lazyPage(() => import("@/pages/workout"));
const BodyCompositionPage = lazyPage(() => import("@/pages/body-composition"));
const ActivityPage = lazyPage(() => import("@/pages/activity"));
const Recovery = lazyPage(() => import("@/pages/recovery"));
const Volume = lazyPage(() => import("@/pages/volume"));
const Cardio = lazyPage(() => import("@/pages/cardio"));
const CreatinePage = lazyPage(() => import("@/pages/creatine"));
const ProfilePage = lazyPage(() => import("@/pages/profile"));
const AffiliatePage = lazyPage(() => import("@/pages/affiliate"));
const AffiliateAdminPage = lazyPage(() => import("@/pages/affiliate-admin"));
const AffiliateProgramPage = lazyPage(() => import("@/pages/affiliate-program"));
const AdminLeadsPage = lazyPage(() => import("@/pages/admin-leads"));
const RecompQuest = lazyPage(() => import("@/pages/recomp"));
const LabUploadsPage = lazyPage(() => import("@/pages/lab-uploads"));
const AIProgramBuilder = lazyPage(() => import("@/pages/ai-program"));
const Analytics = lazyPage(() => import("@/pages/analytics"));
const ShareCard = lazyPage(() => import("@/pages/share-card"));
const MicroSession = lazyPage(() => import("@/pages/micro-session"));
const RecordsPage = lazyPage(() => import("@/pages/records"));
const GoalsPage = lazyPage(() => import("@/pages/goals"));
const CommitmentContractPage = lazyPage(() => import("@/pages/commitment-contract"));
const NutritionPage = lazyPage(() => import("@/pages/nutrition"));
const TodayPage = lazyPage(() => import("@/pages/today"));
const ReportCardPage = lazyPage(() => import("@/pages/report-card"));
const ProposedUpdatesPage = lazyPage(() => import("@/pages/proposed-updates"));
const VideoCoach = lazyPage(() => import("@/pages/video-coach"));
const ProgramBuilder = lazyPage(() => import("@/pages/program-builder"));
const RecoveryScore = lazyPage(() => import("@/pages/recovery-score"));
const RecoveryHub = lazyPage(() => import("@/pages/recovery-hub"));
const Sleep = lazyPage(() => import("@/pages/sleep"));
const Healthspan = lazyPage(() => import("@/pages/healthspan"));
const Challenges = lazyPage(() => import("@/pages/challenges"));
const WorkoutMusic = lazyPage(() => import("@/pages/workout-music"));
const FormAuditUpload = lazyPage(() => import("@/pages/form-audit-upload"));
const CoachFormAudits = lazyPage(() => import("@/pages/coach-form-audits"));
const CoachFeedback = lazyPage(() => import("@/pages/coach-feedback"));
const ImportProgram = lazyPage(() => import("@/pages/import-program"));
const RehabIntake = lazyPage(() => import("@/pages/rehab-intake"));
const PainReport = lazyPage(() => import("@/pages/pain-report"));
const RecoveryCoach = lazyPage(() => import("@/pages/recovery-coach"));
const CoachAgent = lazyPage(() => import("@/pages/coach-agent"));
const CoachHub = lazyPage(() => import("@/pages/coach-hub"));
const Privacy = lazyPage(() => import("@/pages/privacy"));
const Terms = lazyPage(() => import("@/pages/terms"));
const Pricing = lazyPage(() => import("@/pages/pricing"));
const CustomizePlan = lazyPage(() => import("@/pages/customize-plan"));
const CoachDashboard = lazyPage(() => import("@/pages/coach-dashboard"));
const CoachCommandCenter = lazyPage(() => import("@/pages/coach-command-center"));
const CoachTriage = lazyPage(() => import("@/pages/coach-triage"));
const CoachApprovals = lazyPage(() => import("@/pages/coach-approvals"));
const CoachBroadcast = lazyPage(() => import("@/pages/coach-broadcast"));
const CoachClientDetail = lazyPage(() => import("@/pages/coach-client-detail"));
const CoachCueLibraryPage = lazyPage(() => import("@/pages/coach-cue-library"));
const CoachAiReport = lazyPage(() => import("@/pages/coach-ai-report"));
const CoachSettings = lazyPage(() => import("@/pages/coach-settings"));
const CoachExerciseTagsPage = lazyPage(() => import("@/pages/coach-exercise-tags"));
const CoachProfilePage = lazyPage(() => import("@/pages/coach-profile"));
const ConnectionsPage = lazyPage(() => import("@/pages/connections"));
const SettingsPage = lazyPage(() => import("@/pages/settings"));
const CoachBillingPage = lazyPage(() => import("@/pages/coach-billing"));
const CoachAiUsage = lazyPage(() => import("@/pages/coach-ai-usage"));
const RevenuePage = lazyPage(() => import("@/pages/revenue"));
const CoachLanding = lazyPage(() => import("@/pages/coach-landing"));
const CoachesPage = lazyPage(() => import("@/pages/coaches"));
const BuddiesPage = lazyPage(() => import("@/pages/buddies"));
const BuddyJoin = lazyPage(() => import("@/pages/buddies").then((m) => ({ default: m.BuddyJoin })));
const TrainWithChannel = lazyPage(() => import("@/pages/train-with").then((m) => ({ default: m.TrainWithChannel })));
const PublicChannel = lazyPage(() => import("@/pages/train-with").then((m) => ({ default: m.PublicChannel })));
const DiscoverPage = lazyPage(() => import("@/pages/discover"));
const CreatorStudio = lazyPage(() => import("@/pages/creator-studio"));
const MessagesPage = lazyPage(() => import("@/pages/messages"));
const InboxPage = lazyPage(() => import("@/pages/inbox"));
const SessionsPage = lazyPage(() => import("@/pages/sessions"));
const AthleteSchedulePage = lazyPage(() => import("@/pages/athlete-schedule"));
const JoinInvite = lazyPage(() => import("@/pages/join-invite"));
const LoginChoice = lazyPage(() => import("@/pages/login-choice"));
const TenantLanding = lazyPage(() => import("@/pages/tenant-landing"));
const CoachWhiteLabel = lazyPage(() => import("@/pages/coach-white-label"));
const AssessmentsPage = lazyPage(() => import("@/pages/assessments"));
const SupplementsPrintPage = lazyPage(() => import("@/pages/supplements-print"));
const CoachMigration = lazyPage(() => import("@/pages/coach-migration"));
const MigrateLanding = lazyPage(() => import("@/pages/migrate-landing"));
const CoachOnboarding = lazyPage(() => import("@/pages/coach-onboarding"));
const CoachSchedulePage = lazyPage(() => import("@/pages/coach-schedule"));
const MentalPerformancePage = lazyPage(() => import("@/pages/mental-performance"));
const CompetitionPeakPage = lazyPage(() => import("@/pages/competition-peak"));
const AchievementsPage = lazyPage(() => import("@/pages/achievements"));
const PelvicFloorPage = lazyPage(() => import("@/pages/pelvic-floor"));
const ProgressSharePage = lazyPage(() => import("@/pages/progress-share"));
const ProgressSharePublicView = lazyPage(() => import("@/pages/progress-share").then((m) => ({ default: m.ProgressSharePublicView })));
const CoachGroupsPage = lazyPage(() => import("@/pages/coach-groups"));
const PowerProfilePage = lazyPage(() => import("@/pages/power-profile"));
const CleanSportPage = lazyPage(() => import("@/pages/clean-sport"));
const ConfirmEmail = lazyPage(() => import("@/pages/account-links").then((m) => ({ default: m.ConfirmEmail })));
const ForgotPassword = lazyPage(() => import("@/pages/account-links").then((m) => ({ default: m.ForgotPassword })));
const ResetPassword = lazyPage(() => import("@/pages/account-links").then((m) => ({ default: m.ResetPassword })));

// Home routing — the pixel-perfect "Today" screen from the design handoff
// (per-direction implementation picked by the user's skin). The legacy
// dashboard remains reachable at /dashboard-classic.
function HomeRouter() {
  return <AithosScreen screen="home" />;
}

function FriendsInviteAccept() {
  const params = useParams<{ token: string }>();
  const [, setLocation] = useLocation();
  const [status, setStatus] = useState<"pending" | "ok" | "error">("pending");
  const [message, setMessage] = useState<string>("");
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`/api/social/invites/${params.token}/accept`, { method: "POST", credentials: "include" });
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          setMessage(j?.message || "Invite invalid or expired");
          setStatus("error");
          return;
        }
        const j = await res.json();
        setMessage(`You're now friends with ${j.inviter?.name ?? "your inviter"}.`);
        setStatus("ok");
      } catch (e: any) {
        setMessage(friendlyError(e, "Something went wrong"));
        setStatus("error");
      }
    })();
  }, [params.token]);
  return (
    <div className="min-h-screen flex items-center justify-center p-6" style={{ background: C.ink }}>
      <div className="max-w-sm text-center" data-testid="page-friends-invite">
        <h1 className="text-xl font-bold mb-2 text-white">Friend invite</h1>
        <p className="text-sm text-white/70 mb-4" data-testid="text-invite-status">
          {status === "pending" ? "Accepting…" : message}
        </p>
        <button className="text-sm underline text-white/80" onClick={() => setLocation("/challenges")} data-testid="button-go-friends">
          Go to Friends
        </button>
      </div>
    </div>
  );
}

// Inside a coach's white-label app, /pricing shows the coach's plans.
function PricingRoute() {
  const { tenant } = useTenant();
  return tenant ? <TenantPlansPage /> : <Pricing />;
}

/** A page the coach switched off for their app. */
function FeatureOff() {
  const { appName } = useTenant();
  return (
    <div className="max-w-lg mx-auto" style={{ padding: "48px 20px", textAlign: "center" }} data-testid="page-feature-off">
      <div style={{ fontSize: 18, fontWeight: 600, color: C.t1 }}>Not part of {appName}</div>
      <p style={{ fontSize: 14, color: C.t2, lineHeight: 1.55, marginTop: 8 }}>
        Your coach hasn't included this in your app. Message them if you'd like it.
      </p>
      <Link href="/"><span style={{ display: "inline-block", marginTop: 18, color: C.volt, fontSize: 14, cursor: "pointer" }}>Back to Today</span></Link>
    </div>
  );
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={HomeRouter} />
      <Route path="/programs" component={Programs} />
      <Route path="/import-program" component={ImportProgram} />
      <Route path="/rehab-intake" component={RehabIntake} />
      <Route path="/pain-report" component={PainReport} />
      <Route path="/recovery-coach" component={RecoveryCoach} />
      {/* Athlete-facing conversational "Aithos Coach". Lives on its own path so
          it no longer shadows the coach dashboard registered at /coach below —
          in a wouter <Switch> the first matching <Route> wins. */}
      <Route path="/aithos-coach" component={CoachAgent} />
      {/* Back-compat: old /volt-coach deep links redirect to the new path. */}
      <Route path="/volt-coach">
        <Redirect to="/aithos-coach" />
      </Route>
      <Route path="/coach-hub" component={CoachHub} />
      <Route path="/team" component={CoachHub} />
      <Route path="/pricing" component={PricingRoute} />
      <Route path="/privacy" component={Privacy} />
      <Route path="/terms" component={Terms} />
      <Route path="/programs/:id" component={ProgramDetail} />
      <Route path="/workout">{() => <MedicalGate><Workout /></MedicalGate>}</Route>
      <Route path="/body" component={BodyCompositionPage} />
      <Route path="/lab-uploads" component={LabUploadsPage} />
      <Route path="/exercises">
        <Redirect to="/programs?tab=exercises" />
      </Route>
      <Route path="/activity">{() => <PlanGate feature="records"><ActivityPage /></PlanGate>}</Route>
      <Route path="/recovery" component={Recovery} />
      <Route path="/volume"><Redirect to="/progress" /></Route>
      <Route path="/cardio" component={Cardio} />
      <Route path="/creatine" component={CreatinePage} />
      <Route path="/recomp">{() => <PlanGate feature="recomp"><RecompQuest /></PlanGate>}</Route>
      <Route path="/ai-program">{() => <PlanGate feature="ai_programs"><AIProgramBuilder /></PlanGate>}</Route>
      <Route path="/analytics"><Redirect to="/progress" /></Route>
      <Route path="/train">{() => <AithosScreen screen="workout" />}</Route>
      <Route path="/progress">{() => <AithosScreen screen="progress" />}</Route>
      <Route path="/dashboard-classic"><Redirect to="/" /></Route>
      <Route path="/today-lite"><Redirect to="/" /></Route>
      {/* Specialist workspaces reached from the Nutrition / Recovery tabs:
          the Nutritionist's meal plans, shopping list, photo logging and chat,
          and the Recovery Coach's routines, tools and pain tracking. */}
      <Route path="/nutrition/tools">{() => <div className="aithos-tools"><NutritionPage /></div>}</Route>
      <Route path="/recovery/tools">{() => <div className="aithos-tools"><RecoveryHub /></div>}</Route>
      <Route path="/recovery-hub-classic"><Redirect to="/recovery/tools" /></Route>
      <Route path="/nutrition-classic"><Redirect to="/nutrition/tools" /></Route>
      <Route path="/records"><Redirect to="/progress" /></Route>
      <Route path="/goals" component={GoalsPage} />
      {/* Real-money stakes: hidden until launch review (server also refuses
          new contracts in production unless ENABLE_COMMITMENT_CONTRACTS=1). */}
      <Route path="/commitment-contract">{import.meta.env.DEV ? <CommitmentContractPage /> : <Redirect to="/goals" />}</Route>
      <Route path="/nutrition">{() => <AithosScreen screen="nutrition" />}</Route>
      <Route path="/report-card">{() => <PlanGate feature="analytics"><ReportCardPage /></PlanGate>}</Route>
      <Route path="/proposed-updates" component={ProposedUpdatesPage} />
      <Route path="/share/nsv/:id" component={ShareCard} />
      <Route path="/share/:id" component={ShareCard} />
      <Route path="/quick-workout">{() => <MedicalGate><MicroSession /></MedicalGate>}</Route>
      <Route path="/micro"><Redirect to="/quick-workout" /></Route>
      <Route path="/micro-session"><Redirect to="/quick-workout" /></Route>
      <Route path="/video-coach">{() => <MedicalGate><VideoCoach /></MedicalGate>}</Route>
      <Route path="/program-builder" component={ProgramBuilder} />
      <Route path="/recovery-score"><Redirect to="/recovery" /></Route>
      <Route path="/recovery-hub">{() => <AithosScreen screen="recovery" />}</Route>
      <Route path="/sleep" component={Sleep} />
      <Route path="/healthspan" component={Healthspan} />
      <Route path="/challenges" component={Challenges} />
      <Route path="/workout-music" component={WorkoutMusic} />
      {/* AI Spotter was a second door into Video Coach. */}
      <Route path="/ai-spotter"><Redirect to="/video-coach" /></Route>
      <Route path="/form-audit" component={FormAuditUpload} />
      <Route path="/coach-feedback" component={CoachFeedback} />
      <Route path="/coach-feedback/:id" component={CoachFeedback} />
      <Route path="/customize-plan" component={CustomizePlan} />
      <Route path="/supplements/print" component={SupplementsPrintPage} />
      <Route path="/supplements"><Redirect to="/nutrition" /></Route>
      <Route path="/profile" component={ProfilePage} />
      <Route path="/affiliate" component={AffiliatePage} />
      <Route path="/affiliate/admin" component={AffiliateAdminPage} />
      <Route path="/affiliate-program" component={AffiliateProgramPage} />
      <Route path="/admin/leads" component={AdminLeadsPage} />
      <Route path="/assessments" component={AssessmentsPage} />
      <Route path="/inbox" component={InboxPage} />
      <Route path="/messages" component={MessagesPage} />
      <Route path="/messages/broadcast/:broadcastId" component={MessagesPage} />
      <Route path="/messages/:threadId" component={MessagesPage} />
      <Route path="/coach" component={CoachCommandCenter} />
      <Route path="/coach/triage" component={CoachTriage} />
      <Route path="/coach/approvals" component={CoachApprovals} />
      <Route path="/coach/broadcast" component={CoachBroadcast} />
      <Route path="/coach/form-audit" component={CoachFormAudits} />
      <Route path="/coach/form-audit/:id" component={CoachFormAudits} />
      <Route path="/coach/roster" component={CoachDashboard} />
      <Route path="/coach/schedule" component={CoachSchedulePage} />
      <Route path="/coach/revenue" component={RevenuePage} />
      <Route path="/coach/settings" component={CoachSettings} />
      <Route path="/coach/exercise-tags" component={CoachExerciseTagsPage} />
      <Route path="/coach/profile" component={CoachProfilePage} />
      <Route path="/coach/billing" component={CoachBillingPage} />
      <Route path="/coach/white-label" component={CoachWhiteLabel} />
      <Route path="/coach/ai-usage" component={CoachAiUsage} />
      <Route path="/connections">{WEARABLES_ENABLED ? <ConnectionsPage /> : <Redirect to="/" />}</Route>
      <Route path="/settings" component={SettingsPage} />
      <Route path="/coach/client/:clientId" component={CoachClientDetail} />
      <Route path="/coach/client/:clientId/cues" component={CoachCueLibraryPage} />
      <Route path="/coach/cues" component={CoachCueLibraryPage} />
      <Route path="/coach/report/:reportId" component={CoachAiReport} />
      <Route path="/coach/migration" component={CoachMigration} />
      <Route path="/coach/onboarding" component={CoachOnboarding} />
      <Route path="/m/:token" component={MigrateLanding} />
      <Route path="/join/:token" component={JoinInvite} />
      <Route path="/coaches" component={CoachesPage} />
      <Route path="/sessions" component={SessionsPage} />
      <Route path="/schedule" component={AthleteSchedulePage} />
      <Route path="/c/:slug" component={CoachLanding} />
      <Route path="/friends/invite/:token" component={FriendsInviteAccept} />
      <Route path="/buddies" component={BuddiesPage} />
      <Route path="/buddies/join/:token" component={BuddyJoin} />
      <Route path="/discover" component={DiscoverPage} />
      <Route path="/with" component={DiscoverPage} />
      <Route path="/with/:slug" component={TrainWithChannel} />
      <Route path="/studio" component={CreatorStudio} />
      {/* Feature Pack routes */}
      <Route path="/mental-performance" component={MentalPerformancePage} />
      <Route path="/competition-peak" component={CompetitionPeakPage} />
      <Route path="/achievements" component={AchievementsPage} />
      <Route path="/pelvic-floor" component={PelvicFloorPage} />
      <Route path="/progress-share" component={ProgressSharePage} />
      <Route path="/share/progress/:token" component={ProgressSharePublicView} />
      <Route path="/coach/groups" component={CoachGroupsPage} />
      <Route path="/power-profile" component={PowerProfilePage} />
      <Route path="/clean-sport" component={CleanSportPage} />
      <Route component={NotFound} />
    </Switch>
  );
}

/** While a page's code arrives: the header and tabs stay where they are. */
function PageLoading() {
  return <div role="status" aria-label="Loading" style={{ minHeight: "60vh", display: "flex", alignItems: "center", justifyContent: "center" }}><Dots /></div>;
}

function LoadingScreen() {
  return (
    <div
      className="min-h-screen flex items-center justify-center"
      style={{ background: C.ink }}
    >
      <div className="flex flex-col items-center gap-4">
        <div
          className="flex items-center justify-center"
          style={{ width: 44, height: 44, borderRadius: 8, background: C.volt }}
        >
          <Ic n="bolt" sz={22} col="#000" />
        </div>
        <Dots />
      </div>
    </div>
  );
}

function NavItem({
  href,
  icon: Icon,
  label,
  match,
  testId,
}: {
  href: string;
  icon: ElementType;
  label: string;
  match: string[];
  testId: string;
}) {
  const [location] = useLocation();
  const isActive = match.some((m) =>
    m === "/" ? location === "/" : location.startsWith(m)
  );
  return (
    <Link href={href} className="flex-1">
      <div
        className={`relative flex flex-col items-center pt-2.5 pb-2 gap-1 cursor-pointer transition-all duration-200 ${
          isActive ? "text-[var(--volt)]" : "text-[var(--t3)]"
        }`}
        data-testid={testId}
      >
        {isActive && (
          <span className="absolute top-0 left-1/2 -translate-x-1/2 h-[2px] w-8 bg-[var(--volt)]" />
        )}
        <Icon className={`h-5 w-5 ${isActive ? "stroke-[2.25px]" : "stroke-[1.75px]"}`} />
        <span
          className="text-[9px] font-bold uppercase tracking-[0.18em]"
          style={{ fontFamily: "var(--font-display)" }}
        >
          {label}
        </span>
      </div>
    </Link>
  );
}

function ClientBottomNav() {
  // The 5-tab IA from the design handoff: Today / Recovery / Train /
  // Progress / Nutrition. Active state is a color change only (no pill,
  // no indicator) per the design system.
  const [location] = useLocation();
  const tabs: Array<{ href: string; icon: Parameters<typeof AIcon>[0]["name"]; label: string; match: string[]; testId: string }> = [
    { href: "/", icon: "home", label: "Today", match: ["/", "/dashboard-classic", "/customize-plan"], testId: "nav-today" },
    { href: "/recovery-hub", icon: "pulse", label: "Recovery", match: ["/recovery-hub", "/recovery-score", "/recovery", "/recovery/tools", "/sleep"], testId: "nav-recovery" },
    { href: "/train", icon: "dumbbell", label: "Train", match: ["/train", "/programs", "/workout", "/quick-workout", "/micro", "/program-builder", "/ai-program", "/import-program", "/exercises", "/video-coach", "/ai-spotter"], testId: "nav-train" },
    { href: "/progress", icon: "chart", label: "Progress", match: ["/progress", "/analytics", "/records", "/body-composition", "/volume"], testId: "nav-progress" },
    { href: "/nutrition", icon: "plate", label: "Nutrition", match: ["/nutrition", "/nutrition/tools", "/supplements"], testId: "nav-nutrition" },
  ];
  const tabVisible = useTabVisible();
  const shownTabs = tabs.filter(t => tabVisible(t.testId));
  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-50 safe-area-bottom"
      style={{ background: "var(--ink)", borderTop: "1px solid var(--seam)" }}
      data-testid="nav-bottom"
    >
      <div className="max-w-lg mx-auto flex">
        {shownTabs.map(tab => {
          const active = tab.match.some(m => (m === "/" ? location === "/" : location.startsWith(m)));
          const color = active ? "var(--volt)" : "var(--t3)";
          return (
            <Link key={tab.testId} href={tab.href} className="flex-1">
              <div className="flex flex-col items-center pt-3 pb-1.5 gap-1 cursor-pointer" data-testid={tab.testId} aria-current={active ? "page" : undefined}>
                <AIcon name={tab.icon} size={21} color={color} stroke={active ? 1.8 : 1.5} />
                <span style={{ fontFamily: "var(--font-sans)", fontSize: 11, fontWeight: active ? 600 : 500, color: active ? "var(--t1)" : "var(--t3)" }}>
                  {tab.label}
                </span>
                <span style={{ width: 4, height: 4, borderRadius: 2, background: active ? "var(--volt)" : "transparent" }} />
              </div>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function CoachBottomNav() {
  const [location] = useLocation();

  const coachNavItems = [
    { href: "/coach", icon: Zap, label: "Center", testId: "nav-coach-center", isActive: location === "/coach" },
    { href: "/coach/roster", icon: Users, label: "Roster", testId: "nav-coach-roster", isActive: location.startsWith("/coach/roster") || location.startsWith("/coach/client") },
    { href: "/coach/triage", icon: Inbox, label: "Triage", testId: "nav-coach-triage", isActive: location.startsWith("/coach/triage") },
    { href: "/coach/broadcast", icon: Megaphone, label: "Cast", testId: "nav-coach-broadcast", isActive: location.startsWith("/coach/broadcast") },
    { href: "/coach/form-audit", icon: BarChart3, label: "Form", testId: "nav-coach-form", isActive: location.startsWith("/coach/form-audit") || location.startsWith("/video-coach") },
  ];

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-50 safe-area-bottom lg:hidden"
      style={{
        background: tint(C.ink, 92),
        backdropFilter: "blur(24px) saturate(180%)",
        borderTop: `1px solid ${C.seam}`,
      }}
      data-testid="nav-bottom-coach"
    >
      <div className="max-w-lg mx-auto flex">
        {coachNavItems.map((item) => (
          <Link key={item.testId} href={item.href} className="flex-1">
            <div
              className="relative flex flex-col items-center pt-2.5 pb-2 gap-1 cursor-pointer"
              style={{ color: item.isActive ? C.volt : C.t3 }}
              data-testid={item.testId}
            >
              {item.isActive && (
                <span
                  className="absolute top-0 left-1/2 -translate-x-1/2"
                  style={{ height: 2, width: 32, background: C.volt }}
                />
              )}
              <item.icon
                className="h-5 w-5"
                style={{ strokeWidth: item.isActive ? 2.25 : 1.75 }}
              />
              <span
                className="text-[9px] font-bold uppercase"
                style={{ fontFamily: "var(--font-display)", letterSpacing: "0.18em" }}
              >
                {item.label}
              </span>
            </div>
          </Link>
        ))}
      </div>
    </nav>
  );
}

function CoachHeader({
  user,
  onMenu,
}: {
  user: { firstName?: string | null; profileImageUrl?: string | null };
  onMenu: () => void;
}) {
  const { data: coachProfile } = useQuery<{
    businessName: string | null;
    logoUrl: string | null;
  } | null>({
    queryKey: ["/api/coach/profile"],
    staleTime: 5 * 60 * 1000,
  });

  const appName = coachProfile?.businessName || "Aithōs";

  return (
    <div
      className="max-w-lg mx-auto flex items-center justify-between gap-2"
      style={{ padding: "13px 20px" }}
    >
      <div className="flex items-center" style={{ gap: 10 }}>
        <button aria-label="Open menu"
          data-testid="button-coach-open-menu"
          onClick={onMenu}
          className="flex items-center justify-center lg:hidden"
          style={{
            background: "none",
            border: `1px solid ${C.seam}`,
            borderRadius: "50%",
            width: 30, height: 30,
            cursor: "pointer",
          }}
        >
          <Ic n="menu" sz={13} col={C.t3} />
        </button>
        <Link href="/coach">
          <div className="flex items-center cursor-pointer" style={{ gap: 10 }}>
            {coachProfile?.logoUrl ? (
              <img
                src={coachProfile.logoUrl}
                alt={appName}
                style={{ width: 26, height: 26, objectFit: "cover", borderRadius: 6 }}
              />
            ) : null}
            <div className="flex flex-col" style={{ lineHeight: 1 }}>
              <span
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: 18,
                  fontWeight: 700,
                  letterSpacing: 3.5,
                  color: C.t1,
                }}
                data-testid="text-coach-app-name"
              >
                {appName}
              </span>
              <span
                style={{
                  color: C.t4,
                  fontSize: 8,
                  fontWeight: 600,
                  letterSpacing: 2.2,
                  textTransform: "uppercase",
                  marginTop: 3,
                }}
              >
                Coach
              </span>
            </div>
          </div>
        </Link>
      </div>
      <Link href="/coach/profile" aria-label="Coach profile">
        <div
          data-testid="link-coach-profile-avatar"
          style={{
            width: 30, height: 30, borderRadius: "50%",
            background: C.ink4,
            border: `1.5px solid ${tint(C.volt, 25)}`,
            display: "flex", alignItems: "center", justifyContent: "center",
            cursor: "pointer",
            overflow: "hidden",
          }}
        >
          {user.profileImageUrl ? (
            <img
              src={user.profileImageUrl}
              alt={user.firstName || "Profile"}
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
              data-testid="img-coach-avatar"
            />
          ) : (
            <Ic n="person" sz={14} col={C.volt} />
          )}
        </div>
      </Link>
    </div>
  );
}

function CoachAppShell({
  user,
}: {
  user: { firstName?: string | null; profileImageUrl?: string | null };
}) {
  const [location, setLocation] = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  const { data: coachProfile } = useQuery<{ onboardingComplete?: boolean } | null>({
    queryKey: ["/api/coach/profile"],
    staleTime: 60 * 1000,
  });

  useEffect(() => {
    if (location === "/") setLocation("/coach");
  }, []); // Only on initial mount — coaches can navigate back to / freely

  // The athlete inbox ("Send to Coach") makes no sense for a coach; their
  // conversations live in Triage.
  useEffect(() => {
    if (location === "/messages" || location.startsWith("/messages/")) setLocation("/coach/triage");
  }, [location]);

  // /profile is the athlete profile. A coach who never set one up would land
  // in the athlete onboarding; send them to their coach profile instead.
  // Coaches who also train (athlete onboarding done) keep their athlete page.
  const { data: athleteProfile } = useQuery<{ onboardingCompleted?: boolean } | null>({
    queryKey: ["/api/profile"],
    staleTime: 60 * 1000,
  });
  useEffect(() => {
    if (location === "/profile" && athleteProfile !== undefined && !athleteProfile?.onboardingCompleted) {
      setLocation("/coach/profile");
    }
  }, [location, athleteProfile]);

  // Redirect coaches who haven't finished the wizard yet.
  useEffect(() => {
    if (
      coachProfile !== undefined &&
      (coachProfile === null || coachProfile.onboardingComplete === false) &&
      location !== "/coach/onboarding"
    ) {
      setLocation("/coach/onboarding");
    }
  }, [coachProfile, location]);

  const isOnboarding = location === "/coach/onboarding";
  const hideHeader = location === "/workout" || isOnboarding;
  const hideNav = isOnboarding;

  return (
    <div className="min-h-screen lg:flex" data-coach-shell style={{ background: C.ink, color: C.t1 }}>
      {!hideNav && <CoachDesktopSidebar />}
      <div className="flex-1 min-w-0">
        {!hideHeader && (
          <header
            className="sticky top-0 z-50 safe-area-top"
            style={{
              background: tint(C.ink, 92),
              backdropFilter: "blur(24px) saturate(180%)",
              borderBottom: `1px solid ${C.seam}`,
            }}
          >
            <CoachHeader user={user} onMenu={() => setMenuOpen(true)} />
          </header>
        )}
        <main className={hideNav ? "" : "pb-20 lg:pb-8"}>
          <ErrorBoundary>
            <Suspense fallback={<PageLoading />}><Router /></Suspense>
          </ErrorBoundary>
        </main>
      </div>
      {!hideNav && <CoachBottomNav />}
      {!hideNav && <CoachSlideMenu open={menuOpen} onClose={() => setMenuOpen(false)} />}
      <PWAInstallPrompt />
    </div>
  );
}

// Bottom nav for affiliate-only accounts. Two entries — Dashboard and
// Profile — keep the chrome consistent with the athlete shell without
// surfacing fitness tabs they have no access to.
function AffiliateBottomNav() {
  const [location] = useLocation();
  const items = [
    { href: "/affiliate", icon: Zap, label: "Dashboard", testId: "nav-affiliate-dashboard", isActive: location === "/" || location.startsWith("/affiliate") },
    { href: "/profile",   icon: User, label: "Profile",   testId: "nav-affiliate-profile",   isActive: location.startsWith("/profile") || location.startsWith("/pricing") },
  ];
  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-50 safe-area-bottom"
      style={{
        background: tint(C.ink, 92),
        backdropFilter: "blur(24px) saturate(180%)",
        borderTop: `1px solid ${C.seam}`,
      }}
      data-testid="nav-bottom-affiliate"
    >
      <div className="max-w-lg mx-auto flex">
        {items.map((item) => (
          <Link key={item.testId} href={item.href} className="flex-1">
            <div
              className="relative flex flex-col items-center pt-2.5 pb-2 gap-1 cursor-pointer"
              style={{ color: item.isActive ? C.volt : C.t3 }}
              data-testid={item.testId}
            >
              {item.isActive && (
                <span
                  className="absolute top-0 left-1/2 -translate-x-1/2"
                  style={{ height: 2, width: 32, background: C.volt }}
                />
              )}
              <item.icon className="h-5 w-5" style={{ strokeWidth: item.isActive ? 2.25 : 1.75 }} />
              <span className="text-[9px] font-bold uppercase" style={{ fontFamily: "var(--font-display)", letterSpacing: "0.18em" }}>
                {item.label}
              </span>
            </div>
          </Link>
        ))}
      </div>
    </nav>
  );
}

// Athlete deep pages that render their OWN in-content back/parent link, so the
// shell should not add a second one. Param routes (program-detail, message
// threads, coach-feedback/:id) are matched by prefix in ClientAppShell.
const PAGES_WITH_OWN_BACK = new Set<string>([
  "/ai-program",
  "/program-builder",
  "/customize-plan",
  "/import-program",
  "/form-audit",
  "/goals",
  "/achievements",
  "/mental-performance",
  "/competition-peak",
  "/sleep",
  "/healthspan",
  "/settings",
  "/pricing",
  "/privacy",
  "/terms",
  "/commitment-contract",
  "/proposed-updates",
  "/rehab-intake",
  "/pain-report",
  "/recovery-hub-classic",
  "/messages",
  "/coach-feedback",
]);

function ClientAppShell({
  user,
  affiliateOnly = false,
}: {
  user: { firstName?: string | null; profileImageUrl?: string | null };
  affiliateOnly?: boolean;
}) {
  const [location, navigate] = useLocation();
  const { isEnabled } = useTenant();
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    const open = () => setMenuOpen(true);
    window.addEventListener("volt:open-menu", open);
    return () => window.removeEventListener("volt:open-menu", open);
  }, []);
  // Affiliate-only accounts have no fitness home — bounce them straight to
  // their dashboard if they ever land on `/`.
  useEffect(() => {
    if (affiliateOnly && location === "/") navigate("/affiliate");
  }, [affiliateOnly, location, navigate]);
  // The five designed tab screens (from the design handoff) are full-viewport
  // and embed their own tab bars — the shell renders no chrome on them.
  // The workout logger also owns its own topbar/chat panel.
  const DESIGNED_ROUTES = ["/", "/recovery-hub", "/train", "/progress", "/nutrition"];
  const onDesigned = !affiliateOnly && DESIGNED_ROUTES.includes(location);
  // During first-run onboarding the tabs can't be used yet (the gate sends
  // every route back to /profile), so don't show them.
  const { data: shellProfile } = useQuery<{ onboardingCompleted?: boolean } | null>({ queryKey: ["/api/profile"], staleTime: 60 * 1000 });
  const inOnboarding = !affiliateOnly && location === "/profile" && shellProfile !== undefined && !shellProfile?.onboardingCompleted;
  const hideHeader = onDesigned || (!affiliateOnly && location === "/workout");
  const hideNav = onDesigned || inOnboarding || (!affiliateOnly && location === "/workout");
  // Deep (non-tab) pages get a back affordance in place of the hamburger, so a
  // user is never stranded. A handful of pages already render their own
  // in-content back/parent link (often pointing to a specific parent, e.g.
  // program-detail -> programs); we skip the shell back on those to avoid two
  // back controls. Everything else — the ~30 pages that previously had NO way
  // back — now gets one from the shell. Keep this list in sync when a page
  // adds/removes its own back button.
  const routeHasOwnBack =
    PAGES_WITH_OWN_BACK.has(location) ||
    location.startsWith("/programs/") ||
    location.startsWith("/messages/") ||
    location.startsWith("/coach-feedback/");
  // The affiliate dashboard is that account's home, so it keeps the menu.
  const showBack =
    !hideHeader && !routeHasOwnBack && !(affiliateOnly && location === "/affiliate");

  return (
    <BrandingProvider>
      <div className="min-h-screen" style={{ background: C.ink, color: C.t1 }}>
        {!hideHeader && (
          <header
            className="sticky top-0 z-50 safe-area-top"
            style={{
              background: tint(C.ink, 94),
              backdropFilter: "blur(24px) saturate(180%)",
              borderBottom: `1px solid ${C.seam}`,
            }}
          >
            <VoltClientHeader user={user} onMenu={() => setMenuOpen(true)} showBack={showBack} />
          </header>
        )}
        <main className={`aithos-shell ${hideNav ? "" : "pb-20"}`}>
          <ErrorBoundary>
            {isEnabled(location) ? <Suspense fallback={<PageLoading />}><Router /></Suspense> : <FeatureOff />}
          </ErrorBoundary>
        </main>
        {!hideNav && (affiliateOnly ? <AffiliateBottomNav /> : <ClientBottomNav />)}
        <VoltSlideMenu
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          groups={affiliateOnly ? AFFILIATE_NAV_GROUPS : undefined}
          affiliateOnly={affiliateOnly}
        />
        <PWAInstallPrompt />
      </div>
    </BrandingProvider>
  );
}

function AppLayout() {
  const { user, isLoading } = useAuth();
  const [location, navigate] = useLocation();
  const { onCoachHost } = useTenant();
  const { toast } = useToast();

  // Signing in on a coach's app puts the athlete on that coach's roster,
  // then resumes a plan they picked on the landing page.
  useEffect(() => {
    if (!user || !onCoachHost) return;
    let cancelled = false;
    (async () => {
      let joined = false;
      try { joined = sessionStorage.getItem("aithos_tenant_joined") === user.id; } catch { /* ignore */ }
      if (!joined) {
        try {
          const r = await fetch("/api/tenant/join", { method: "POST", credentials: "include" });
          if (r.ok) { try { sessionStorage.setItem("aithos_tenant_joined", user.id); } catch { /* ignore */ } }
          queryClient.invalidateQueries({ queryKey: ["/api/tenant"] });
          queryClient.invalidateQueries({ queryKey: ["/api/coach/branding"] });
        } catch { /* retried next load */ }
      }
      let pending: string | null = null;
      try { pending = localStorage.getItem(PENDING_PLAN_KEY); localStorage.removeItem(PENDING_PLAN_KEY); } catch { /* ignore */ }
      if (!cancelled && pending && Number(pending)) {
        const r = await startPlanCheckout(Number(pending));
        if (!r.ok) toast({ title: "Couldn't open checkout", description: `${r.message ?? ""} You can subscribe any time from Plans in the menu.`.trim() });
      }
    })();
    return () => { cancelled = true; };
  }, [user, onCoachHost]);

  // Affiliate ref-capture: persist `?ref=CODE` from the landing URL so we can
  // resolve the attribution after OAuth round-trips. Once authed, POST to
  // /api/affiliate/resolve and clear local storage.
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const ref = params.get("ref");
      if (ref) localStorage.setItem("volt_ref", ref);
    } catch {}
  }, []);
  useEffect(() => {
    if (!user) return;
    const ref = localStorage.getItem("volt_ref");
    fetch("/api/affiliate/resolve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(ref ? { code: ref } : {}),
    }).then(() => localStorage.removeItem("volt_ref")).catch(() => {});
  }, [user]);

  // Resume Stripe checkout & affiliate enrollment for visitors who picked a
  // paid plan or applied to the affiliate program from the landing page
  // before authenticating. Each pending intent is persisted to localStorage
  // and consumed exactly once on the next post-auth render.
  useEffect(() => {
    if (!user) return;
    type PendingCheckout =
      | { kind: "athlete"; tier: string; interval?: "month" | "year" }
      | { kind: "coach"; tierId: string; interval?: "month" | "year" };
    type PendingResponse = { url?: string };

    const readJson = <T,>(key: string): T | null => {
      let raw: string | null = null;
      try {
        raw = localStorage.getItem(key);
      } catch {
        return null;
      }
      if (!raw) return null;
      try {
        localStorage.removeItem(key);
      } catch {}
      try {
        return JSON.parse(raw) as T;
      } catch {
        return null;
      }
    };

    const post = async (url: string, body: unknown): Promise<PendingResponse | null> => {
      try {
        const r = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(body),
        });
        return (await r.json().catch(() => null)) as PendingResponse | null;
      } catch {
        return null;
      }
    };

    const pending = readJson<PendingCheckout>("volt_pending_checkout");
    if (pending) {
      if (pending.kind === "athlete" && pending.tier && pending.tier !== "free") {
        post("/api/subscription/checkout", {
          tier: pending.tier,
          interval: pending.interval ?? "month",
        }).then((d) => d?.url && (window.location.href = d.url));
        return;
      }
      if (pending.kind === "coach" && pending.tierId) {
        post("/api/coach/billing/checkout", {
          tierId: pending.tierId,
          interval: pending.interval ?? "month",
        }).then((d) => d?.url && (window.location.href = d.url));
        return;
      }
    }

    const aff = readJson<{ name: string; email: string; pitch: string }>("volt_pending_affiliate");
    if (aff) {
      post("/api/affiliate/connect", {}).then((d) => d?.url && (window.location.href = d.url));
    }
  }, [user]);

  // Fetch the workout logger while she's still on Home: gyms have poor signal,
  // and the first tap on "Begin session" shouldn't wait for a download.
  useEffect(() => {
    if (!user) return;
    const t = setTimeout(() => { void import("@/pages/workout").catch(() => {}); void import("@/pages/programs").catch(() => {}); }, 4000);
    return () => clearTimeout(t);
  }, [!!user]);

  const { data: roleData, isLoading: roleLoading } = useQuery<{ role: string }>({
    queryKey: ["/api/me/role"],
    enabled: !!user,
    staleTime: 10 * 60 * 1000,
  });

  const { data: athleteProfile, isLoading: athleteProfileLoading } = useQuery<{ onboardingCompleted?: boolean } | null>({
    queryKey: ["/api/profile"],
    enabled: !!user && roleData?.role === "athlete",
    staleTime: 60 * 1000,
  });

  // Back to where a signed-out visitor was heading ("Sign up to join"). A new
  // athlete finishes setup first: every other page sends her to /profile until
  // then, which used to swallow the link.
  const setupDone = !!user && !roleLoading && (roleData?.role !== "athlete" || athleteProfile?.onboardingCompleted === true);
  useEffect(() => {
    if (!setupDone) return;
    // Setup ends by going somewhere itself ("/", 600 ms after it saves); go
    // after it. Until 2027-01-01 this waited 300 ms from the profile refetch,
    // so a refetch quicker than 300 ms lost the race and setup's own move took
    // her off the invite (Session B, CI on #97). Setup lives on /profile, so
    // wait until she has left it.
    if (location === "/profile") return;
    let next: string | null = null;
    try { next = localStorage.getItem(NEXT_KEY); } catch { /* optional */ }
    if (!next || !next.startsWith("/") || next.startsWith("//")) return;
    const t = setTimeout(() => {
      try { localStorage.removeItem(NEXT_KEY); } catch { /* optional */ }
      navigate(next!);
    }, 300);
    return () => clearTimeout(t);
  }, [setupDone, location]);

  // Read the affiliate launch feature flag once at the layout level. When
  // the flag is OFF, every public-facing affiliate surface (marketing
  // page, dashboard route) is hidden behind a 404. The /affiliate/admin
  // route stays accessible regardless so ops can still operate the
  // program before launch.
  // Resume a coach-invite deep link after authentication. The legacy invite
  // button used /api/login, which exists only in development; production auth
  // now enters through /login-choice and keeps the invite path locally until
  // the authenticated role has resolved (including first-login role picking).
  useEffect(() => {
    if (!user || roleLoading) return;
    if (
      location === "/login-choice" &&
      new URLSearchParams(window.location.search).get("pick") === "role"
    ) return;
    let returnTo: string | null = null;
    try { returnTo = localStorage.getItem("aithos_return_to"); } catch {}
    if (!returnTo || !returnTo.startsWith("/join/")) return;
    try { localStorage.removeItem("aithos_return_to"); } catch {}
    window.location.href = returnTo;
  }, [user, roleLoading, location]);

  // Signed out on the front page: a visit to count.
  useEffect(() => {
    if (!isLoading && !user && !onCoachHost && window.location.pathname === "/") track("landing_view");
  }, [isLoading, !!user, onCoachHost]);

  const { data: affFlag, isSuccess: affFlagLoaded } = useQuery<{ enabled: boolean }>({
    queryKey: ["/api/affiliate/feature-flag"],
    staleTime: 60 * 1000,
  });
  // Fail-closed: until the feature-flag query has resolved we treat the
  // program as disabled so the affiliate route doesn't briefly render
  // before flipping to NotFound when flag=false.
  const affiliateEnabled = affFlagLoaded && affFlag?.enabled === true;

  // Dev/preview convenience: /landing always renders the marketing page
  // regardless of auth state. In dev the auth bypass auto-signs every
  // request, so the normal "sign out → see landing" flow doesn't work;
  // this gives a stable preview URL for iterating on the page. Placed
  // after all hooks above to satisfy the Rules of Hooks.
  if (location === "/landing") return onCoachHost ? <TenantLanding /> : <LandingAithos />;
  if (location === "/landing-classic") return <Landing />;
  if (location === "/affiliate-program") {
    if (!affiliateEnabled) return <NotFound />;
    return <AffiliateProgramPage />;
  }

  // Links from account emails work whether or not this browser is signed in.
  if (location === "/reset-password") return <ResetPassword />;
  if (location === "/confirm-email") return <ConfirmEmail />;
  // A shared progress link shows the same page to everyone who opens it.
  if (location.startsWith("/share/progress/")) return <ProgressSharePublicView />;

  if (isLoading) return <LoadingScreen />;

  if (!user) {
    if (location === "/forgot-password") return <ForgotPassword />;
    if (location.startsWith("/buddies/join/")) return <Route path="/buddies/join/:token">{() => <InviteSignedOut kind="buddy" />}</Route>;
    if (location.startsWith("/friends/invite/")) return <Route path="/friends/invite/:token">{() => <InviteSignedOut kind="friend" />}</Route>;
    // A coach's text-message link signs the athlete in by itself.
    if (location.startsWith("/m/")) return <Route path="/m/:token" component={MigrateLanding} />;
    if (location === "/privacy") return <Privacy />;
    if (location === "/terms") return <Terms />;
    if (location === "/pricing") return onCoachHost ? <TenantLanding /> : <Pricing />;
    if (location === "/login-choice") return <LoginChoice />;
    // These read a URL parameter, so they must render inside a <Route>.
    if (location.startsWith("/join/")) return <Route path="/join/:token" component={JoinInvite} />;
    if (location.startsWith("/coach/report/")) return <Route path="/coach/report/:reportId" component={CoachAiReport} />;
    if (location.startsWith("/c/")) return <Route path="/c/:slug" component={CoachLanding} />;
    if (onCoachHost) return <TenantLanding />;
    // The marketplace and creators' shared channel links work signed out.
    if (location === "/discover" || location === "/with") return <DiscoverPage />;
    if (location.startsWith("/with/")) return <PublicChannel />;
    if (location !== "/" && location !== "/index.html") return <SignInToOpen path={location} />;
    return <LandingAithos />;
  }

  if (roleLoading) return <LoadingScreen />;

  // Authenticated user who just signed in with Google and hasn't chosen a role yet
  if (location === "/login-choice" && new URLSearchParams(window.location.search).get("pick") === "role") {
    return <LoginChoice />;
  }

  const isCoach = roleData?.role === "coach";
  const isAffiliateOnly = roleData?.role === "affiliate";

  // Coach onboarding is enforced inside CoachAppShell. Mirror that behavior
  // for athletes so a brand-new account cannot land on the designed home with
  // an incomplete profile/program context. Invite deep links remain reachable
  // so an athlete can join a coach first, then continue directly into setup.
  if (!isCoach && !isAffiliateOnly) {
    if (athleteProfileLoading) return <LoadingScreen />;
    if (!athleteProfile?.onboardingCompleted && location !== "/profile" && !location.startsWith("/join/")) {
      // Signed in but not set up yet: keep the invite for afterwards.
      if (/^\/(buddies\/join|friends\/invite)\//.test(location)) {
        try { localStorage.setItem(NEXT_KEY, location); } catch { /* optional */ }
      }
      return <Redirect to="/profile" />;
    }
  }

  if (isCoach) return <CoachAppShell user={user} />;
  return <ClientAppShell user={user} affiliateOnly={isAffiliateOnly} />;
}

function DevRoleSwitcher() {
  const { data: roleData } = useQuery<{ role: string }>({ queryKey: ["/api/me/role"] });
  const [busy, setBusy] = useState<"coach" | "athlete" | null>(null);
  const [location, navigate] = useLocation();

  const role = roleData?.role ?? "athlete";
  const onLanding = location === "/landing";
  // The /affiliate dashboard sits inside the authenticated app shell. We
  // treat it as its own "view" in this dev switcher so the user can jump
  // straight to the affiliate profile from anywhere without role-switching.
  // Match strictly on /affiliate (mirroring how Landing matches strictly on
  // /landing) so the four buttons share the same route-matching semantics.
  const onAffiliate = location === "/affiliate";

  async function setRole(next: "coach" | "athlete") {
    if (onLanding || onAffiliate) {
      navigate("/");
      return;
    }
    if (role === next || busy) return;
    setBusy(next);
    try {
      await fetch("/api/dev/set-role", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: next }),
      });
      queryClient.invalidateQueries({ queryKey: ["/api/me/role"] });
      window.location.reload();
    } catch {
      setBusy(null);
    }
  }

  const baseBtn = "px-3 py-1.5 text-[11px] font-bold uppercase tracking-widest transition-colors";
  const active = "bg-[var(--volt)] text-black";
  const idle = "text-white/70 hover:text-white";

  return (
    <div
      data-testid="role-switcher"
      className="fixed right-3 z-[9999] flex items-center gap-0 rounded-full border border-white/20 bg-black/80 shadow-lg backdrop-blur overflow-hidden"
      style={{
        // Sit above the workout chat pill, derived from the shared chat-pill
        // geometry so this dev switcher cannot drift out of sync if the pill
        // height ever changes.
        bottom: ABOVE_CHAT_PILL_BOTTOM_CSS,
      }}
    >
      <button
        onClick={() => navigate("/landing")}
        data-testid="button-view-landing"
        className={`${baseBtn} rounded-l-full ${onLanding ? active : idle}`}
      >
        Landing
      </button>
      <span className="w-px h-4 bg-white/20" />
      <button
        onClick={() => setRole("athlete")}
        disabled={!!busy}
        data-testid="button-role-athlete"
        className={`${baseBtn} ${!onLanding && !onAffiliate && role === "athlete" ? active : idle}`}
      >
        {busy === "athlete" ? <Dots size={4} color={C.t2} /> : "Athlete"}
      </button>
      <span className="w-px h-4 bg-white/20" />
      <button
        onClick={() => setRole("coach")}
        disabled={!!busy}
        data-testid="button-role-coach"
        className={`${baseBtn} ${!onLanding && !onAffiliate && role === "coach" ? active : idle}`}
      >
        {busy === "coach" ? <Dots size={4} color={C.t2} /> : "Trainer"}
      </button>
      <span className="w-px h-4 bg-white/20" />
      <button
        onClick={() => navigate("/affiliate")}
        data-testid="button-view-affiliate"
        className={`${baseBtn} rounded-r-full ${onAffiliate ? active : idle}`}
      >
        Affiliate
      </button>
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <TenantProvider>
        <SkinProvider>
          <TooltipProvider>
            <Suspense fallback={<LoadingScreen />}><AppLayout /></Suspense>
            <Toaster />
            <AiLimitSheet />
            {import.meta.env.DEV && <DevRoleSwitcher />}
          </TooltipProvider>
        </SkinProvider>
        </TenantProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

// Direction-aware screen switcher. Each design direction ships its own
// pixel-perfect screen implementations (ported verbatim from the
// claude.ai/design handoff); this picks the right one for the user's
// selected skin + mode. The screens embed their own tab bars and fill
// the viewport, so the app shell renders no chrome on these routes.
import { useSkin } from "@/lib/theme";
import { AithosDataProvider } from "./data";
import { AtlasHome, AtlasRecovery, AtlasWorkout, AtlasProgress, AtlasNutrition } from "./atlas";
import { EmberHome, EmberRecovery, EmberWorkout, EmberProgress, EmberNutrition } from "./ember";
import { SignatureHome, SignatureRecovery, SignatureWorkout, SignatureProgress, SignatureNutrition } from "./signature";
import { ClinicHome, ClinicRecovery, ClinicWorkout, ClinicProgress, ClinicNutrition } from "./clinic";

export type AithosScreenId = "home" | "recovery" | "workout" | "progress" | "nutrition";

const SCREENS: Record<string, Record<AithosScreenId, (p: { mode?: string; d?: number }) => JSX.Element>> = {
  signature: { home: SignatureHome, recovery: SignatureRecovery, workout: SignatureWorkout, progress: SignatureProgress, nutrition: SignatureNutrition },
  atlas: { home: AtlasHome, recovery: AtlasRecovery, workout: AtlasWorkout, progress: AtlasProgress, nutrition: AtlasNutrition },
  ember: { home: EmberHome, recovery: EmberRecovery, workout: EmberWorkout, progress: EmberProgress, nutrition: EmberNutrition },
  clinic: { home: ClinicHome, recovery: ClinicRecovery, workout: ClinicWorkout, progress: ClinicProgress, nutrition: ClinicNutrition },
};

export function AithosScreen({ screen }: { screen: AithosScreenId }) {
  const { skin, mode } = useSkin();
  const dir = SCREENS[skin] ?? SCREENS.signature;
  const Screen = dir[screen];
  return (
    <AithosDataProvider>
      <Screen mode={mode} />
    </AithosDataProvider>
  );
}

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

const app = read("client/src/App.tsx");
const login = read("client/src/pages/login-choice.tsx");
const portal = read("client/src/lib/portal.ts");
const coachDetail = read("client/src/pages/coach-client-detail.tsx");
const routes = read("server/routes.ts");
const authRoutes = read("server/replit_integrations/auth/routes.ts");

test("athlete and coach shells have their launch-critical routes", () => {
  for (const path of [
    'path="/"',
    'path="/workout"',
    'path="/coach"',
    'path="/coach/roster"',
    'path="/coach/client/:clientId"',
    'path="/coach/onboarding"',
  ]) {
    assert.ok(app.includes(path), `missing client route ${path}`);
  }
  assert.ok(app.includes('roleData?.role === "coach"'), "top-level shell must select coach portal from persisted role");
});

test("client login and portal endpoints are registered server-side", () => {
  assert.ok(login.includes('"/api/auth/register"'));
  assert.ok(login.includes('"/api/auth/login"'));
  assert.ok(login.includes('"/api/post-login"'));
  assert.ok(login.includes('"/api/auth/pick-role?role=athlete"'));
  assert.ok(login.includes('"/api/auth/pick-role?role=coach"'));
  assert.ok(portal.includes('"/api/me/portal"'));

  for (const endpoint of ["/api/auth/register", "/api/auth/login"]) {
    assert.ok(authRoutes.includes(endpoint), `missing auth server route ${endpoint}`);
  }
  for (const endpoint of [
    "/api/post-login",
    "/api/auth/pick-role",
    "/api/me/portal",
    "/api/me/role",
    "/api/coach/profile",
    "/api/coach/clients",
    "/api/active-program",
    "/api/user-programs",
  ]) {
    assert.ok(routes.includes(endpoint), `missing core server route ${endpoint}`);
  }
});

test("coach deload action refreshes the actual progression approvals cache", () => {
  assert.ok(
    coachDetail.includes('queryKey: ["/api/coach/progression/suggestions"]'),
    "coach detail should invalidate progression/suggestions after routing a deload",
  );
  assert.ok(
    !coachDetail.includes('queryKey: ["/api/coach/progression-suggestions"]'),
    "legacy hyphenated progression-suggestions cache key must not return",
  );
});

test("coach invite survives production authentication", () => {
  const join = read("client/src/pages/join-invite.tsx");
  assert.ok(join.includes('localStorage.setItem("aithos_return_to", returnTo)'));
  assert.ok(join.includes('window.location.href = "/login-choice"'));
  assert.ok(!join.includes("/api/login?returnTo="), "production invite flow must not depend on dev-only /api/login");
  assert.ok(app.includes('localStorage.getItem("aithos_return_to")'));
  assert.ok(app.includes('returnTo.startsWith("/join/")'));

  for (const endpoint of [
    "/api/coach/invite",
    "/api/coach/invite/:token",
    "/api/coach/invite/:token/accept",
    "/api/me/assignments",
  ]) {
    assert.ok(routes.includes(endpoint), `missing invite/assignment server route ${endpoint}`);
  }
});

test("generic user-program updates are owner-scoped", () => {
  const marker = 'app.patch("/api/user-programs/:id"';
  const start = routes.indexOf(marker);
  assert.ok(start >= 0, "missing user-program update route");
  const handler = routes.slice(start, start + 1800);
  assert.ok(handler.includes("storage.getUserProgram(id)"), "route must load authoritative owner");
  assert.ok(handler.includes("userProgram.userId !== userId"), "route must reject cross-user mutation");
  assert.ok(handler.includes('res.status(403)'), "route must fail closed for non-owner");
});

test("set writes inherit parent workout ownership", () => {
  const postMarker = 'app.post("/api/set-logs"';
  const patchMarker = 'app.patch("/api/set-logs/:id"';
  const postStart = routes.indexOf(postMarker);
  const patchStart = routes.indexOf(patchMarker);
  assert.ok(postStart >= 0 && patchStart > postStart, "missing set-log write routes");

  const postHandler = routes.slice(postStart, patchStart);
  assert.ok(postHandler.includes("authorizeWorkoutLogAccess(req, res, workoutLogId)"));
  assert.ok(postHandler.includes("const ownerId = workoutAccess.ownerId"));
  assert.ok(postHandler.includes("storage.getUserProfile(ownerId)"));

  const patchHandler = routes.slice(patchStart, patchStart + 2200);
  assert.ok(patchHandler.includes("storage.getSetLog(id)"), "patch must resolve the parent set");
  assert.ok(patchHandler.includes("authorizeWorkoutLogAccess(req, res, existing.workoutLogId)"));
});

test("athlete-owned delete routes are scoped to the authenticated user", () => {
  for (const [route, call] of [
    ["/api/body-composition/:id", "deleteBodyComposition"],
    ["/api/daily-check-ins/:id", "deleteDailyCheckIn"],
    ["/api/progress-photos/:id", "deleteProgressPhoto"],
    ["/api/nutrition-logs/:id", "deleteNutritionLog"],
  ] as const) {
    const marker = `app.delete("${route}"`;
    const start = routes.indexOf(marker);
    assert.ok(start >= 0, `missing delete route ${route}`);
    const handler = routes.slice(start, start + 700);
    assert.ok(handler.includes("const userId = getUserId(req)"), `${route} must resolve caller`);
    assert.ok(handler.includes(`storage.${call}`) && handler.includes(", userId)"), `${route} must scope delete by userId`);
  }
});

test("new athletes are forced through onboarding before the app home", () => {
  assert.ok(app.includes('queryKey: ["/api/profile"]'));
  assert.ok(app.includes('athleteProfile?.onboardingCompleted'));
  assert.ok(app.includes('return <Redirect to="/profile" />'));
  assert.ok(app.includes('!location.startsWith("/join/")'), "coach invite deep links must remain reachable before onboarding");
});

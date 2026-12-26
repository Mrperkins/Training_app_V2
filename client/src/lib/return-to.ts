/** Where a signed-out visitor was heading; App.tsx takes her there once her account is set up. */
export const NEXT_KEY = "aithos_next";

export function signUpThen(path: string) {
  try { localStorage.setItem(NEXT_KEY, path); } catch { /* optional */ }
  window.location.href = "/login-choice";
}

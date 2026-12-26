/** Ref for a form that opens further down the page: brings it into view and focuses its first field. */
export function scrollToForm(el: HTMLElement | null) {
  if (!el) return;
  const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  requestAnimationFrame(() => {
    el.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
    el.querySelector<HTMLElement>("input, textarea, select")?.focus({ preventScroll: true });
  });
}

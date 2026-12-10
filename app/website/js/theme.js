// Appearance: Auto (follow the system), Light or Dark. The choice is kept in this browser only.
// css/style.css does the work: html[data-theme] picks light or dark; without it, the system setting decides.
// index.html applies a saved choice before the page draws, so there is no flash of the other appearance.
const KEY = "nabat-theme";
const CHOICES = ["auto", "light", "dark"];
const BAR = { light: "#f2f2f5", dark: "#121214" };   // the browser's toolbar colour (theme-color)

export function savedTheme() {
  try { const t = localStorage.getItem(KEY); return CHOICES.includes(t) ? t : "auto"; } catch { return "auto"; }
}

export function applyTheme(choice) {
  const t = CHOICES.includes(choice) ? choice : "auto";
  const root = document.documentElement;
  if (t === "auto") delete root.dataset.theme; else root.dataset.theme = t;
  try { if (t === "auto") localStorage.removeItem(KEY); else localStorage.setItem(KEY, t); } catch { /* storage blocked: applies to this visit only */ }
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) {
    m.content = t === "auto" ? BAR[/dark/.test(m.media) ? "dark" : "light"] : BAR[t];
  }
  for (const b of document.querySelectorAll("[data-theme-choice]")) b.setAttribute("aria-pressed", String(b.dataset.themeChoice === t));
  return t;
}

export function initAppearance() {
  applyTheme(savedTheme());
  document.addEventListener("click", e => {
    const b = e.target.closest?.("[data-theme-choice]");
    if (b) applyTheme(b.dataset.themeChoice);
  });
}

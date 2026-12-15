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

// The menu (sidebar), on wide screens only, to give wide tables more room: "shown", "hidden", or "auto" (auto-hide: it
// waits off the left edge, taking no room, and comes back into its usual place, moving the page over, when the pointer
// reaches the edge, when the top-bar button opens it, or when the keyboard moves into it). Kept in this browser only; index.html applies a saved choice before the page
// draws. css/style.css does the hiding and sliding under html[data-side].
const SIDE_KEY = "nabat-side";
const SIDE_STATES = ["shown", "hidden", "auto"];
const sideState = () => document.documentElement.dataset.side || "shown";

function savedSide() {
  try { const s = localStorage.getItem(SIDE_KEY); return SIDE_STATES.includes(s) ? s : "shown"; } catch { return "shown"; }
}

// The top-bar button's label and state, and the auto-hide switch
function syncSide() {
  const s = sideState(), side = document.getElementById("side");
  const open = s === "shown" || (s === "auto" && !!side?.classList.contains("peek"));
  const b = document.getElementById("side-toggle");
  if (b) {
    const label = s === "shown" ? "Hide the menu" : s === "auto" ? (open ? "Close the menu" : "Show the menu (it also opens at the left edge)") : "Show the menu";
    b.setAttribute("aria-expanded", String(open));
    b.title = label;
    const t = b.querySelector("[data-side-label]");
    if (t) t.textContent = label;
  }
  const sw = document.getElementById("side-auto");
  if (sw) sw.checked = s === "auto";
}

export function applySide(state) {
  const s = SIDE_STATES.includes(state) ? state : "shown";
  const root = document.documentElement;
  if (s === "shown") delete root.dataset.side; else root.dataset.side = s;
  try { if (s === "shown") localStorage.removeItem(SIDE_KEY); else localStorage.setItem(SIDE_KEY, s); } catch { /* storage blocked: this visit only */ }
  document.getElementById("side")?.classList.remove("peek");
  syncSide();
  return s;
}

export function initSideToggle() {
  applySide(savedSide());
  const side = document.getElementById("side");
  if (!side) return;
  const peek = on => { side.classList.toggle("peek", on); syncSide(); };
  document.getElementById("side-toggle")?.addEventListener("click", () => {
    const s = sideState();
    if (s !== "auto") return applySide(s === "shown" ? "hidden" : "shown");
    const open = !side.classList.contains("peek");
    peek(open);
    if (open) side.querySelector("nav a")?.focus({ preventScroll: true });
  });
  document.getElementById("side-auto")?.addEventListener("change", e => applySide(e.target.checked ? "auto" : "shown"));
  // An opened auto-hide menu closes on Escape, a click outside it, or a page chosen in it
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape" || !side.classList.contains("peek")) return;
    peek(false);
    document.getElementById("side-toggle")?.focus();
  });
  document.addEventListener("click", e => {
    if (side.classList.contains("peek") && !side.contains(e.target) && !e.target.closest?.("#side-toggle")) peek(false);
  });
  side.addEventListener("click", e => { if (e.target.closest("nav a") && side.classList.contains("peek")) peek(false); });
}

export function initAppearance() {
  applyTheme(savedTheme());
  document.addEventListener("click", e => {
    const b = e.target.closest?.("[data-theme-choice]");
    if (b) applyTheme(b.dataset.themeChoice);
  });
}

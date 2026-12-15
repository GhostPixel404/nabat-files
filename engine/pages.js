// Nabat engine: copied from the local Nabat website by Lovable/build_upload_folder.py and served from GitHub Pages.
// The Lovable app loads it at startup. Do not edit it here: rebuild and publish again.
// Page parts shared by the local app and the Lovable app: the landing page before sign-in, the Ask Nabat welcome,
// the page headers with their summary tiles, and the Policy library and Metrics pages. Each returns HTML built from
// the engine's files and rules, so both apps show the same thing. The apps add their own handling for forms.
import { DB, DOCS, pdfUrl } from "./data.js";
import { esc, pct } from "./util.js";
import { allPrechecks, CATEGORY, LANES, ROLES } from "./rules.js";
import { searchPolicy } from "./search.js";
import { statsAnswer } from "./chat.js";
import { docCatchCard, slaEstimateCard } from "./evidence.js";
import { latestCheck, OUTCOMES } from "./checks.js";
import * as R from "./render.js";
import { authenticatorStep, checkCode, useCloud } from "./auth.js";
import { wireCodeForm } from "./accounts.js";

const LOGO = new URL("../img/logo.svg", import.meta.url).href;
// The QR code on the landing page opens the GitHub site (its first page forwards to the app), so an audience can
// follow on their phones. Its dark modules, 33 by 33, as one path (made with macOS CoreImage, checked by decoding it
// back to this address). If the address changes, the code must be made again: Checkpoint3/Nabat_App_QR.png and .svg
// hold the same code.
const APP_QR_URL = "https://ghostpixel404.github.io/nabat-files/";
const APP_QR = "M0 0h7v1h-7zM8 0h2v1h-2zM12 0h2v1h-2zM16 0h4v1h-4zM22 0h2v1h-2zM26 0h7v1h-7zM0 1h1v1h-1zM6 1h1v1h-1zM8 1h2v1h-2zM11 1h1v1h-1zM13 1h1v1h-1zM18 1h1v1h-1zM20 1h4v1h-4zM26 1h1v1h-1zM32 1h1v1h-1zM0 2h1v1h-1zM2 2h3v1h-3zM6 2h1v1h-1zM10 2h1v1h-1zM15 2h1v1h-1zM17 2h1v1h-1zM19 2h4v1h-4zM24 2h1v1h-1zM26 2h1v1h-1zM28 2h3v1h-3zM32 2h1v1h-1zM0 3h1v1h-1zM2 3h3v1h-3zM6 3h1v1h-1zM8 3h1v1h-1zM11 3h2v1h-2zM14 3h1v1h-1zM16 3h1v1h-1zM20 3h3v1h-3zM24 3h1v1h-1zM26 3h1v1h-1zM28 3h3v1h-3zM32 3h1v1h-1zM0 4h1v1h-1zM2 4h3v1h-3zM6 4h1v1h-1zM9 4h3v1h-3zM13 4h2v1h-2zM20 4h1v1h-1zM23 4h1v1h-1zM26 4h1v1h-1zM28 4h3v1h-3zM32 4h1v1h-1zM0 5h1v1h-1zM6 5h1v1h-1zM9 5h1v1h-1zM11 5h1v1h-1zM13 5h1v1h-1zM17 5h4v1h-4zM22 5h1v1h-1zM24 5h1v1h-1zM26 5h1v1h-1zM32 5h1v1h-1zM0 6h7v1h-7zM8 6h1v1h-1zM10 6h1v1h-1zM12 6h1v1h-1zM14 6h1v1h-1zM16 6h1v1h-1zM18 6h1v1h-1zM20 6h1v1h-1zM22 6h1v1h-1zM24 6h1v1h-1zM26 6h7v1h-7zM8 7h1v1h-1zM11 7h2v1h-2zM17 7h1v1h-1zM20 7h1v1h-1zM24 7h1v1h-1zM0 8h1v1h-1zM2 8h2v1h-2zM5 8h3v1h-3zM9 8h4v1h-4zM14 8h1v1h-1zM16 8h6v1h-6zM23 8h2v1h-2zM26 8h1v1h-1zM29 8h1v1h-1zM31 8h2v1h-2zM0 9h2v1h-2zM4 9h2v1h-2zM9 9h1v1h-1zM18 9h2v1h-2zM21 9h1v1h-1zM23 9h1v1h-1zM26 9h2v1h-2zM29 9h2v1h-2zM32 9h1v1h-1zM2 10h3v1h-3zM6 10h2v1h-2zM11 10h2v1h-2zM14 10h1v1h-1zM17 10h1v1h-1zM20 10h1v1h-1zM23 10h7v1h-7zM31 10h2v1h-2zM1 11h2v1h-2zM7 11h1v1h-1zM10 11h1v1h-1zM13 11h4v1h-4zM18 11h2v1h-2zM23 11h1v1h-1zM25 11h3v1h-3zM29 11h1v1h-1zM31 11h2v1h-2zM1 12h1v1h-1zM3 12h1v1h-1zM6 12h1v1h-1zM8 12h2v1h-2zM11 12h2v1h-2zM15 12h1v1h-1zM18 12h1v1h-1zM21 12h1v1h-1zM24 12h2v1h-2zM27 12h3v1h-3zM31 12h2v1h-2zM5 13h1v1h-1zM8 13h2v1h-2zM13 13h1v1h-1zM16 13h3v1h-3zM21 13h2v1h-2zM27 13h1v1h-1zM29 13h1v1h-1zM31 13h1v1h-1zM3 14h1v1h-1zM5 14h2v1h-2zM8 14h1v1h-1zM10 14h1v1h-1zM12 14h1v1h-1zM15 14h4v1h-4zM22 14h1v1h-1zM24 14h1v1h-1zM26 14h4v1h-4zM0 15h1v1h-1zM3 15h1v1h-1zM8 15h2v1h-2zM11 15h3v1h-3zM16 15h1v1h-1zM19 15h8v1h-8zM28 15h3v1h-3zM1 16h2v1h-2zM4 16h1v1h-1zM6 16h2v1h-2zM10 16h1v1h-1zM13 16h1v1h-1zM15 16h1v1h-1zM18 16h2v1h-2zM21 16h6v1h-6zM28 16h3v1h-3zM2 17h1v1h-1zM4 17h2v1h-2zM7 17h2v1h-2zM10 17h1v1h-1zM12 17h4v1h-4zM17 17h1v1h-1zM21 17h1v1h-1zM23 17h4v1h-4zM28 17h2v1h-2zM31 17h2v1h-2zM0 18h2v1h-2zM6 18h3v1h-3zM10 18h1v1h-1zM13 18h5v1h-5zM22 18h1v1h-1zM26 18h3v1h-3zM30 18h2v1h-2zM0 19h1v1h-1zM3 19h2v1h-2zM7 19h1v1h-1zM12 19h2v1h-2zM16 19h1v1h-1zM21 19h1v1h-1zM24 19h3v1h-3zM28 19h1v1h-1zM31 19h1v1h-1zM0 20h1v1h-1zM4 20h1v1h-1zM6 20h2v1h-2zM9 20h2v1h-2zM13 20h2v1h-2zM18 20h3v1h-3zM23 20h2v1h-2zM29 20h2v1h-2zM32 20h1v1h-1zM0 21h1v1h-1zM7 21h1v1h-1zM10 21h2v1h-2zM15 21h1v1h-1zM17 21h2v1h-2zM23 21h1v1h-1zM26 21h2v1h-2zM30 21h1v1h-1zM32 21h1v1h-1zM2 22h1v1h-1zM4 22h1v1h-1zM6 22h1v1h-1zM11 22h1v1h-1zM16 22h2v1h-2zM23 22h4v1h-4zM29 22h4v1h-4zM1 23h1v1h-1zM8 23h2v1h-2zM11 23h2v1h-2zM16 23h1v1h-1zM18 23h2v1h-2zM22 23h1v1h-1zM24 23h1v1h-1zM26 23h4v1h-4zM31 23h1v1h-1zM0 24h1v1h-1zM4 24h1v1h-1zM6 24h6v1h-6zM13 24h1v1h-1zM15 24h3v1h-3zM20 24h1v1h-1zM22 24h1v1h-1zM24 24h5v1h-5zM31 24h2v1h-2zM8 25h2v1h-2zM12 25h9v1h-9zM23 25h2v1h-2zM28 25h2v1h-2zM0 26h7v1h-7zM8 26h3v1h-3zM12 26h1v1h-1zM14 26h1v1h-1zM16 26h1v1h-1zM19 26h1v1h-1zM22 26h3v1h-3zM26 26h1v1h-1zM28 26h1v1h-1zM31 26h1v1h-1zM0 27h1v1h-1zM6 27h1v1h-1zM8 27h1v1h-1zM10 27h4v1h-4zM15 27h1v1h-1zM20 27h5v1h-5zM28 27h5v1h-5zM0 28h1v1h-1zM2 28h3v1h-3zM6 28h1v1h-1zM10 28h1v1h-1zM12 28h1v1h-1zM14 28h2v1h-2zM17 28h1v1h-1zM19 28h2v1h-2zM23 28h6v1h-6zM30 28h2v1h-2zM0 29h1v1h-1zM2 29h3v1h-3zM6 29h1v1h-1zM8 29h1v1h-1zM10 29h5v1h-5zM18 29h3v1h-3zM27 29h1v1h-1zM31 29h2v1h-2zM0 30h1v1h-1zM2 30h3v1h-3zM6 30h1v1h-1zM8 30h1v1h-1zM10 30h2v1h-2zM13 30h2v1h-2zM19 30h1v1h-1zM21 30h2v1h-2zM26 30h2v1h-2zM29 30h2v1h-2zM0 31h1v1h-1zM6 31h1v1h-1zM9 31h2v1h-2zM12 31h2v1h-2zM15 31h3v1h-3zM19 31h1v1h-1zM22 31h4v1h-4zM27 31h2v1h-2zM32 31h1v1h-1zM0 32h7v1h-7zM8 32h2v1h-2zM13 32h1v1h-1zM15 32h4v1h-4zM21 32h1v1h-1zM23 32h1v1h-1zM25 32h1v1h-1zM28 32h3v1h-3z";

// ---------- Ask Nabat: the welcome before the first question ----------
export const INTRO = `Ask me about an application (for example <b>APN-0018</b>), a specific detail, the applications that need attention, or a policy question.
  I answer only from the Ghaf Bank source files and show where each answer comes from. A person makes every decision.`;
export const SEND_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`;
// The empty conversation's suggestions, grouped by what they ask about (the same questions as before, as tiles).
const ASK_GROUPS = [
  { kind: "One application", icon: "file", tone: "", wide: true, qs: ["Tell me about APN-0018", "Owner countries and regulator for APN-0018", "Compliance findings for APN-0018", "Fees for APN-0018"] },
  { kind: "The worklist", icon: "list", tone: "dark", qs: ["Show applications that need attention", "Applications incorporated outside the UAE with receipts over AED 5 million"] },
  { kind: "Policy and metrics", icon: "book", tone: "pop", qs: ["Who can hold a Treasury account?", "How many applications met 72 hours?"] },
];
const ASK_ICONS = {
  file: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg>`,
  list: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/></svg>`,
  book: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5v-15Z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19"/></svg>`,
};

// The hero with its own ask box (form#askhero, input name q) and the suggestion tiles (button.chip data-q).
export function askHero() {
  const tile = g => `<section class="tile ${g.tone}${g.wide ? " wide" : ""}"><h2 class="ask-kind">${ASK_ICONS[g.icon]}${esc(g.kind)}</h2>
    <div class="chips">${g.qs.map(c => `<button class="chip" type="button" data-q="${esc(c)}">${esc(c)}</button>`).join("")}</div></section>`;
  return `<section class="hero ask-hero chat-hero">
      <div class="hero-copy">
        <p class="hero-eyebrow">Ask Nabat · answers only from the Ghaf Bank source files</p>
        <h1 class="hero-title">Hi, I'm Nabat.</h1>
        <p class="hero-lead">Ghaf Bank's precheck assistant for the onboarding team. <b>Catch it before compliance.</b></p>
        <form class="hero-ask" id="askhero"><input name="q" id="askq" autocomplete="off" placeholder="Ask about an application, a detail, the worklist or a policy" aria-label="Message"><button type="submit" class="hero-go" aria-label="Send">${SEND_ICON}</button></form>
        <p class="ask-note">${INTRO}</p>
      </div>
      <div class="hero-art" aria-hidden="true"><span class="hero-glow"></span>
        <svg class="hero-swirl" viewBox="0 0 400 300" fill="none" preserveAspectRatio="none"><path d="M-10 230C60 250 90 120 170 140s70 120 140 80 40-150 110-170"/></svg>
        <span class="glass-stack chat"><i></i><i></i></span></div>
    </section>
    <div class="ask-grid">${ASK_GROUPS.map(tile).join("")}</div>`;
}

// ---------- Needs attention: header with the lane counts, and the category and staff check tiles ----------
export function attentionTop() {
  const all = allPrechecks();
  const flagged = all.filter(r => r.flagged);
  const staffOf = r => latestCheck(r.app.application_id)?.outcome || "none";
  const staffN = k => flagged.filter(r => staffOf(r) === k).length;
  const catN = k => flagged.filter(r => r.items.some(i => i.category === k)).length;
  const CAT_TONE = [["HUMAN_REVIEW_REQUIRED", "rev"], ["INCONSISTENCY", "inc"], ["MISSING_INFORMATION", "mis"], ["CLARIFICATION_NEEDED", "clr"]];
  return `${R.pageHero({
      eyebrow: "Worklist · rule-based precheck on every application",
      title: "Needs attention",
      lead: "Every application run through the precheck, grouped by who acts next. Click a number or a bar to filter the list.",
      art: "files",
      stats: [
        { n: flagged.filter(r => r.lanes.has("fix")).length, label: esc(LANES.fix), href: "#/attention?lane=fix", dot: "fix" },
        { n: flagged.filter(r => r.lanes.has("approver")).length, label: esc(LANES.approver), href: "#/attention?lane=approver", dot: "approver" },
        { n: `${flagged.length}<small> / ${all.length}</small>`, label: "Applications with at least one flag", href: "#/attention" },
      ],
    })}
    <div class="bento">
      <section class="tile span-7"><div class="tile-head"><h2 class="tile-title">Flagged applications by category</h2><a class="pill-link" href="#/attention">Show all</a></div>
        <p class="tile-sub">An application with several kinds of flag counts once in each bar. Out of ${flagged.length} flagged.</p>
        ${R.bars(CAT_TONE.map(([k, tone]) => ({ label: CATEGORY[k].label, n: catN(k), of: flagged.length, tone, dot: tone, href: `#/attention?cat=${k}` })))}</section>
      <section class="tile pop span-5"><div class="tile-head"><h2 class="tile-title">Staff checks on flagged applications</h2></div>
        <p class="tile-sub">What a service officer has recorded so far. Compliance still makes the final decision.</p>
        ${R.bars([
          { label: OUTCOMES.ready.short, n: staffN("ready"), of: flagged.length, href: "#/attention?staff=ready" },
          { label: OUTCOMES.clarify.short, n: staffN("clarify"), of: flagged.length, href: "#/attention?staff=clarify" },
          { label: "Not checked yet", n: staffN("none"), of: flagged.length, href: "#/attention?staff=none" },
        ])}</section>
    </div>`;
}

// ---------- Reviews and handover: header and the "Waiting, by next owner" tile ----------
// shared: reviews are kept in the shared Lovable Cloud table (always true in the Lovable app).
export function reviewsTop({ role = "", shared = true } = {}) {
  const latest = [...DB.reviewsByApp.values()].map(l => l[0]);
  const open = latest.filter(r => r.review_status !== "Resolved — no further action");
  const byOwner = ROLES.map(r => [r, open.filter(x => x.next_owner === r).length]);
  return `${R.pageHero({
      eyebrow: "Reviews and handover · recorded by staff",
      title: "Reviews and handover",
      lead: `${shared
        ? `Every review staff record is saved in the shared Lovable Cloud table <b>application_reviews</b>, so the local app, the GitHub site and the Lovable app all show the same reviews.`
        : `Every review staff record is saved in <b>Reviews/application_reviews.csv</b>.`} Choose your role to see what has been handed to you.`,
      art: "chat",
      stats: [
        { n: open.length, label: "Waiting for someone", href: "#/reviews" },
        { n: DB.reviews.length, label: "Reviews recorded" },
        { n: DB.reviewsByApp.size, label: "Applications with a review" },
      ],
    })}
    <div class="bento">
      <section class="tile span-12"><div class="tile-head"><h2 class="tile-title">Waiting, by next owner</h2>${role ? `<a class="pill-link" href="#/reviews">All roles</a>` : ""}</div>
        <p class="tile-sub">The latest review on each application that is not resolved. Click a role to see its list.</p>
        ${R.bars(byOwner.map(([r, n]) => ({ label: r, n, of: Math.max(open.length, 1), href: `#/reviews?role=${encodeURIComponent(r)}` })))}</section>
    </div>`;
}

// ---------- Policy library: the whole page. Its search box is form#pf (input name q). ----------
export function policiesPage(q = "") {
  const hits = q ? searchPolicy(q, 8) : [];
  const SEARCH = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>`;
  return `${R.pageHero({
      eyebrow: "Policy library · seven Ghaf Bank documents",
      title: "Policy library",
      lead: "Search returns word-for-word passages with the page they come from. Withdrawn (D03) and draft (D04) documents appear only when the search mentions them.",
      art: "papers",
      extra: `<form class="hero-ask" id="pf" role="search"><input name="q" value="${esc(q)}" placeholder="Search the policies, for example Treasury account" aria-label="Search the policies"><button type="submit" class="hero-go" aria-label="Search">${SEARCH}</button></form>`,
    })}
    ${q ? `<h2>${hits.length ? `Passages for “${esc(q)}”` : "No passage found"}</h2>${hits.length ? R.policyHits(hits) : `<div class="card">I couldn't find that in the policy documents.</div>`}` : ""}
    <h2>Documents</h2>
    <div class="doc-grid">
    ${Object.entries(DOCS).map(([id, d]) => {
      const n = DB.policy.find(c => c.doc === id)?.pages;
      const dim = /withdrawn|draft/i.test(d.status);
      return `<section class="tile doc-tile${dim ? " is-dim" : ""}"><div class="doc-top"><span class="doc-id">${id}</span><span class="tag">${esc(d.status)}</span></div>
        <h3><a href="${esc(pdfUrl(id))}" target="_blank" rel="noopener">${esc(d.title)}</a></h3>
        <p class="muted small">${n || 0} page${n === 1 ? "" : "s"} · opens the PDF</p>
        <div class="doc-pages">${Array.from({ length: n || 0 }, (_, i) => `<a href="${esc(pdfUrl(id, i + 1))}" target="_blank" rel="noopener" aria-label="${esc(id)} page ${i + 1}">${i + 1}</a>`).join("")}</div></section>`;
    }).join("")}
    </div>`;
}

// ---------- Metrics: the whole page ----------
export function metricsPage() {
  const all = allPrechecks();
  const withData = all.filter(r => r.profile?.src === "H02");
  const fa = new Set(DB.findingsByApp.keys());
  const flaggedSet = new Set(all.filter(r => r.flagged).map(r => r.app.application_id));
  const byType = new Map();
  for (const f of DB.findings) {
    const t = byType.get(f.finding_type) || { apps: new Set(), caught: new Set() };
    t.apps.add(f.application_id);
    if (flaggedSet.has(f.application_id)) t.caught.add(f.application_id);
    byType.set(f.finding_type, t);
  }
  const caught = [...fa].filter(id => flaggedSet.has(id)).length;
  // Same definitions as statsAnswer (chat.js): denominators are rows with a recorded value
  const c72 = DB.applications.filter(a => a.met_72h_from_complete_file), f72 = DB.applications.filter(a => a.met_72h_from_first_sent);
  const m72 = { c: c72.length, cy: c72.filter(a => a.met_72h_from_complete_file === "Yes").length, f: f72.length, fy: f72.filter(a => a.met_72h_from_first_sent === "Yes").length };
  const extra = withData.filter(r => r.flagged && !fa.has(r.app.application_id)).length;
  // Fairness: aggregate only, groups under 10 suppressed (app setting, not a bank rule)
  const MIN = 10;
  // [H04 column, label, the bands in their natural order (otherwise A to Z, with "Other" and blanks last)]
  const attrs = [
    ["form_language", "Form language"],
    ["company_age_band", "Company age", ["Under 1 year", "1 to 2 years", "3 to 9 years", "10 years or more"]],
    ["size_band", "Company size", ["1 to 9 employees", "10 to 49 employees", "50 to 249 employees", "250 or more employees"]],
    ["owner_residence", "Owner residence"],
  ];
  const isOpened = r => r.app.outcome === "Account opened";
  const base = { n: withData.length, flagged: withData.filter(r => r.flagged).length, opened: withData.filter(isOpened).length };
  const share = (a, b) => (b ? ((100 * a) / b).toFixed(1) : "0");
  // The rate as text, then a bar of it with a tick at the rate across all applications with submitted data
  const rateCell = (a, b, allA) => `<td class="num"><span class="fair-rate">${pct(a, b)}<i class="fair-bar" aria-hidden="true" style="--w:${share(a, b)}%;--base:${share(allA, base.n)}%"></i></span></td>`;
  const last = v => (v === "(blank)" ? 2 : v === "Other" ? 1 : 0);
  const fair = attrs.map(([a, label, known]) => {
    const g = new Map();
    for (const r of withData) {
      const v = DB.attributes.get(r.app.applicant_id)?.[a] || "(blank)";
      const x = g.get(v) || { n: 0, flagged: 0, opened: 0 };
      x.n++; if (r.flagged) x.flagged++; if (isOpened(r)) x.opened++;
      g.set(v, x);
    }
    const at = v => { const i = known ? known.indexOf(v) : -1; return i < 0 ? 99 : i; };
    const rows = [...g.keys()].sort((p, q) => last(p) - last(q) || at(p) - at(q) || p.localeCompare(q)).map(v => {
      const x = g.get(v);
      return x.n < MIN
        ? `<tr class="fair-sup"><th scope="row">${esc(v)}</th><td colspan="3" class="muted">Fewer than ${MIN} applications — suppressed</td></tr>`
        : `<tr><th scope="row">${esc(v)}</th><td class="num">${x.n}</td>${rateCell(x.flagged, x.n, base.flagged)}${rateCell(x.opened, x.n, base.opened)}</tr>`;
    }).join("");
    return `<section class="fair-item"><h3>${esc(label)} <code>${esc(a)}</code></h3>
      <table class="t small fair-t"><thead><tr><th scope="col">Group</th><th scope="col" class="num">Applications</th><th scope="col" class="num">Flag rate</th><th scope="col" class="num">Account opened</th></tr></thead><tbody>${rows}</tbody></table></section>`;
  }).join("");
  return `${R.pageHero({
      eyebrow: "Metrics · historical exports",
      title: "Metrics",
      lead: "Historical results from the exports, the retrospective catch rate and an aggregate fairness check. Filters, numerators and denominators are stated with each figure.",
      art: "bars",
    })}
    <div class="kpis">
      <div class="kpi"><div class="kpi-n">${pct(m72.cy, m72.c)}</div><div>72 hours met from a complete file</div><div class="small muted">${m72.cy} of ${m72.c} with a recorded value (historical)</div></div>
      <div class="kpi"><div class="kpi-n">${pct(m72.fy, m72.f)}</div><div>72 hours met from first sent</div><div class="small muted">${m72.fy} of ${m72.f} with a recorded value (historical)</div></div>
      <div class="kpi kpi-approver"><div class="kpi-n">${DB.findings.length}</div><div>Compliance findings (historical)</div><div class="small muted">on ${DB.findingsByApp.size} applications</div></div>
      <a class="kpi kpi-fix" href="#/attention"><div class="kpi-n">${flaggedSet.size} / ${all.length}</div><div>Applications flagged by the precheck</div><div class="small muted">at least one flag; opens the worklist</div></a>
    </div>
    ${statsAnswer("72 hours") || ""}
    ${slaEstimateCard()}
    ${statsAnswer("findings flags") || ""}
    <div class="bento">
      <section class="tile dark span-5"><h2 class="tile-title">Catch rate — retrospective</h2>
        <p class="tile-big">${caught} of ${fa.size}</p>
        <p class="muted">applications where Compliance recorded a finding are flagged by the rule-based precheck (${pct(caught, fa.size)}). It also flags <b>${extra}</b> sent applications with no recorded finding (some are policy routing, such as higher-risk sectors, which are not "findings").</p>
        <p class="muted small">Retrospective: the checks were designed with knowledge of this data, so this is not an independent accuracy rate. The precheck itself never reads the findings.</p>
        <a class="pill-link" href="#/evidence">Breakdown and live tests</a></section>
      <section class="tile span-7"><div class="tile-head"><h2 class="tile-title">By finding type (historical)</h2></div>
        <p class="tile-sub">Applications with that finding type, and how many the precheck flags.</p>
        ${R.bars([...byType.entries()].sort((a, b) => b[1].apps.size - a[1].apps.size).map(([t, x]) => ({ label: t, n: x.caught.size, of: x.apps.size, shown: `${x.caught.size} / ${x.apps.size}`, note: pct(x.caught.size, x.apps.size) })))}
        ${R.references([R.fileLink("H03", "finding_type"), R.fileLink("H02")])}</section>
    </div>
    ${docCatchCard()}
    <div class="card"><div class="card-title">Fairness check — aggregate only</div>
      <p class="muted small">Applications with submitted data (${withData.length}). "Account opened" is the historical outcome. Groups under ${MIN} are suppressed (an app setting, not a bank rule). Differences are observations for review, not causes. Attributes are never shown for one applicant.</p>
      <div class="fair-base">
        <span><b>${base.n}</b> applications</span>
        <span>Flag rate <b>${pct(base.flagged, base.n)}</b></span>
        <span>Account opened <b>${pct(base.opened, base.n)}</b></span>
        <span class="fair-key"><i class="fair-tick" aria-hidden="true"></i>The tick on each bar marks this overall rate</span>
      </div>
      <div class="fair-grid">${fair}</div>${R.references([R.fileLink("H04")])}</div>`;
}

// ---------- About: the header ----------
export function aboutHero() {
  return R.pageHero({
      eyebrow: "About · rule-based, no paid service",
      title: "About this app",
      lead: "What Nabat reads, what it never reads, and where its limits are. Ghaf Bank is a fictional teaching bank and every record is synthetic.",
      art: "papers",
      pills: `<span>16 source files</span><span>Same input, same answer</span><span>A person makes every decision</span>`,
    });
}

// ---------- Landing page (before sign-in) ----------
// Fixed words only: no case data is shown before sign-in. The sign-in card goes into .signin-slot in the hero's right
// column (.land-side), with the QR code that opens Nabat on a phone under it.
// Buttons scroll within the page (no #anchors, because the address's # is the app's router).
// Dunes at the foot of the landing hero: far ridges lit by the beams, a dark middle dune, and a front dune in the
// page colour so the hero flows into the page below. Decorative only.
const DUNE_RIDGES = [
  "M0 170C150 130 300 100 450 118c110 13 190 50 310 42 140-10 250-68 390-70 120-2 210 30 290 42",
  "M0 232c120-27 250-50 380-40 120 9 190 40 320 34 140-7 230-54 380-50 130 4 240 38 360 30",
  "M0 282c220-24 420-36 620-20 140 11 260 22 420 8 150-13 280-16 400-4",
];
const DUNE_SCENE = `<svg viewBox="0 0 1440 300" preserveAspectRatio="none">
  <defs><linearGradient id="dune-far" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9d3a6" stop-opacity=".2"/><stop offset="1" stop-color="#e9d3a6" stop-opacity=".03"/></linearGradient>
  <linearGradient id="dune-mid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d2a22"/><stop offset="1" stop-color="#0b120e"/></linearGradient>
  <linearGradient id="dune-rim" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#f1dfb6" stop-opacity=".05"/><stop offset=".55" stop-color="#f1dfb6" stop-opacity=".55"/><stop offset="1" stop-color="#f1dfb6" stop-opacity=".12"/></linearGradient></defs>
  <path d="${DUNE_RIDGES[0]}V300H0Z" fill="url(#dune-far)"/><path d="${DUNE_RIDGES[0]}" fill="none" stroke="url(#dune-rim)" stroke-width="1.2"/>
  <path d="${DUNE_RIDGES[1]}V300H0Z" fill="url(#dune-mid)"/><path d="${DUNE_RIDGES[1]}" fill="none" stroke="url(#dune-rim)" stroke-width="1.4"/>
  <path class="dune-front" d="${DUNE_RIDGES[2]}V300H0Z"/><path d="${DUNE_RIDGES[2]}" fill="none" stroke="url(#dune-rim)" stroke-width="1"/>
</svg>`;
export const landingHtml = () => `
  <header class="land-top">
    <div class="land-brand"><img src="${LOGO}" width="34" height="34" alt=""><b>Nabat</b><span>Ghaf Bank · onboarding precheck</span></div>
    <div class="land-links"><button type="button" data-scroll="land-checks">What it catches</button><button type="button" data-scroll="land-how">How it works</button><button type="button" data-scroll="land-limits">What it never does</button></div>
    <button type="button" class="btn primary" data-signin>Sign in</button>
  </header>
  <section class="land-hero" id="land-top">
    <canvas class="land-beams" aria-hidden="true"></canvas>
    <div class="land-copy">
      <p class="land-eyebrow">Internal tool for Ghaf Bank's onboarding team</p>
      <h1 class="land-title">Catch it <em>before</em> compliance.</h1>
      <p class="land-lead">Nabat prechecks every application file against Ghaf Bank's policy documents and shows what needs a person: the evidence, the rule and who acts next. People make every decision.</p>
      <div class="land-ctas"><button type="button" class="btn primary" data-signin>Sign in to start</button><button type="button" class="btn ghost" data-scroll="land-checks">See what it catches</button></div>
      <ul class="land-proof"><li><b>6</b><span>kinds of issue it looks for</span></li><li><b>16</b><span>source files, and nothing else</span></li><li><b>0</b><span>decisions made by Nabat</span></li></ul>
    </div>
    <div class="land-side">
      <div class="signin-slot"></div>
      <div class="land-qr"><svg viewBox="-4 -4 41 41" role="img" aria-label="QR code that opens Nabat on a phone"><rect x="-4" y="-4" width="41" height="41" rx="4.5"/><path d="${APP_QR}"/></svg>
        <p><b>On your phone?</b><span>Scan to open Nabat.</span><span class="land-qr-url">${APP_QR_URL.replace(/^https:\/\//, "").replace(/\/$/, "").split("/").map(part => `<i>${part}</i>`).join("<wbr>/")}</span></p></div>
    </div>
    <div class="land-dunes" aria-hidden="true">${DUNE_SCENE}</div>
  </section>

  <section class="land-sec" id="land-checks">
    <p class="land-kicker">What it catches</p>
    <h2 class="land-h">Six things to sort out before a file reaches Compliance.</h2>
    <p class="land-sub">Every finding shows the evidence as field and value, the rule with its document and page, and the person who acts next.</p>
    <div class="land-bento">
      <div class="tile c2" data-n="01"><span class="land-tag" style="--d:var(--c-inc-d)">Inconsistency</span><h3>Eligibility conflicts</h3><p>Country of incorporation, owner countries and industry, compared with the country and industry lists.</p></div>
      <div class="tile c2" data-n="02"><span class="land-tag" style="--d:var(--c-clr-d)">Clarification needed</span><h3>Inconsistent declarations</h3><p>The pre-application form beside the submitted application. A recorded difference to confirm, never an accusation.</p></div>
      <div class="tile pop c2" data-n="03"><span class="land-tag" style="--d:var(--pop-ink)">Payment arithmetic</span><p class="land-formula">count × average <span>≠</span> monthly</p><h3>Figures that don't add up</h3><p>Flagged only when the gap is bigger than rounding the average can explain.</p></div>
      <div class="tile c3" data-n="04"><span class="land-tag" style="--d:var(--c-mis-d)">Missing information</span><h3>Blank fields that apply</h3><p>An applicable question left empty in the form version the applicant used. A question that version never asked stays “Not checked”.</p></div>
      <div class="tile dark c3" data-n="05"><span class="land-tag" style="--d:var(--c-rev-d)">Human review required</span><div class="land-mini"><span>Higher-risk industry</span><span>Kuwait-incorporated</span><span>Group D connection</span></div><h3>Items that need senior approval</h3><p>Policy gives these to a compliance or senior compliance officer, so Nabat routes them to the approver lane.</p></div>
      <div class="tile c6" data-n="06"><span class="land-tag" style="--d:var(--c-inf-d)">Not checked</span><div class="land-mini"><span>Complete pages</span><span>Right document type</span><span>Signatures</span><span>Document contents</span><span>Ownership completeness</span></div><h3>Checks the files can't support</h3><p>The document pages aren't in the files, so these stay “Not checked”. Not checked is never a pass.</p></div>
    </div>
  </section>

  <section class="land-sec" id="land-how">
    <p class="land-kicker">How it works</p>
    <h2 class="land-h">A preliminary review in three steps.</h2>
    <p class="land-sub">The same rules give the same answer every time, and every answer links to the file it came from.</p>
    <div class="land-steps">
      <ol class="steps">
        <li><b>Open a file</b><span>Every application stands in a drawer, sorted by who acts next. Or type an application ID, or ask Nabat in plain words.</span></li>
        <li><b>Read the preliminary review</b><span>Each finding names what needs attention, the evidence, the rule and the next owner, with the checks it couldn't run listed too.</span></li>
        <li><b>A person decides</b><span>A service officer records a staff check and Compliance makes the final decision. Nabat prepares; it never decides.</span></li>
      </ol>
      <div class="example" aria-label="Example finding layout">
        <div class="example-top"><b>Preliminary review</b><span>Example layout · field names, not a real case</span></div>
        <div class="finding-x"><span class="badge b-inconsistency">Inconsistency</span><b>Declared monthly receipts don't add up</b>
          <div class="ev"><span class="evl">payments_received_per_month × average_payment_received_aed</span><span class="evv">≠ value_received_per_month_aed</span></div>
          <div class="rule">Rule: payment arithmetic, beyond rounding of the average</div><div class="next">Next: <b>confirm the figures</b> — relationship manager</div></div>
        <div class="finding-x"><span class="badge b-human_review_required">Human review required</span><b>An owner country is in Group D</b>
          <div class="ev"><span class="evl">owner_countries</span><span class="evv">a Group D country on the country list</span></div>
          <div class="rule">Rule: Eligibility and document policy, §2.2</div><div class="next">Next: <b>referral to Compliance</b> — compliance officer</div></div>
        <div class="example-foot">A flag means a person should look. There are no scores.</div>
      </div>
    </div>
  </section>

  <section class="land-band" id="land-limits">
    <h2 class="land-h">People decide.<br>Nabat prepares.</h2>
    <ul>
      <li>Never accepts or refuses an applicant</li>
      <li>Never clears a flag or marks a file complete</li>
      <li>Never sends a message to an applicant</li>
      <li class="yes">Shows the evidence, the rule and who acts next</li>
      <li class="yes">Says “Not checked” when the files can't tell</li>
    </ul>
  </section>
  <footer class="land-foot"><div class="land-brand"><img src="${LOGO}" width="28" height="28" alt=""><b>Nabat</b></div>
    <span>Internal tool for staff. Ghaf Bank is a fictional teaching bank and every record is synthetic.</span>
    <button type="button" class="btn primary" data-signin>Sign in</button></footer>`;

// The landing's light beams: wide bands of warm light across a night sky, drawn by a small WebGL shader written for
// Nabat. Pulses of light travel down each band, the bands drift slowly sideways and the glow breathes. The light is
// kept calmer behind the text on the left so it stays readable. It stops when the hero is off screen or the tab is
// hidden, draws one still frame for people who ask for reduced motion, and falls back to a still CSS picture without
// WebGL. The top bar turns light once it leaves the hero.
const BEAM_VERT = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
const BEAM_FRAG = `precision highp float;
uniform vec2 uR; uniform float uT; uniform vec4 uC;   // uC: the text block, in pixels (left, bottom, right, top)
float hash(vec2 p){ p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y); }
void main(){
  vec2 uv = (gl_FragCoord.xy - .5 * uR) / uR.y;
  const float A = .8;
  vec2 p = vec2(uv.x * cos(A) - uv.y * sin(A), uv.x * sin(A) + uv.y * cos(A));
  float x = p.x * 1.3 + .42 + uT * .012;
  float id = floor(x), f = fract(x);
  float s = hash(vec2(id, 3.7));
  float plane = pow(f, 1.6 + 1.4 * s);
  float crease = smoothstep(0., .01, f) * (1. - smoothstep(.99, 1., f));
  float along = p.y * (.8 + .5 * s) - uT * (.085 + .07 * s) + s * 9.;
  float wash = noise(vec2(along * 1.4, id * 2.3)) * .7 + noise(vec2(along * 3.4 - uT * .04, id * 5.1)) * .3;
  wash = smoothstep(.2, .95, wash);
  float sweep = fract(along * .38 + s * 3.);
  float pulse = smoothstep(0., .14, sweep) * (1. - smoothstep(.14, .55, sweep));
  float light = wash * (.72 + .55 * pulse) + .45 * pulse * pulse;
  light *= .86 + .14 * sin(uT * .45 + s * 6.28);
  float glow = smoothstep(1.35, .1, length(uv - vec2(.3, .28)));
  vec3 bg = vec3(.026, .043, .034);
  vec3 tint = vec3(.97, .9, .76);
  vec2 q = gl_FragCoord.xy;
  float dist = length(max(vec2(max(uC.x - q.x, q.x - uC.z), max(uC.y - q.y, q.y - uC.w)), 0.));
  float calm = mix(.3, 1., smoothstep(0., .14 * uR.y, dist));
  vec3 col = bg + tint * plane * crease * light * (.1 + .5 * glow) * calm + tint * .04 * glow;
  col += (hash(gl_FragCoord.xy + fract(uT * 7.) * 91.) - .5) * .05;
  gl_FragColor = vec4(col, 1.);
}`;
function lightBeams(canvas) {
  const hero = canvas.closest(".land-hero");
  const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
  const fail = () => hero?.classList.add("no-gl");
  if (!gl) return fail();
  const shader = (type, src) => { const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); return gl.getShaderParameter(sh, gl.COMPILE_STATUS) ? sh : null; };
  const vs = shader(gl.VERTEX_SHADER, BEAM_VERT), fs = shader(gl.FRAGMENT_SHADER, BEAM_FRAG);
  if (!vs || !fs) return fail();
  const prog = gl.createProgram();
  gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return fail();
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "a");
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const uR = gl.getUniformLocation(prog, "uR"), uT = gl.getUniformLocation(prog, "uT"), uC = gl.getUniformLocation(prog, "uC");
  const copy = hero?.querySelector(".land-copy");
  let boxDirty = true;
  if (copy && "ResizeObserver" in window) new ResizeObserver(() => { boxDirty = true; }).observe(copy);
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  try { localStorage.removeItem("nabat-landing-motion"); } catch {}   // the choice the old pause button kept
  let raf = 0, onScreen = true, shown = 0, last = 0;   // shown: seconds of motion so far, so a stop holds the picture
  const draw = now => {
    const scale = Math.min(window.devicePixelRatio || 1, 1.5) * 0.8;
    const w = Math.max(1, Math.round(canvas.clientWidth * scale)), h = Math.max(1, Math.round(canvas.clientHeight * scale));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); boxDirty = true; }
    gl.uniform2f(uR, w, h);
    if (boxDirty) {   // keep the light calm behind the heading and text, wherever the layout puts them
      boxDirty = false;
      const c = canvas.getBoundingClientRect(), r = copy ? copy.getBoundingClientRect() : { left: 0, right: 0, top: 0, bottom: 0 };
      const sx = w / (c.width || 1), sy = h / (c.height || 1);
      gl.uniform4f(uC, (r.left - c.left) * sx, h - (r.bottom - c.top) * sy, (r.right - c.left) * sx, h - (r.top - c.top) * sy);
    }
    gl.uniform1f(uT, still ? 14 : 14 + shown);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const loop = now => {
    raf = 0;
    if (!canvas.isConnected) return;
    if (last) shown += Math.min(now - last, 100) / 1000;
    last = now;
    draw(now);
    if (!still && onScreen && !document.hidden) raf = requestAnimationFrame(loop);
    else last = 0;
  };
  const kick = () => { if (!raf && canvas.isConnected) raf = requestAnimationFrame(loop); };
  if ("IntersectionObserver" in window) new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; if (onScreen) kick(); }).observe(canvas);
  document.addEventListener("visibilitychange", kick);
  window.addEventListener("resize", kick);
  kick();
  canvas.classList.add("is-on");
}
// Runs the landing page: the light beams, the top bar's colour and the page's own buttons
// ("What it catches" and the others scroll within the page; "Sign in" brings the sign-in card into view).
export function wireLanding(wrap) {
  if (!wrap) return;
  wrap.addEventListener("click", e => {
    const to = e.target.closest("[data-scroll]")?.dataset.scroll;
    if (to) return wrap.querySelector("#" + to)?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (e.target.closest("[data-signin]")) {
      const card = wrap.querySelector(".signin-card");
      card?.scrollIntoView({ behavior: "smooth", block: "center" });
      card?.querySelector("input")?.focus({ preventScroll: true });
    }
  });
  const hero = wrap.querySelector(".land-hero"), top = wrap.querySelector(".land-top");
  if (hero && top && "IntersectionObserver" in window) {
    new IntersectionObserver(([e]) => top.classList.toggle("on-light", !e.isIntersecting), { rootMargin: "0px 0px -95% 0px" }).observe(hero);
  }
  const canvas = wrap.querySelector(".land-beams");
  if (canvas) lightBeams(canvas);
}

// ---------- Authenticator app: the code step at sign-in ----------
// Shown in the sign-in card's place after the password (or after an emailed link), by the local app and the Lovable
// app alike, for someone who has turned on an authenticator app (on the Your account page): they type its current
// 6-digit code. getToken() returns the session's access token; onVerified(session) receives the sign-in service's new
// session once a code is right (null when no code is needed: no authenticator app, or the code already passed);
// onCancel() signs out and goes back to the sign-in screen. The Lovable app also passes url and key (the Cloud's
// address and publishable key), because this step runs before it connects to the engine.
const SIGNIN_FOOT = `<p class="signin-note">Internal tool for staff. Ghaf Bank is a fictional teaching bank and every record is synthetic.</p>`;
const CODE_FIELD = `<label>6-digit code<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required spellcheck="false"></label>
  <div class="signin-err" role="alert" hidden></div>`;
const CANCEL = `<p class="signin-links"><button type="button" class="linkbtn" data-cancel>Use a different account</button></p>`;

export async function showAuthenticator(slot, { getToken, email = "", url, key, onVerified, onCancel } = {}) {
  if (url && key) useCloud({ url, key });
  const card = body => `<form class="signin-card mfa-card" novalidate><img src="${LOGO}" width="56" height="56" alt="">${body}${SIGNIN_FOOT}</form>`;
  const wireCancel = () => slot.querySelector("[data-cancel]")?.addEventListener("click", () => onCancel?.());
  slot.innerHTML = card(`<div><h2>One more step</h2><p class="muted">Checking your account…</p></div>`);
  let step;
  try {
    step = await authenticatorStep(await getToken());
  } catch (e) {
    slot.innerHTML = card(`<div><h2>One more step</h2><p class="muted">Nabat couldn't finish signing you in.</p></div>
      <div class="signin-err" role="alert">${esc(e.message)}</div>${CANCEL.replace("Use a different account", "Back to sign in")}`);
    return wireCancel();
  }
  if (!step) return onVerified?.(null);
  const who = email ? ` (${esc(email)})` : "";
  slot.innerHTML = card(`<div><h2>Enter your code</h2><p class="muted">You've turned on an authenticator app. Open it and type the <span class="nb">6-digit</span> code it shows for Nabat${who}.</p></div>
      ${CODE_FIELD}<button type="submit" class="primary">Sign in</button>${CANCEL}
      <p class="signin-help">Lost your phone or changed apps? Ask the admin to reset your authenticator. You can then sign in with your password and turn it on again in Your account.</p>`);
  wireCancel();
  const form = slot.querySelector("form");
  form.code.focus({ preventScroll: true });
  wireCodeForm(form, async code => checkCode(await getToken(), step.factorId, code), session => onVerified?.(session));
}

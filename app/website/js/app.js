// Page routing and interaction.
import { DB, FILES, DOCS, REVIEWS, loadAll, serverStatus, saveReview, setReviewServer, serverLogin, serverLogout, pdfUrl, fileUrl } from "./data.js";
import { checkInBrowser, browserSession, clearBrowserSession, accountsSettings, account, checkAccount, signIn, signUp, sendPasswordReset,
  takeLinkFromAddress, setNewPassword, accessToken, signOutAccount, MIN_PASSWORD,
  reopenedAfterLeaving, endOldSavedSession, rememberSignIn, otherTabSignedIn } from "./auth.js";
import { renderAdmin, logCaseOpened } from "./accounts.js";
import { mountStaffCheck, latestCheck, OUTCOMES } from "./checks.js";
import { esc, pct, findIds } from "./util.js";
import { allPrechecks, precheckById, CATEGORY, LANES, ROLES, REF, SECTOR_MAP } from "./rules.js";
import { statsAnswer } from "./chat.js";
import { setWordingHelp, wordingHelp, reply, exactAnswer, connectHostedHelp } from "./ai.js";
import { searchPolicy } from "./search.js";
import * as R from "./render.js";
import { renderEvidence, docCatchCard, declinedCard } from "./evidence.js";
import { initAppearance } from "./theme.js";

const $ = s => document.querySelector(s);
const main = () => $("#main");
let SERVER = { ok: false };
let ACCOUNTS = false;   // staff accounts in Lovable Cloud (website/shared_reviews.json "accounts": true)
// Without the local server (the GitHub site), wording help uses the route in the published Lovable app, which holds
// the Gemini key on its server (LOVABLE_GUIDE_HOSTED.md, Step 10). Change this line if the app's address changes.
const LOVABLE_APP = "https://nabat-operations-compliance.hult-edu.lovable.app";
const chatLog = [];  // {who, html}

const INTRO = `Ask me about an application (for example <b>APN-0018</b>), a specific detail, the applications that need attention, or a policy question.
  I answer only from the files in the Ghaf_Agent folder and show where each answer comes from. A person makes every decision.`;
const GREETING = `<p>Hi, I'm <b>Nabat</b>, Ghaf Bank's precheck assistant for the onboarding team.</p><p>${INTRO}</p>`;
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
const AVATAR = `<img class="avatar" src="img/logo.svg" width="32" height="32" alt="Nabat">`;
const SEND_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`;

// ---------- Files (home) ----------
// The application files in drawers and the source files (render.js filesHome). The ask box hands the question to Ask Nabat.
function filesPage() {
  main().innerHTML = R.filesHome();
  // "+N / Show 40 more" adds the next files to the same drawer and moves to the first new one.
  main().querySelectorAll("[data-more]").forEach(btn => btn.addEventListener("click", () => {
    const rack = document.getElementById("rack-" + btn.dataset.more), end = btn.closest("li");
    const start = rack.querySelectorAll(":scope > li:not(.rack-end)").length;
    const next = R.drawerFiles(btn.dataset.more, start);
    end.insertAdjacentHTML("beforebegin", next.html);
    if (next.left > 0) btn.innerHTML = next.more; else end.remove();
    $("#drawer-live").textContent = next.said;
    const first = rack.children[start];
    if (!first) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    rack.scrollTo({ left: Math.max(0, first.offsetLeft - 30), behavior: reduce ? "auto" : "smooth" });
    first.querySelector("a")?.focus({ preventScroll: true });
  }));
  $("#heroask").addEventListener("submit", e => {
    e.preventDefault();
    const q = new FormData(e.currentTarget).get("q").trim();
    location.hash = "#/ask" + (q ? "?q=" + encodeURIComponent(q) : "");
  });
}

// ---------- Ask Nabat (chat) ----------
function chatPage(params = new URLSearchParams()) {
  main().innerHTML = `<div class="chat">
    <div class="chat-top" hidden><b>Ask Nabat</b><button type="button" class="btn" id="newchat">New conversation</button></div>
    <div class="chat-log" id="log" aria-live="polite"></div>
    <div class="composer" hidden>
      <form class="chat-input" id="chatform"><input id="q" autocomplete="off" placeholder="Ask about an application, a detail, the worklist or a policy" aria-label="Message"><button class="primary send" type="submit" aria-label="Send">${SEND_ICON}</button></form>
      <div class="composer-hint">Answers come only from the files in the Ghaf_Agent folder · ${wordingHelp().on ? `<span title="When Nabat doesn't recognise your wording, Gemini suggests which known question you mean.${wordingHelp().write ? " When Nabat has answered, Gemini may put its facts into a sentence, which Nabat checks against those facts." : ""} The answer always comes from the files.">Wording help: Gemini</span> · ` : ""}Press Enter to send</div>
    </div>
  </div>`;
  const log = $("#log"), chat = $(".chat"), composer = $(".composer"), top = $(".chat-top");
  // Empty conversation: the same dark hero as the other pages, with the ask box in it, then the suggestions as tiles.
  const tile = g => `<section class="tile ${g.tone}${g.wide ? " wide" : ""}"><h2 class="ask-kind">${ASK_ICONS[g.icon]}${esc(g.kind)}</h2>
    <div class="chips">${g.qs.map(c => `<button class="chip" type="button" data-q="${esc(c)}">${esc(c)}</button>`).join("")}</div></section>`;
  const hero = `<section class="hero ask-hero chat-hero">
      <div class="hero-copy">
        <p class="hero-eyebrow">Ask Nabat · answers only from the Ghaf_Agent files</p>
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
  const msg = (m, i) => m.who === "bot" ? `<div class="msg bot"${i == null ? "" : ` data-i="${i}"`}>${AVATAR}<div class="bubble">${m.html}</div></div>` : `<div class="msg user"><div class="bubble">${m.html}</div></div>`;
  const draw = () => {
    const any = chatLog.length > 0;
    chat.classList.toggle("has-msgs", any);
    composer.hidden = !any;
    top.hidden = !any;
    log.innerHTML = any ? msg({ who: "bot", html: GREETING }) + chatLog.map((m, i) => msg(m, i)).join("") : hero;
    const users = log.querySelectorAll(".msg.user");
    const last = users[users.length - 1];
    log.style.scrollBehavior = "auto";
    log.scrollTop = last ? log.scrollTop + last.getBoundingClientRect().top - log.getBoundingClientRect().top - 12 : 0;
    log.style.scrollBehavior = "";
    if (last && window.matchMedia("(max-width: 860px)").matches) last.scrollIntoView({ block: "start" });
  };
  // reply() answers from the rules at once. Only when they don't recognise the wording and wording help is on,
  // "later" brings the answer to the question Gemini matched (checked in ai.js), or the exact-words answer with a note.
  const ask = async q => {
    if (!q.trim()) return;
    let r;
    try { r = reply(q); } catch (e) { console.error(e); r = { html: `<p>Something went wrong while reading the files: ${esc(e.message)}</p>`, later: null }; }
    const bot = { who: "bot", html: r.html };
    chatLog.push({ who: "user", html: `<p>${esc(q)}</p>` }, bot);
    draw();
    if (!r.later) return;
    bot.html = await r.later;
    if (document.body.contains(log)) draw();
  };
  $("#chatform").addEventListener("submit", e => { e.preventDefault(); const q = $("#q").value; $("#q").value = ""; ask(q); $("#q").focus(); });
  log.addEventListener("submit", e => {
    if (e.target.id !== "askhero") return;
    e.preventDefault();
    const q = e.target.q.value;
    if (!q.trim()) return;
    ask(q); $("#q").focus({ preventScroll: true });
  });
  $("#newchat").addEventListener("click", () => { chatLog.length = 0; draw(); $("#askq")?.focus(); });
  log.addEventListener("click", e => {
    const b = e.target.closest(".chip"); if (b) { ask(b.dataset.q); $("#q").focus({ preventScroll: true }); return; }
    const x = e.target.closest("[data-exact]");
    const m = x && chatLog[Number(x.closest(".msg")?.dataset.i)];
    if (m) { m.html = exactAnswer(x.dataset.exact); draw(); }
  });
  draw();
  (chatLog.length ? $("#q") : $("#askq")).focus({ preventScroll: true });
  // A question handed over from the Files page (#/ask?q=…): asked once, then the address loses it so Back doesn't ask again.
  const handed = params.get("q");
  if (handed) { history.replaceState(null, "", "#/ask"); ask(handed); }
}

// ---------- Worklist ----------
function attentionPage(params) {
  const all = allPrechecks();
  const f = { lane: params.get("lane") || "", cat: params.get("cat") || "", owner: params.get("owner") || "", status: params.get("status") || "", check: params.get("check") || "", staff: params.get("staff") || "", names: params.get("names") === "1" };
  let list = all.filter(r => r.flagged);
  if (f.lane) list = list.filter(r => r.lanes.has(f.lane));
  if (f.cat) list = list.filter(r => r.items.some(i => i.category === f.cat));
  if (f.owner) list = list.filter(r => r.owners.includes(f.owner));
  if (f.status) list = list.filter(r => r.app.application_status === f.status);
  if (f.check) list = list.filter(r => r.items.some(i => i.code === f.check));
  const staffOf = r => latestCheck(r.app.application_id)?.outcome || "none";
  if (f.staff) list = list.filter(r => staffOf(r) === f.staff);
  const laneOrder = r => (r.lanes.has("fix") ? 0 : 1);
  const statusOrder = s => ({ Sent: 0, "Started, not sent": 1, "Not started": 2 }[s] ?? 3);
  list.sort((a, b) => laneOrder(a) - laneOrder(b) || statusOrder(a.app.application_status) - statusOrder(b.app.application_status) || a.app.application_id.localeCompare(b.app.application_id));
  const codes = new Map();
  for (const r of all) for (const i of r.items) if (["fix", "approver"].includes(CATEGORY[i.category].lane)) codes.set(i.code, (codes.get(i.code) || 0) + 1);
  const opt = (name, values, cur) => `<select name="${name}"><option value="">All</option>${values.map(([v, l]) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  const statuses = [...new Set(all.map(r => r.app.application_status))];
  const flagged = all.filter(r => r.flagged);
  const staffN = k => flagged.filter(r => staffOf(r) === k).length;
  const catN = k => flagged.filter(r => r.items.some(i => i.category === k)).length;
  const CAT_TONE = [["HUMAN_REVIEW_REQUIRED", "rev"], ["INCONSISTENCY", "inc"], ["MISSING_INFORMATION", "mis"], ["CLARIFICATION_NEEDED", "clr"]];
  main().innerHTML = `${R.pageHero({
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
    </div>
    <form class="filters" id="wf">
      <label>Lane ${opt("lane", Object.entries(LANES), f.lane)}</label>
      <label>Category ${opt("cat", Object.entries(CATEGORY).filter(([k]) => !["INFO", "NOT_CHECKED"].includes(k)).map(([k, v]) => [k, v.label]), f.cat)}</label>
      <label>Next owner ${opt("owner", ROLES.map(r => [r, r]), f.owner)}</label>
      <label>Status (export) ${opt("status", statuses.map(s => [s, s]), f.status)}</label>
      <label>Check ${opt("check", [...codes.entries()].sort((a, b) => b[1] - a[1]).map(([c, n]) => [c, `${c} (${n})`]), f.check)}</label>
      <label>Staff check ${opt("staff", [["none", "Not checked yet"], ["ready", OUTCOMES.ready.short], ["clarify", OUTCOMES.clarify.short]], f.staff)}</label>
      <label class="chk"><input type="checkbox" name="names" value="1" ${f.names ? "checked" : ""}> Show legal names</label>
    </form>
    <p class="count-line"><b>${list.length}</b> application${list.length === 1 ? "" : "s"} shown. Sorted by lane, then status (sent first). No scores: a flag means a person should look.</p>
    ${R.worklistTable(list, { limit: 400, showNames: f.names })}
    ${R.references([R.fileLink("H02"), R.fileLink("P01"), R.fileLink("C01"), R.fileLink("C02"), R.refLink(REF.d07_2_2), R.refLink(REF.d07_2_3), R.refLink(REF.d07_2_4), R.refLink(REF.d07_7)])}`;
  $("#wf").addEventListener("change", e => {
    const fd = new FormData(e.currentTarget);
    const p = new URLSearchParams([...fd.entries()].filter(([, v]) => v));
    location.hash = "#/attention" + (p.toString() ? "?" + p : "");
  });
}

// ---------- Case ----------
function casePage(id, focusReview) {
  const app = DB.appsById.get(id);
  if (!app) {
    const only = DB.preforms.has(id) || DB.applicants.has(id) ? R.applicantOnly(id) : null;
    const apps = DB.appsByApplicant.get(id);
    if (apps?.length) { location.hash = `#/case/${apps[0].application_id}`; return; }
    main().innerHTML = only || `<p>I couldn't find <b>${esc(id)}</b> in ${R.fileLink("H02")} or ${R.fileLink("P01")}.</p>`;
    if (only && ACCOUNTS) logCaseOpened(id, "case page");
    return;
  }
  main().innerHTML = R.caseDashboard(app, { tab: focusReview ? "reviews" : "findings", canWrite: REVIEWS.canWrite });
  mountStaffCheck(document.getElementById("staff-check-slot"), id, {
    onSaved: (saved, outcome) => { casePage(id); toast(`Staff check saved: ${OUTCOMES[outcome].short}${saved?.review_id ? ` (review ${saved.review_id})` : ""}`); },
  });
  wireCaseDash(main().querySelector(".case-dash"));
  if (ACCOUNTS) logCaseOpened(id, "case page");
  if (focusReview) document.querySelector(".case-tabs")?.scrollIntoView({ block: "start" });
}

// The case dashboard's tabs (no hash change: the hash is the router), the "Open all" toggle and the hero shortcuts.
function wireCaseDash(dash) {
  if (!dash) return;
  const tabs = [...dash.querySelectorAll('.case-tabs [role="tab"]')];
  const bar = dash.querySelector(".case-tabs");
  const select = (key, focus) => {
    for (const t of tabs) {
      const on = t.dataset.tab === key;
      t.setAttribute("aria-selected", on);
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
      if (on && focus) t.focus();
    }
  };
  dash.addEventListener("click", e => {
    const exp = e.target.closest("[data-expand]");
    if (exp) {
      const open = exp.getAttribute("aria-pressed") !== "true";
      exp.closest(".case-panel").querySelectorAll("details.frow").forEach(d => (d.open = open));
      exp.setAttribute("aria-pressed", open);
      exp.textContent = open ? "Close all" : "Open all";
      return;
    }
    const b = e.target.closest("[data-tab]");
    if (!b) return;
    select(b.dataset.tab, false);
    if (b.getAttribute("role") === "tab") return;
    // A hero stat or button: bring the tabs into view, and for "Record a review" put the cursor in the form.
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const target = b.dataset.focus === "review" ? dash.querySelector("#panel-reviews .review-form") || dash.querySelector("#reviews") : bar;
    target?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    if (b.dataset.focus === "review") dash.querySelector("#panel-reviews .review-form :is(input, select, textarea)")?.focus({ preventScroll: true });
  });
  bar.addEventListener("keydown", e => {
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next == null) return;
    e.preventDefault();
    select(tabs[(next + tabs.length) % tabs.length].dataset.tab, true);
  });
}

async function onReviewSubmit(form) {
  const err = form.querySelector(".form-err");
  const fd = new FormData(form);
  const review = {
    application_id: form.dataset.app, applicant_id: form.dataset.applicant,
    ...(ACCOUNTS && account()
      ? { reviewer_name: account().full_name, reviewer_role: account().job_role }       // Lovable Cloud records these from the staff list
      : { reviewer_name: (fd.get("reviewer_name") || "").trim(), reviewer_role: fd.get("reviewer_role") }),
    review_status: fd.get("review_status"), next_owner: fd.get("next_owner") || "",
    related_checks: fd.getAll("related_checks").join("; "), note: (fd.get("note") || "").trim(), next_action: (fd.get("next_action") || "").trim(),
  };
  const problems = reviewProblems(review);
  if (problems.length) { err.hidden = false; err.textContent = problems.join(" "); return; }
  err.hidden = true;
  const btn = form.querySelector("button[type=submit]");
  btn.disabled = true; btn.textContent = "Saving…";
  try {
    const saved = await saveReview(review);
    casePage(review.application_id, true);
    toast(`Review ${saved.review_id} saved to ${REVIEWS.where}`);
  } catch (e) {
    err.hidden = false; err.textContent = e.message;
    btn.disabled = false; btn.textContent = "Save review";
  }
}

// The same checks as validate() in server.py and the shared table's own rules, so a problem shows before saving.
const REVIEW_STATUSES = ["Open — action needed", "Waiting for applicant", "Handed to next owner", "Resolved — no further action"];
function reviewProblems(r) {
  const p = [];
  const app = DB.appsById.get(r.application_id);
  if (!app) p.push(`Application ${r.application_id || "(blank)"} is not in Data/applications.csv.`);
  else if (app.applicant_id !== r.applicant_id) p.push("The applicant ID does not match this application in Data/applications.csv.");
  if (r.reviewer_name.length < 2) p.push("Enter your name.");
  else if (r.reviewer_name.length > 80) p.push("Your name must be at most 80 characters.");
  if (!ROLES.includes(r.reviewer_role)) p.push("Choose a valid reviewer role.");
  if (!REVIEW_STATUSES.includes(r.review_status)) p.push("Choose a valid review status.");
  if (r.next_owner && !ROLES.includes(r.next_owner)) p.push("Choose a valid next owner.");
  if (r.review_status === "Handed to next owner" && !r.next_owner) p.push("Choose the next owner when handing over.");
  if (r.note.length < 5) p.push("Write a review note (at least 5 characters).");
  else if (r.note.length > 4000) p.push("The review note must be at most 4000 characters.");
  if (r.next_action.length > 300) p.push("The next action must be at most 300 characters.");
  if (r.related_checks.length > 600) p.push("Tick fewer checks (at most 600 characters in all).");
  return p;
}

// ---------- Reviews / handover ----------
function reviewsPage(params) {
  const role = params.get("role") || "";
  const latest = [...DB.reviewsByApp.values()].map(l => l[0]);
  const open = latest.filter(r => r.review_status !== "Resolved — no further action");
  const mine = role ? open.filter(r => r.next_owner === role) : open;
  const byOwner = ROLES.map(r => [r, open.filter(x => x.next_owner === r).length]);
  main().innerHTML = `${R.pageHero({
      eyebrow: "Reviews and handover · recorded by staff",
      title: "Reviews and handover",
      lead: `${REVIEWS.store === "shared"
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
    </div>
    <form class="filters" id="rf"><label>My role <select name="role"><option value="">All roles</option>${ROLES.map(r => `<option ${r === role ? "selected" : ""}>${esc(r)}</option>`).join("")}</select></label></form>
    <h2>Waiting${role ? ` for ${esc(role)}` : ""} (${mine.length})</h2>
    ${mine.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Application</th><th>Next owner</th><th>Status</th><th>Next action</th><th>Latest note</th><th>From</th><th>Recorded</th></tr></thead><tbody>
      ${mine.map(r => `<tr><td>${R.caseLink(r.application_id)}</td><td><b>${esc(r.next_owner || "—")}</b></td><td>${esc(r.review_status)}</td><td>${esc(r.next_action)}</td><td class="pre">${esc(r.note)}</td><td>${esc(r.reviewer_name)}<div class="small muted">${esc(r.reviewer_role)}${r.reviewer_email ? ` · ${esc(r.reviewer_email)}` : ""}</div></td><td>${esc(r.recorded_at)}</td></tr>`).join("")}</tbody></table></div>`
      : `<div class="card muted">Nothing waiting.</div>`}
    <h2>All reviews (${DB.reviews.length})</h2>
    ${DB.reviews.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Review</th><th>Application</th><th>Reviewer</th><th>Status</th><th>Note</th><th>Next owner</th><th>Recorded</th></tr></thead><tbody>
      ${[...DB.reviews].sort((a, b) => b.recorded_at.localeCompare(a.recorded_at)).map(r => `<tr><td>${esc(r.review_id)}</td><td>${R.caseLink(r.application_id)}</td><td>${esc(r.reviewer_name)}<div class="small muted">${esc(r.reviewer_role)}${r.reviewer_email ? ` · ${esc(r.reviewer_email)}` : ""}</div></td><td>${esc(r.review_status)}</td><td class="pre">${esc(r.note)}</td><td>${esc(r.next_owner || "—")}</td><td>${esc(r.recorded_at)}</td></tr>`).join("")}</tbody></table></div>`
      : `<div class="card muted">No reviews recorded yet. Open a case and use “Record a review”.</div>`}`;
  $("#rf").addEventListener("change", e => { const v = new FormData(e.currentTarget).get("role"); location.hash = "#/reviews" + (v ? "?role=" + encodeURIComponent(v) : ""); });
}

// ---------- Policies ----------
function policiesPage(params) {
  const q = params.get("q") || "";
  const hits = q ? searchPolicy(q, 8) : [];
  const SEARCH = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>`;
  main().innerHTML = `${R.pageHero({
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
  $("#pf").addEventListener("submit", e => { e.preventDefault(); location.hash = "#/policies?q=" + encodeURIComponent(new FormData(e.currentTarget).get("q")); });
}

// ---------- Metrics ----------
function metricsPage() {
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
  const attrs = ["form_language", "company_age_band", "size_band", "owner_residence"];
  const fair = attrs.map(a => {
    const g = new Map();
    for (const r of withData) {
      const v = DB.attributes.get(r.app.applicant_id)?.[a] || "(blank)";
      const x = g.get(v) || { n: 0, flagged: 0, opened: 0 };
      x.n++; if (r.flagged) x.flagged++; if (r.app.outcome === "Account opened") x.opened++;
      g.set(v, x);
    }
    return `<div class="fair-item"><h3>${esc(a)}</h3><table class="t small"><thead><tr><th>Group</th><th>Applications</th><th>Flag rate</th><th>Account opened rate (historical)</th></tr></thead><tbody>
      ${[...g.entries()].sort().map(([v, x]) => x.n < MIN ? `<tr><td>${esc(v)}</td><td colspan="3" class="muted">fewer than ${MIN} applications — suppressed</td></tr>` : `<tr><td>${esc(v)}</td><td class="num">${x.n}</td><td class="num">${pct(x.flagged, x.n)}</td><td class="num">${pct(x.opened, x.n)}</td></tr>`).join("")}</tbody></table></div>`;
  }).join("");
  main().innerHTML = `${R.pageHero({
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
    ${statsAnswer("how many applications 72 hours findings flags") || ""}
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
      <p class="muted small">Applications with submitted data (${withData.length}). Groups under ${MIN} are suppressed (an app setting, not a bank rule). Differences are observations for review, not causes. Attributes are never shown for one applicant.</p>
      <div class="fair-grid">${fair}</div>${R.references([R.fileLink("H04")])}</div>`;
}

// ---------- Tests and evidence (the page itself is in evidence.js, shared with the Lovable app) ----------
function evidencePage() {
  renderEvidence(main());
}

// ---------- About ----------
function aboutPage() {
  main().innerHTML = `${R.pageHero({
      eyebrow: "About · rule-based, no paid service",
      title: "About this app",
      lead: "What Nabat reads, what it never reads, and where its limits are. Ghaf Bank is a fictional teaching bank and every record is synthetic.",
      art: "papers",
      pills: `<span>16 source files</span><span>Same input, same answer</span><span>A person makes every decision</span>`,
    })}
    <div class="card"><p>Nabat is a rule-based precheck assistant for Ghaf Bank's onboarding team: “Catch it before compliance.” It uses <b>no AI model and no paid service</b>.
    Every answer is built from the files below; policy answers are word-for-word passages from the PDFs. Ghaf Bank is a fictional teaching bank and all records are synthetic.</p>
    <table class="t"><thead><tr><th>ID</th><th>File</th><th>Rows</th><th>Used for</th></tr></thead><tbody>
    ${[["P01", "Pre-application answers; precheck inputs"], ["H02", "Application values; precheck inputs; historical status"], ["H01", "Applicant summary and funnel stage"], ["H03", "Historical compliance findings (display and catch rate only)"], ["H04", "Aggregate fairness check only"], ["H05", "Document register: dates, language, readability and the name on each document are precheck inputs; the service officer's result is shown as history only"], ["H06", "Further document requests (display and the document catch rate only)"], ["C01", "Country groups"], ["C02", "Industry status"]].map(([k, u]) => `<tr><td>${k}</td><td>${R.fileLink(k)}</td><td class="num">${DB.counts[k]}</td><td>${esc(u)}</td></tr>`).join("")}
    <tr><td>R01</td><td>${R.fileLink("R01")}</td><td class="num">${DB.reviews.length}</td><td>Staff reviews (${REVIEWS.store === "shared" ? "shared Lovable Cloud table" : "written by this app"})</td></tr>
    <tr><td>D01–D08</td><td>Docs/*.pdf → website/data/policy_pages.json</td><td class="num">${DB.policy.length} passages</td><td>Policy answers and rule references</td></tr></tbody></table>
    <h3>Limits</h3><ul>
      <li>The document register records each document's dates, language, readability and name, so those rules are checked. The pages themselves are not in the files: complete pages, the right document type, signatures and what each document says stay “Not checked”.</li>
      <li>The sector mapping (form labels → industry list) is the app's interpretation and should be confirmed by staff.</li>
      <li>The exports are static: status is “as exported”, not live.</li>
      <li>Wording help: ${wordingHelp().on ? `on (Gemini, ${esc(wordingHelp().model)}). Only when Nabat doesn't recognise a question's wording, ${wordingHelp().via === "hosted" ? "the Lovable app's server (which holds the key)" : "the local server"} sends <b>the question alone</b> to Google, and Gemini picks which of Nabat's own question types it is. The chat shows “Read as …” and the answer still comes from the files.${wordingHelp().write ? ` When the rules have answered, Gemini may also put the answer's facts into a sentence (shown as “Written by Gemini from the facts below”). It is sent the question and those facts only: IDs, categories, numbers and dates, never a name, a contact detail, a licence number or free text. Nabat checks every ID, number, date, country and listed value in the sentence against the facts and blocks decision words; if anything doesn't match, the sentence isn't shown.` : ""} On Google's free tier, what is sent may be used to improve Google's products.` : "off. Locally it needs a Gemini key (python3 website/server.py --set-gemini-key); on the GitHub site, the wording-help route in the published Lovable app."}</li>
      ${REVIEWS.store === "shared"
        ? (ACCOUNTS
          ? `<li>Reviews are kept in the shared Lovable Cloud table, so saving them needs an internet connection. Only signed-in staff on the admin's staff list can read or add them: the table's own rules check every request, whichever app sends it. Each review records the person's name, role and email from the staff list. The data files themselves (CSV and PDF) stay public at their direct addresses on the GitHub site.</li>`
          : `<li>Reviews are kept in the shared Lovable Cloud table, so saving them needs an internet connection. Anyone who has the app's address can read and add reviews: the sign-in page is a front door, not a lock on the table.</li>`)
        : `<li>Review saving needs the local server (Start Nabat.command on a Mac, Start Nabat.bat on Windows). Static hosting can show reviews but not save them. Reviews are saved on this computer; Sync with GitHub.command shares them with colleagues.</li>`}</ul>
    <p>Reviews: <b>${esc(reviewState().long)}</b></p></div>
    ${declinedCard()}`;
}

// ---------- Router ----------
// A new page opens at the top with a short fade. When only the filters change (same page, new ?query), the page
// keeps its scroll position and the control staff just used keeps the focus, so the list updates in place.
let lastPage = null;
function route() {
  const [path, qs] = location.hash.replace(/^#/, "").split("?");
  const seg = (path || "/").split("/").filter(Boolean);
  const page = seg.slice(0, 2).join("/");
  const same = page === lastPage;
  lastPage = page;
  const a = document.activeElement, form = a?.closest?.("form[id]");
  const keep = same ? { y: window.scrollY, focus: a?.name && form ? `#${form.id} [name="${a.name}"]` : null } : null;
  main().classList.toggle("in-place", !!keep);   // no entrance animations when the page only updates
  showPage(seg, new URLSearchParams(qs || ""), !keep);
  if (keep) {
    window.scrollTo({ top: keep.y, behavior: "instant" });
    if (keep.focus) document.querySelector(keep.focus)?.focus({ preventScroll: true });
  }
}
function showPage(seg, params, fresh) {
  document.querySelectorAll("nav a").forEach(a => {
    const on = a.getAttribute("href") === "#/" + (seg[0] || "");
    a.classList.toggle("active", on);
    if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  document.body.dataset.page = seg[0] || "files";
  if (fresh) {
    window.scrollTo(0, 0);
    const m = main(); m.style.animation = "none"; void m.offsetWidth; m.style.animation = "";
  }
  if (!seg.length) return filesPage();
  if (seg[0] === "ask") return chatPage(params);
  if (seg[0] === "attention") return attentionPage(params);
  if (seg[0] === "case" && seg[1]) return casePage(decodeURIComponent(seg[1]).toUpperCase(), seg[2] === "review");
  if (seg[0] === "reviews") return reviewsPage(params);
  if (seg[0] === "policies") return policiesPage(params);
  if (seg[0] === "metrics") return metricsPage();
  if (seg[0] === "evidence") return evidencePage();
  if (seg[0] === "about") return aboutPage();
  if (seg[0] === "admin") return renderAdmin(main());
  main().innerHTML = `<p>Page not found. <a href="#/">Back to Files</a></p>`;
}

function toast(msg, kind = "ok") {
  const t = $("#toast"); t.textContent = msg; t.className = "toast " + kind; t.hidden = false;
  clearTimeout(t._h); t._h = setTimeout(() => (t.hidden = true), 4000);
}

document.addEventListener("submit", e => {
  if (e.target.matches("form.review-form")) { e.preventDefault(); onReviewSubmit(e.target); }
});

// Top bar: open a case by ID (exact IDs only, never a name match)
$("#jump").addEventListener("submit", e => {
  e.preventDefault();
  const input = $("#jumpq");
  const ids = findIds(input.value);
  const id = ids.apps[0] || ids.applicants[0];
  if (!id) { toast("Type an application ID (APN-0018) or applicant ID (AP-0042).", "warn"); return; }
  input.value = "";
  input.blur();
  location.hash = `#/case/${id}`;
});
$(".skip").addEventListener("click", e => { e.preventDefault(); main().focus(); });

// ---------- Landing page (before sign-in) ----------
// Fixed words only: no case data is shown before sign-in. The sign-in form sits in the hero; buttons scroll within the page
// (no #anchors, because the address's # is the app's router).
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
const LANDING = () => `
  <header class="land-top">
    <div class="land-brand"><img src="img/logo.svg" width="34" height="34" alt=""><b>Nabat</b><span>Ghaf Bank · onboarding precheck</span></div>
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
    <div class="signin-slot"></div>
    <div class="land-dunes" aria-hidden="true">${DUNE_SCENE}</div>
    <button class="land-motion" type="button" hidden aria-pressed="false" aria-label="Pause the moving light" title="Pause the moving light">
      <svg class="i-pause" viewBox="0 0 16 16" aria-hidden="true"><rect x="4" y="3" width="2.6" height="10" rx="1"/><rect x="9.4" y="3" width="2.6" height="10" rx="1"/></svg>
      <svg class="i-play" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2v9.6c0 .5.6.8 1 .5l7-4.8c.4-.3.4-.8 0-1L6 2.7c-.4-.3-1 0-1 .5z"/></svg>
    </button>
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
  <footer class="land-foot"><div class="land-brand"><img src="img/logo.svg" width="28" height="28" alt=""><b>Nabat</b></div>
    <span>Internal tool for staff. Ghaf Bank is a fictional teaching bank and every record is synthetic.</span>
    <button type="button" class="btn primary" data-signin>Sign in</button></footer>`;
const SPARK_ICON = `<svg viewBox="0 0 24 24"><path d="M12 0c.6 6.4 5 11.4 12 12-7 .6-11.4 5.6-12 12-.6-6.4-5-11.4-12-12 7-.6 11.4-5.6 12-12Z"/></svg>`;

// The landing page, built once; each sign-in screen goes into its slot.
function landingSlot() {
  document.body.classList.add("signed-out");
  let wrap = document.querySelector(".signin.landing");
  if (!wrap) {
    document.querySelector(".signin")?.remove();
    wrap = document.createElement("div");
    wrap.className = "signin landing";
    wrap.innerHTML = LANDING();
    document.body.appendChild(wrap);
    landingMotion(wrap);
    wrap.addEventListener("click", e => {
      const to = e.target.closest("[data-scroll]")?.dataset.scroll;
      if (to) return document.getElementById(to)?.scrollIntoView({ behavior: "smooth", block: "start" });
      if (e.target.closest("[data-signin]")) {
        const card = wrap.querySelector(".signin-card");
        card?.scrollIntoView({ behavior: "smooth", block: "center" });
        card?.querySelector("input")?.focus({ preventScroll: true });
      }
    });
  }
  return wrap.querySelector(".signin-slot");
}

// The landing's light beams: wide bands of warm light across a night sky, drawn by a small WebGL shader written for
// Nabat. Pulses of light travel down each band, the bands drift slowly sideways and the glow breathes. The light is
// kept calmer behind the text on the left so it stays readable. It pauses when the hero is off screen, the tab is
// hidden or staff press the pause button (remembered on this computer), draws one still frame for people who ask for
// reduced motion, and falls back to a still CSS picture without WebGL. The top bar turns light once it leaves the hero.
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
  const KEY = "nabat-landing-motion";
  let paused = false;
  try { paused = localStorage.getItem(KEY) === "paused"; } catch {}
  let raf = 0, onScreen = true, shown = 0, last = 0;   // shown: seconds of motion so far, so a pause holds the picture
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
    if (last && !paused) shown += Math.min(now - last, 100) / 1000;
    last = now;
    draw(now);
    if (!still && !paused && onScreen && !document.hidden) raf = requestAnimationFrame(loop);
    else last = 0;
  };
  const kick = () => { if (!raf && canvas.isConnected) raf = requestAnimationFrame(loop); };
  if ("IntersectionObserver" in window) new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; if (onScreen) kick(); }).observe(canvas);
  document.addEventListener("visibilitychange", kick);
  window.addEventListener("resize", kick);
  const btn = hero?.querySelector(".land-motion");
  if (btn && !still) {
    const label = () => {
      const text = paused ? "Play the moving light" : "Pause the moving light";
      btn.setAttribute("aria-pressed", String(paused)); btn.setAttribute("aria-label", text); btn.title = text;
      btn.classList.toggle("is-paused", paused);
    };
    btn.hidden = false; label();
    btn.addEventListener("click", () => {
      paused = !paused; label();
      try { paused ? localStorage.setItem(KEY, "paused") : localStorage.removeItem(KEY); } catch {}
      kick();
    });
  }
  kick();
  canvas.classList.add("is-on");
}
function landingMotion(wrap) {
  const hero = wrap.querySelector(".land-hero"), top = wrap.querySelector(".land-top");
  if (hero && top && "IntersectionObserver" in window) {
    new IntersectionObserver(([e]) => top.classList.toggle("on-light", !e.isIntersecting), { rootMargin: "0px 0px -95% 0px" }).observe(hero);
  }
  const canvas = wrap.querySelector(".land-beams");
  if (canvas) lightBeams(canvas);
}

// ---------- Sign-in ----------
// With the local server, the server checks the password and refuses every data file until sign-in.
// Without a server (GitHub Pages), the browser checks it against auth.json (a front door only).
function showSignIn(opts = {}) {
  if (ACCOUNTS) return showAccountSignIn(opts);
  const wrap = landingSlot();
  wrap.innerHTML = `<form class="signin-card" novalidate>
      <img src="img/logo.svg" width="56" height="56" alt="">
      <div><h2>Sign in to Nabat</h2><p class="muted">Ghaf Bank's precheck assistant for the onboarding team.</p></div>
      <label>Username<input name="username" autocomplete="username" required autocapitalize="none" spellcheck="false"></label>
      <label>Password<input name="password" type="password" autocomplete="current-password" required></label>
      <div class="signin-err" role="alert" hidden></div>
      <button type="submit" class="primary">Sign in</button>
      <p class="signin-note">Internal tool for staff. Ghaf Bank is a fictional teaching bank and every record is synthetic.</p>
    </form>`;
  const form = wrap.querySelector("form"), err = wrap.querySelector(".signin-err"), btn = form.querySelector("button[type=submit]");
  form.username.focus({ preventScroll: true });
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const username = form.username.value.trim(), password = form.password.value;
    if (!username || !password) { err.hidden = false; err.textContent = "Enter your username and password."; return; }
    err.hidden = true; btn.disabled = true; btn.textContent = "Signing in…";
    try {
      const user = SERVER.ok ? await serverLogin(username, password) : await checkInBrowser(username, password);
      if (SERVER.ok) rememberSignIn(user);               // the server's sign-in lasts only as long as this tab's
      document.querySelector(".signin")?.remove();
      document.body.classList.remove("signed-out");
      await openApp(user);
    } catch (ex) {
      err.hidden = false; err.textContent = ex.message;
      btn.disabled = false; btn.textContent = "Sign in";
      form.password.select();
    }
  });
}

// ---------- Sign-in with staff accounts (Lovable Cloud) ----------
// Everyone signs in with their own work email. Only emails the admin has put on the staff list can create an account.
const SIGNIN_TOP = `<img src="img/logo.svg" width="56" height="56" alt="">
  <div><h2>Sign in to Nabat</h2><p class="muted">Ghaf Bank's precheck assistant for the onboarding team.</p></div>`;
const SIGNIN_NOTE = `<p class="signin-note">Internal tool for staff. Ghaf Bank is a fictional teaching bank and every record is synthetic.</p>`;
const SCREENS = {
  signin: () => `<label>Work email<input name="email" type="email" autocomplete="username" required autocapitalize="none" spellcheck="false"></label>
    <label>Password<input name="password" type="password" autocomplete="current-password" required></label>
    <div class="signin-err" role="alert" hidden></div>
    <button type="submit" class="primary">Sign in</button>
    <p class="signin-links"><button type="button" class="linkbtn" data-go="signup">Create your account</button><button type="button" class="linkbtn" data-go="reset">Forgot your password?</button></p>`,
  signup: () => `<p class="signin-help">Use the work email the admin added to Nabat's staff list. Lovable Cloud will email you a link to confirm it.</p>
    <label>Work email<input name="email" type="email" autocomplete="username" required autocapitalize="none" spellcheck="false"></label>
    <label>Choose a password<input name="password" type="password" autocomplete="new-password" required minlength="${MIN_PASSWORD}"></label>
    <label>Type it again<input name="password2" type="password" autocomplete="new-password" required></label>
    <div class="signin-err" role="alert" hidden></div>
    <button type="submit" class="primary">Create account</button>
    <p class="signin-links"><button type="button" class="linkbtn" data-go="signin">Back to sign in</button></p>`,
  reset: () => `<p class="signin-help">Enter your work email. If it has an account, Lovable Cloud emails you a link to choose a new password.</p>
    <label>Work email<input name="email" type="email" autocomplete="username" required autocapitalize="none" spellcheck="false"></label>
    <div class="signin-err" role="alert" hidden></div>
    <button type="submit" class="primary">Send the link</button>
    <p class="signin-links"><button type="button" class="linkbtn" data-go="signin">Back to sign in</button></p>`,
  newpw: () => `<p class="signin-help">Choose a new password for your Nabat account.</p>
    <label>New password<input name="password" type="password" autocomplete="new-password" required minlength="${MIN_PASSWORD}"></label>
    <label>Type it again<input name="password2" type="password" autocomplete="new-password" required></label>
    <div class="signin-err" role="alert" hidden></div>
    <button type="submit" class="primary">Save the new password</button>`,
};
const BUSY = { signin: "Signing in…", signup: "Creating…", reset: "Sending…", newpw: "Saving…" };

function showAccountSignIn({ mode = "signin", notice = "", ok = "" } = {}) {
  const wrap = landingSlot();
  wrap.innerHTML = `<form class="signin-card" novalidate data-mode="${mode}">${SIGNIN_TOP}
    ${ok ? `<div class="signin-ok" role="status">${esc(ok)}</div>` : ""}${notice ? `<div class="signin-err" role="alert">${esc(notice)}</div>` : ""}
    ${SCREENS[mode]()}${SIGNIN_NOTE}</form>`;
  const form = wrap.querySelector("form"), err = form.querySelector(".signin-err[hidden]"), btn = form.querySelector("button[type=submit]");
  (form.email || form.password).focus({ preventScroll: true });
  form.addEventListener("click", e => {
    const go = e.target.closest("[data-go]")?.dataset.go;
    if (go) showAccountSignIn({ mode: go });
  });
  const fail = m => { err.hidden = false; err.textContent = m; btn.disabled = false; btn.textContent = btn.dataset.label; };
  btn.dataset.label = btn.textContent;
  form.addEventListener("submit", async e => {
    e.preventDefault();
    form.querySelectorAll(".signin-ok, .signin-err").forEach(x => { if (x !== err) x.remove(); });   // earlier messages
    const email = form.email?.value.trim() || "", password = form.password?.value || "", password2 = form.password2?.value;
    if (form.email && !email) return fail("Enter your work email.");
    if (form.password && !password) return fail("Enter a password.");
    if (password2 !== undefined && password !== password2) return fail("The two passwords don't match.");
    err.hidden = true; btn.disabled = true; btn.textContent = BUSY[mode];
    try {
      if (mode === "signin") return await enterApp(await signIn(email, password));
      if (mode === "signup") {
        const r = await signUp(email, password);
        if (r.signedIn) return await enterApp(r.signedIn);
        return showAccountSignIn({ ok: `Almost done: open the link Lovable Cloud sent to ${email} to confirm your email, then sign in here. If it isn't in your inbox, look in spam.` });
      }
      if (mode === "reset") {
        await sendPasswordReset(email);
        return showAccountSignIn({ ok: `If ${email} has a Nabat account, a link to choose a new password is on its way. It works once and expires after a while.` });
      }
      if (mode === "newpw") {
        await setNewPassword(password);
        return await enterApp(account(), "Your new password is saved.");
      }
    } catch (ex) {
      fail(ex.message);
      if (form.password) form.password.select();
    }
  });
}

// Signed in to Lovable Cloud: with the local server, the server checks the same session before it serves any data.
async function enterApp(me, message = "") {
  if (SERVER.ok) {
    try { await serverLogin(null, null, await accessToken()); }
    catch (e) { await signOutAccount(); return showAccountSignIn({ notice: e.message }); }
  }
  document.querySelector(".signin")?.remove();
  document.body.classList.remove("signed-out");
  await openApp(me);
  if (message) toast(message);
}

$("#signout").addEventListener("click", async () => {
  if (SERVER.ok) await serverLogout();
  if (ACCOUNTS) await signOutAccount();
  clearBrowserSession();
  location.hash = "";
  location.reload();
});

(async function start() {
  window.__nabatStarted = true;  // stops the "how to start" notice in index.html
  const reopened = reopenedAfterLeaving();                 // back after Nabat was closed: sign in again
  initAppearance();
  try {
    SERVER = await serverStatus();
    ACCOUNTS = !!(await accountsSettings());
    if (ACCOUNTS) return await startWithAccounts(reopened);
    if (reopened) clearBrowserSession();
    let user = SERVER.ok ? (SERVER.signedIn ? SERVER.user : null) : browserSession();
    if (user && SERVER.ok && !browserSession()) {           // signed in at the server, but not in this tab
      if (!(await otherTabSignedIn())) await serverLogout();
      user = null;
    }
    if (!user) return showSignIn();
    await openApp(user);
  } catch (e) {
    $("#loading").innerHTML = `<b>Couldn't start Nabat.</b> ${esc(e.message)}`;
  }
})();

// Each tab has its own sign-in, which ends when the tab is closed (auth.js keeps it in sessionStorage).
async function startWithAccounts(reopened) {
  if (reopened) await signOutAccount(null, "local");       // Nabat was closed and this tab brought back: end its sign-in
  endOldSavedSession();                                     // a sign-in an earlier version kept after closing (best effort)
  const link = await takeLinkFromAddress();                // back from an emailed link (confirm email, new password)
  // The server's sign-in ends too, unless another open Nabat tab is still signed in (they share it).
  if (!account() && SERVER.ok && SERVER.signedIn && !(await otherTabSignedIn())) await serverLogout();
  if (link?.error) return showAccountSignIn({ notice: link.error });
  if (link?.type === "recovery") return showAccountSignIn({ mode: "newpw" });
  if (!account()) return showAccountSignIn();
  let me;
  try { me = await checkAccount(); }                      // still on the staff list? (name, role or admin may have changed)
  catch (e) { return showAccountSignIn({ notice: e.message }); }
  if (SERVER.ok && SERVER.user !== me.email) {
    try { await serverLogin(null, null, await accessToken()); }
    catch (e) { await signOutAccount(); return showAccountSignIn({ notice: e.message }); }
  }
  await openApp(me, link ? "Your email is confirmed. Welcome to Nabat." : "");
}

// What the sidebar and About page say about saving reviews.
function reviewState() {
  if (REVIEWS.store === "shared") {
    return REVIEWS.canWrite
      ? { short: "Reviews: shared, saving on", long: "shared Lovable Cloud table — reviews can be saved and every Nabat app sees them" }
      : { short: "Reviews: shared table unreachable", long: `shared Lovable Cloud table — ${REVIEWS.error}` };
  }
  if (REVIEWS.canWrite) return { short: "Reviews: saving on", long: "saved on this computer in Reviews/application_reviews.csv" };
  if (SERVER.ok) return { short: "Reviews: read-only", long: "the local server is running, but the Reviews folder is not writable" };
  return { short: "Reviews: read-only", long: "no review server and no shared table — reviews can be read but not saved" };
}

async function openApp(user, message = "") {
  const status = $("#loading");
  const me = typeof user === "object" && user ? user : null;      // staff account, or the old shared username
  $("#who-name").textContent = me ? me.full_name : user;
  $("#who-name").title = me ? `${me.email} · ${me.job_role}${me.is_admin ? " · admin" : ""}` : "";
  $("#who").hidden = false;
  $("#nav-admin").hidden = !me?.is_admin;
  R.setReviewer(me);
  try {
    setReviewServer(SERVER);
    setWordingHelp(SERVER.ok ? SERVER.wordingHelp : null);
    await loadAll(m => (status.textContent = m + "…"));
    allPrechecks();
    if (!SERVER.ok) await connectHostedHelp({ url: LOVABLE_APP });
    const rs = reviewState();
    $("#server").textContent = rs.short;
    $("#server").className = "server " + (REVIEWS.canWrite ? "on" : "off");
    $("#server").title = rs.long;
    status.remove();
    window.addEventListener("hashchange", route);
    lastPage = null;   // the first page after sign-in always opens at the top
    route();
    if (message) toast(message);
  } catch (e) {
    status.innerHTML = `<b>Couldn't load the data.</b> ${esc(e.message)}<br>Open the site through the local server (Start Nabat.command on a Mac, Start Nabat.bat on Windows), not by double-clicking index.html.`;
  }
}

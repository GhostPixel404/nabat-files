// Page routing and interaction.
import { DB, FILES, REVIEWS, loadAll, serverStatus, saveReview, setReviewServer, serverLogin, serverLogout, fileUrl } from "./data.js";
import { checkInBrowser, browserSession, clearBrowserSession, accountsSettings, account, checkAccount, signIn, signUp, sendPasswordReset,
  takeLinkFromAddress, setNewPassword, accessToken, signOutAccount, MIN_PASSWORD,
  reopenedAfterLeaving, endOldSavedSession, rememberSignIn, otherTabSignedIn, pendingSignIn, useVerifiedSession, demoLogin } from "./auth.js";
import { renderAdmin, renderAccount, logCaseOpened } from "./accounts.js";
import { mountStaffCheck, latestCheck, OUTCOMES } from "./checks.js";
import { esc, findIds } from "./util.js";
import { allPrechecks, precheckById, CATEGORY, LANES, ROLES, REF, SECTOR_MAP } from "./rules.js";
import { setWordingHelp, wordingHelp, reply, exactAnswer, connectHostedHelp, hasJob } from "./ai.js";
import * as R from "./render.js";
import * as P from "./pages.js";   // landing, Ask welcome, page headers, Policy library and Metrics (shared with Lovable)
import { INTRO, SEND_ICON } from "./pages.js";
import { renderEvidence, declinedCard } from "./evidence.js";
import { initAppearance, initSideToggle } from "./theme.js";
import { initJump } from "./jump.js";

const $ = s => document.querySelector(s);
const main = () => $("#main");
let SERVER = { ok: false };
let ACCOUNTS = false;   // staff accounts in Lovable Cloud (website/shared_reviews.json "accounts": true)
// Without the local server (the GitHub site), wording help uses the route in the published Lovable app, which holds
// the Gemini key on its server (LOVABLE_GUIDE_HOSTED.md, Step 10). Change this line if the app's address changes.
const LOVABLE_APP = "https://nabat-operations-compliance.hult-edu.lovable.app";
const chatLog = [];  // {who, html}

const GREETING = `<p>Hi, I'm <b>Nabat</b>, Ghaf Bank's precheck assistant for the onboarding team.</p><p>${INTRO}</p>`;
const AVATAR = `<img class="avatar" src="img/logo.svg" width="32" height="32" alt="Nabat">`;

// ---------- Files (home) ----------
// The application files in drawers and the source files (render.js filesHome). The ask box hands the question to Ask Nabat.
function filesPage() {
  main().innerHTML = R.filesHome();
  R.wireFilesHome(main());   // the ask box, and "Show 40 more" in each drawer (shared with the Lovable app)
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
  const hero = P.askHero();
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
  main().innerHTML = `${P.attentionTop()}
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
  R.wireCaseDash(main().querySelector(".case-dash"));   // tabs and header shortcuts (shared with the Lovable app)
  if (ACCOUNTS) logCaseOpened(id, "case page");
  if (focusReview) document.querySelector(".case-tabs")?.scrollIntoView({ block: "start" });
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
  main().innerHTML = `${P.reviewsTop({ role, shared: REVIEWS.store === "shared" })}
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
  main().innerHTML = P.policiesPage(q);
  $("#pf").addEventListener("submit", e => { e.preventDefault(); location.hash = "#/policies?q=" + encodeURIComponent(new FormData(e.currentTarget).get("q")); });
}

// ---------- Metrics ----------
function metricsPage() {
  main().innerHTML = P.metricsPage();
}

// ---------- Tests and evidence (the page itself is in evidence.js, shared with the Lovable app) ----------
function evidencePage() {
  renderEvidence(main());
}

// ---------- About ----------
function aboutPage() {
  main().innerHTML = `${P.aboutHero()}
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
      <li>Wording help: ${wordingHelp().on ? `on (Gemini, ${esc(wordingHelp().model)}). Only when Nabat doesn't recognise a question's wording, ${wordingHelp().via === "hosted" ? "the Lovable app's server (which holds the key)" : "the local server"} sends <b>the question alone</b> to Google, and Gemini picks which of Nabat's own question types it is. The chat shows “Read as …” and the answer still comes from the files.${wordingHelp().write ? ` When the rules have answered, Gemini may also put the answer's facts into a sentence (shown as “Written by Gemini from the facts below”). It is sent the question and those facts only: IDs, categories, numbers and dates, never a name, a contact detail, a licence number or free text. Nabat checks every ID, number, date, country and listed value in the sentence against the facts and blocks decision words; if anything doesn't match, the sentence isn't shown.` : ""}${hasJob("plan") ? ` Several questions in one, or “the second one” after a list: Gemini splits the question into Nabat's own question types, and only IDs from the question or the last answer are allowed.` : ""}${hasJob("policy") ? ` Policy questions: Gemini is sent the passages Nabat's search found and answers in sentences that each quote a passage; Nabat checks every quote word for word and every number, country and decision word against it.` : ""}${hasJob("brief") ? ` Case brief (case page): Gemini is sent the precheck items' titles, categories and owners, never evidence values.` : ""}${hasJob("draft") ? ` Applicant drafts: Gemini words the items the applicant can act on, in English or Arabic, with placeholders for every name; Nabat checks it, fills the name in on screen and adds its own last paragraph. Every draft is unsent: staff review and send it.` : ""}${hasJob("describe") ? ` Second look (case page): Gemini is sent the company's business description, its declared sectors and countries, and the industry list, and may only point at words in the description; Nabat checks each quote and writes every sentence shown, as a suggestion that isn't counted in the worklist or the metrics. The description is the one piece of free text sent.` : ""} On Google's free tier, what is sent may be used to improve Google's products.` : "off. Locally it needs a Gemini key (python3 website/server.py --set-gemini-key); on the GitHub site, the wording-help route in the published Lovable app."}</li>
      ${REVIEWS.store === "shared"
        ? (ACCOUNTS
          ? `<li>Reviews are kept in the shared Lovable Cloud table, so saving them needs an internet connection. Only signed-in staff on the admin's staff list can read or add them: the table's own rules check every request, whichever app sends it. Each review records the person's name, role and email from the staff list. Each person can also turn on an authenticator app on their Your account page: Nabat then asks for a 6-digit code from their phone after the password, and the table rules refuse that account a password-only sign-in. If someone loses their phone, the admin can reset their authenticator on the Admin page. The data files themselves (CSV and PDF) stay public at their direct addresses on the GitHub site.</li>`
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
  if (seg[0] === "account") return renderAccount(main(), { toast });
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
// The page itself is in pages.js (shared with the Lovable app). Fixed words only: no case data is shown before sign-in.

// The landing page, built once; each sign-in screen goes into its slot.
function landingSlot() {
  document.body.classList.add("signed-out");
  let wrap = document.querySelector(".signin.landing");
  if (!wrap) {
    document.querySelector(".signin")?.remove();
    wrap = document.createElement("div");
    wrap.className = "signin landing";
    wrap.innerHTML = P.landingHtml();
    document.body.appendChild(wrap);
    P.wireLanding(wrap);   // beams, pause button, top bar and the page's buttons (shared with the Lovable app)
  }
  return wrap.querySelector(".signin-slot");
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
  if (mode === "signin") offerDemo(form);
  form.addEventListener("submit", async e => {
    e.preventDefault();
    form.querySelectorAll(".signin-ok, .signin-err").forEach(x => { if (x !== err) x.remove(); });   // earlier messages
    const email = form.email?.value.trim() || "", password = form.password?.value || "", password2 = form.password2?.value;
    if (form.email && !email) return fail("Enter your work email.");
    if (form.password && !password) return fail("Enter a password.");
    if (password2 !== undefined && password !== password2) return fail("The two passwords don't match.");
    err.hidden = true; btn.disabled = true; btn.textContent = BUSY[mode];
    try {
      if (mode === "signin") { await signIn(email, password); return await finishSignIn(); }
      if (mode === "signup") {
        const r = await signUp(email, password);
        if (r.signedIn) return await finishSignIn();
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

// Demo day (the GitHub site only): a button that types the shared guest account's email and password into the form
// and signs in, the same way a person would. It appears only when the site has a filled-in demo_login.json (auth.js).
async function offerDemo(form) {
  const d = await demoLogin();
  if (!d || !form.isConnected || form.querySelector(".signin-demo")) return;
  const box = document.createElement("div");
  box.className = "signin-demo";
  box.innerHTML = `<p class="signin-or"><span>or</span></p>
    <button type="button" class="btn signin-demo-btn">Sign in as demo guest</button>
    <p class="signin-help">Fills in the shared demo account for you. Staff checks saved with it can be seen by everyone using Nabat.</p>`;
  form.querySelector(".signin-links").after(box);
  const go = box.querySelector("button");
  go.addEventListener("click", async () => {
    if (go.disabled) return;
    go.disabled = true;
    const quick = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const type = async (input, text) => {
      input.focus({ preventScroll: true });
      if (quick) { input.value = text; return; }
      input.value = "";
      for (const ch of text) { input.value += ch; await new Promise(r => setTimeout(r, 24)); }
    };
    form.querySelectorAll(".signin-ok, .signin-err:not([hidden])").forEach(x => (x.hidden = true));
    await type(form.email, d.email);
    await type(form.password, d.password);
    go.disabled = false;
    form.requestSubmit();
  });
}

// After the password (or an emailed link): the authenticator code, set up the first time (pages.js showAuthenticator,
// shared with the Lovable app). Only then is the person signed in; "then" replaces going into the app (a new password).
async function finishSignIn({ message = "", then } = {}) {
  const done = () => (then ? then() : enterApp(account(), message));
  if (account()) return done();
  await P.showAuthenticator(landingSlot(), {
    getToken: accessToken,
    email: pendingSignIn() || "",
    onVerified: async session => { await useVerifiedSession(session); return done(); },
    onCancel: async () => { await signOutAccount(null, "local"); showAccountSignIn(); },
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
  initSideToggle();
  initJump();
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
  if (link?.type === "recovery") return finishSignIn({ then: () => showAccountSignIn({ mode: "newpw" }) });
  if (link) return finishSignIn({ message: "Your email is confirmed. Welcome to Nabat." });
  if (!account()) return pendingSignIn() ? finishSignIn() : showAccountSignIn();   // a refresh during the code step resumes it
  let me;
  try { me = await checkAccount(); }                      // still on the staff list? (name, role or admin may have changed)
  catch (e) { return showAccountSignIn({ notice: e.message }); }
  if (SERVER.ok && SERVER.user !== me.email) {
    try { await serverLogin(null, null, await accessToken()); }
    catch (e) { await signOutAccount(); return showAccountSignIn({ notice: e.message }); }
  }
  await openApp(me);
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
  $("#nav-account").hidden = !me;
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

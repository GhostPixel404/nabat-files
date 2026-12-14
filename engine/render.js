// Nabat engine: copied from the local Nabat website by Lovable/build_upload_folder.py and served from GitHub Pages.
// The Lovable app loads it at startup. Do not edit it here: rebuild and publish again.
// HTML builders. Every value from a file goes through esc().
import { DB, FILES, DOCS, pdfUrl, fileUrl } from "./data.js";
import { esc, show, aed, fmtNum, num } from "./util.js";
import { CATEGORY, LANES, precheckById, precheck, allPrechecks, DOC_RULES, REF } from "./rules.js";
import { CONCEPTS, GROUPS } from "./fields.js";
import { checkCell, staffCheckBox, latestCheck, OUTCOMES } from "./checks.js";

export const refLink = r => r.doc
  ? `<a href="${esc(pdfUrl(r.doc, r.page))}" target="_blank" rel="noopener">${esc(r.label)}, p. ${esc(r.page)}</a>`
  : `<span class="muted">${esc(r.label)}</span>`;
export const fileLink = (key, extra = "") => `<a href="${esc(fileUrl(FILES[key].path))}" target="_blank" rel="noopener">${esc(FILES[key].label || FILES[key].path.split("/").pop())}</a>${extra ? ` <span class="muted">${esc(extra)}</span>` : ""}`;
export const badge = cat => `<span class="badge b-${cat.toLowerCase()}">${esc(CATEGORY[cat]?.label || cat)}</span>`;
export const caseLink = id => `<a href="#/case/${esc(id)}">${esc(id)}</a>`;

export function references(list) {
  const uniq = [...new Map(list.filter(Boolean).map(x => [x, x])).values()];
  return uniq.length ? `<div class="refs"><b>References:</b> ${uniq.join(" · ")}</div>` : "";
}

// ---------- Case header ----------
export function caseHeader(app, { onPage = false } = {}) {
  const pre = DB.preforms.get(app.applicant_id);
  const name = app.legal_name || pre?.q2_1_legal_name || "(no legal name recorded)";
  return `<div class="case-head">
    <div><div class="eyebrow">Application</div><div class="case-title">${esc(name)}</div>
    <div class="meta"><span class="pill mono">${esc(app.application_id)}</span><span class="pill">Applicant <b class="mono">${esc(app.applicant_id)}</b></span><span class="pill">Form ${esc(pre?.form_version || "—")}</span><span class="pill">Status in export: <b>${esc(app.application_status || "—")}</b></span></div></div>
    ${onPage ? `<a class="btn" href="#/case/${esc(app.application_id)}/review">Record a review</a>` : `<a class="btn" href="#/case/${esc(app.application_id)}">Open case page</a>`}</div>`;
}

// ---------- Precheck card ----------
export function precheckCard(res, { compact = false } = {}) {
  const p = res.profile;
  const lanes = ["approver", "fix"];
  const flags = res.items.filter(i => ["fix", "approver"].includes(CATEGORY[i.category].lane));
  const info = res.items.filter(i => i.category === "INFO");
  const nc = res.items.filter(i => i.category === "NOT_CHECKED");
  const item = i => `<li class="finding">${badge(i.category)} <b>${esc(i.title)}</b>
      <div class="ev">${i.evidence.map(e => `<div><span class="evl">${esc(e.label)}</span> = <span class="evv">${esc(e.value)}</span></div>`).join("")}</div>
      <div class="rule">Rule: ${i.refs.map(refLink).join(" · ")}</div>
      <div class="next">Next: ${esc(i.next)} — <b>${esc(i.owner)}</b></div></li>`;
  const laneBlock = l => {
    const list = flags.filter(i => CATEGORY[i.category].lane === l);
    return list.length ? `<h4>${esc(LANES[l])} (${list.length})</h4><ul class="findings">${list.map(item).join("")}</ul>` : "";
  };
  const srcNote = p ? (p.src === "H02" ? "Checked against the application (applications.csv) and the pre-application form." : "Application not sent yet: checked against the pre-application form answers only.") : "";
  const nOf = l => flags.filter(i => CATEGORY[i.category].lane === l).length;
  const sum = `<div class="pc-sum">${nOf("approver") ? `<span class="lane lane-approver">${nOf("approver")} · ${esc(LANES.approver)}</span>` : ""}${nOf("fix") ? `<span class="lane lane-fix">${nOf("fix")} · ${esc(LANES.fix)}</span>` : ""}${flags.length ? "" : `<span class="lane lane-ok">No discrepancy found in the checks performed</span>`}${nc.length ? `<span class="lane">${nc.length} · Not checked</span>` : ""}</div>`;
  return `<div class="card precheck">
    <div class="card-title">Preliminary review — rule-based, a human makes every decision</div>
    <div class="muted small">${esc(srcNote)} The precheck never reads outcomes, status or Compliance findings.</div>
    ${sum}
    ${flags.length ? lanes.map(laneBlock).join("") : `<p><b>No discrepancy found in the checks performed.</b> See "Not checked" below.</p>`}
    ${info.length ? `<h4>Information</h4><ul class="findings">${info.map(item).join("")}</ul>` : ""}
    ${nc.length ? `<details ${compact ? "" : "open"}><summary>Not checked (${nc.length})</summary><ul class="findings">${nc.map(item).join("")}</ul></details>` : ""}
    ${res.owners.length ? `<div class="owner">Next owner(s): <b>${res.owners.map(esc).join(", ")}</b></div>` : ""}
  </div>`;
}

// ---------- Documents in the register ----------
const DOC_FLAG_WORDS = {
  DOC_UNREADABLE: "Unreadable", DOC_EXPIRED: "Expired or under 30 days left", DOC_TOO_OLD: "Issued too long ago",
  DOC_ADDRESS_OLD: "Too old if a utility bill", DOC_ISSUE_BLANK: "Issue date blank", DOC_LANGUAGE: "No certified translation",
  DOC_NAME: "Name differs from the application", DOC_NAME_PREFORM: "Name differs from the pre-form", DOC_TYPE_UNKNOWN: "Type not in the policy",
};
export function documentsBlock(app, res, { open = false } = {}) {
  if (!DB.documents) return `<div class="card"><div class="card-title">Documents</div><p>${esc(FILES.H05.problem || "The document register isn't loaded.")} No document rule was checked.</p></div>`;
  const docs = DB.docsByApp.get(app.application_id) || [];
  if (!docs.length) return "";
  const flags = new Map();
  for (const i of res.items) for (const id of i.docs || []) flags.set(id, [...(flags.get(id) || []), i]);
  const reqs = DB.docRequests ? DB.docRequestsByApp.get(app.application_id) || [] : [];
  const nFlagged = docs.filter(d => flags.has(d.document_id)).length;
  const row = d => {
    const f = flags.get(d.document_id) || [];
    const officer = d.check_result ? `${esc(d.check_result)}${d.reason_not_accepted ? `: ${esc(d.reason_not_accepted)}` : ""}` : "—";
    const date = (label, v) => `<div><span class="muted">${label}</span> ${esc(v || "—")}</div>`;
    return `<tr${f.length ? ' class="diffrow"' : ""}><td><span class="mono">${esc(d.document_id)}</span><div>${esc(DOC_RULES[d.document_code]?.short || d.document_type)}${d.person_name ? ' <span class="muted small">(identity document)</span>' : ""}</div></td>
      <td>${f.length ? f.map(i => `${badge(i.category)} <span class="small">${esc(DOC_FLAG_WORDS[i.code] || i.title)}</span>`).join("<br>") : '<span class="muted small">No issue found</span>'}</td>
      <td class="small doc-dates">${date("Sent", (d.sent_at || "").slice(0, 10))}${date("Issued", d.issue_date)}${date("Expires", d.expiry_date)}</td>
      <td class="small"><div>${esc(d.language || "—")}</div>${d.certified_translation ? `<div><span class="muted">Certified translation</span> ${esc(d.certified_translation)}</div>` : ""}<div><span class="muted">Readable</span> ${esc(d.readable || "—")}</div></td>
      <td class="small">${officer}</td></tr>`;
  };
  return `<div class="card" id="documents"><div class="card-title">Documents in the register (${docs.length})</div>
    <div class="muted small">${nFlagged ? `${nFlagged} document${nFlagged === 1 ? "" : "s"} flagged by the precheck.` : "No document flagged by the precheck."} Identity documents show the type only, not the person's name. The service officer's result is the historical record, shown for reference: the precheck is computed without it.</div>
    <details ${open || nFlagged ? "open" : ""}><summary>Show the documents</summary><div class="doc-table-wrap"><table class="t small"><thead><tr><th>Document</th><th>Precheck</th><th>Dates</th><th>Language</th><th>Service officer's result (historical)</th></tr></thead>
    <tbody>${docs.map(row).join("")}</tbody></table></div></details>
    ${reqs.length ? `<p class="small">The historical record shows <b>${reqs.length}</b> further document request${reqs.length === 1 ? "" : "s"}: ${reqs.map(q => `${esc(q.document_id)} (${esc(q.reason)}, round ${esc(q.round)}${q.answered === "Yes" ? ", answered" : ", not answered"})`).join("; ")}.</p>` : `<p class="small">The historical record shows no further document requests for ${esc(app.application_id)}.</p>`}
    ${references([fileLink("H05", `application_id ${app.application_id}`), reqs.length ? fileLink("H06", `application_id ${app.application_id}`) : "", refLink(REF.d07_3), refLink(REF.d07_3_p3)])}</div>`;
}

// ---------- Compliance findings (historical) ----------
export function findingsBlock(app) {
  const list = DB.findingsByApp.get(app.application_id) || [];
  const body = list.length
    ? `<div class="t-scroll"><table class="t"><thead><tr><th>Finding</th><th>Type</th><th>What was found</th><th>Why it matters</th><th>Raised → resolved</th><th>Days added</th><th>Outcome</th></tr></thead><tbody>
      ${list.map(f => `<tr><td>${esc(f.finding_id)}</td><td>${esc(f.finding_type)}</td><td>${esc(f.what_was_found)}</td><td>${esc(f.why_it_matters)}</td><td>${esc(f.raised_at)} → ${esc(f.resolved_at || "open")}</td><td>${esc(f.working_days_added)}</td><td>${esc(f.outcome)}</td></tr>`).join("")}</tbody></table></div>`
    : `<p>The historical record shows <b>no compliance findings</b> for ${esc(app.application_id)}.</p>`;
  return `<div class="card"><div class="card-title">Compliance findings — historical record</div>
    <div class="muted small">What Compliance recorded. Shown for reference; the precheck is computed without it.</div>${body}
    ${references([fileLink("H03", `application_id ${app.application_id}`)])}</div>`;
}

// ---------- Reviews ----------
// Lovable: the reviews card without its form or button; the React review form goes underneath.
export function reviewsSummary(app) {
  const list = DB.reviewsByApp.get(app.application_id) || [];
  const latest = list[0];
  const rows = list.map(r => `<tr><td>${esc(r.recorded_at)}</td><td>${esc(r.reviewer_name)}<div class="muted small">${esc(r.reviewer_role)}${r.reviewer_email ? ` · ${esc(r.reviewer_email)}` : ""}</div></td><td>${esc(r.review_status)}</td><td class="pre">${esc(r.note)}</td><td>${esc(r.related_checks || "—")}</td><td><b>${esc(r.next_owner || "—")}</b><div class="small">${esc(r.next_action || "")}</div></td></tr>`).join("");
  return `<div class="card-title">Staff reviews</div>
    ${latest ? `<div class="handover">Current handover: <b>${esc(latest.next_owner || "—")}</b> · ${esc(latest.review_status)} · ${esc(latest.next_action || "")} <span class="muted small">(from ${esc(latest.reviewer_name)}, ${esc(latest.recorded_at)})</span></div>` : `<p class="muted">${FILES.R01.problem ? "The reviews couldn't be loaded." : "No reviews recorded yet."}</p>`}
    ${list.length ? `<table class="t"><thead><tr><th>Recorded</th><th>Reviewer</th><th>Status</th><th>Note</th><th>Checks</th><th>Next owner / action</th></tr></thead><tbody>${rows}</tbody></table>` : ""}`;
}
export const reviewsRefs = app => references([fileLink("R01", `application_id ${app.application_id}`)]);
export function reviewsBlock(app, { withForm = false, canWrite = false } = {}) {
  return `<div class="card" id="reviews">${reviewsSummary(app)}
    ${withForm ? reviewForm(app, canWrite) : `<a class="btn" href="#/case/${esc(app.application_id)}/review">Record a review</a>`}
    ${reviewsRefs(app)}</div>`;
}

// Lovable: what the React review form offers (same lists as reviewForm below).
export const REVIEW_STATUSES = ["Open — action needed", "Waiting for applicant", "Handed to next owner", "Resolved — no further action"];
export function reviewChecks(app) {
  const res = precheckById(app.application_id) || precheck(app);
  return [...new Set(res.items.filter(i => i.category !== "NOT_CHECKED").map(i => i.code))];
}

// With staff accounts, the signed-in person (set by the app): reviews are saved under their name, role and email.
let REVIEWER = null;
export function setReviewer(me) { REVIEWER = me && me.email ? { email: me.email, full_name: me.full_name, job_role: me.job_role } : null; }
export function reviewer() { return REVIEWER; }

export function reviewForm(app, canWrite) {
  const res = precheckById(app.application_id) || precheck(app);
  const checks = [...new Set(res.items.filter(i => !["NOT_CHECKED"].includes(i.category)).map(i => i.code))];
  const roles = ["Service officer", "Relationship manager", "Compliance officer", "Senior compliance officer", "Onboarding operations team leader"];
  const statuses = ["Open — action needed", "Waiting for applicant", "Handed to next owner", "Resolved — no further action"];
  if (!canWrite && FILES.R01.problem) return `<div class="notice">${esc(FILES.R01.problem)}</div>`;
  if (!canWrite) return `<div class="notice">Recording reviews needs the local server. Start it with <b>Start Nabat.command</b> (Mac) or <b>Start Nabat.bat</b> (Windows) in the website folder, then reload. (On static hosting such as GitHub Pages, reviews can be read but not written.)</div>`;
  return `<form class="review-form" data-app="${esc(app.application_id)}" data-applicant="${esc(app.applicant_id)}">
    <div class="card-title">Record a review</div>
    <div class="muted small">Reviews are added to ${esc(FILES.R01.savedTo || "Reviews/application_reviews.csv")}. Earlier reviews are never changed or deleted; to correct one, add a new review.</div>
    ${REVIEWER ? `<p class="saving-as">Saving as <b>${esc(REVIEWER.full_name)}</b>, ${esc(REVIEWER.job_role)} <span class="muted">(${esc(REVIEWER.email)})</span>. Lovable Cloud records these from the staff list.</p>` : ""}
    <div class="grid2">
      ${REVIEWER ? "" : `<label>Your name<input name="reviewer_name" required minlength="2" maxlength="80" autocomplete="name"></label>
      <label>Your role<select name="reviewer_role" required>${roles.map(r => `<option>${esc(r)}</option>`).join("")}</select></label>`}
      <label>Review status<select name="review_status" required>${statuses.map(s => `<option>${esc(s)}</option>`).join("")}</select></label>
      <label>Next owner<select name="next_owner"><option value="">— none —</option>${roles.map(r => `<option>${esc(r)}</option>`).join("")}</select></label>
    </div>
    ${checks.length ? `<fieldset><legend>Which checks does this review cover?</legend>${checks.map(c => `<label class="chk"><input type="checkbox" name="related_checks" value="${esc(c)}"> ${esc(c)}</label>`).join("")}</fieldset>` : ""}
    <label>Review note<textarea name="note" required minlength="5" maxlength="4000" rows="4" placeholder="What you checked, what you found, what the applicant said"></textarea></label>
    <label>Next action<input name="next_action" maxlength="300" placeholder="Ask the applicant to confirm monthly volumes"></label>
    <div class="form-err" hidden></div>
    <button type="submit" class="primary">Save review</button>
  </form>`;
}

// ---------- Field tables ----------
function val(c, row, col) {
  if (!col || !row) return null;
  const v = row[col];
  if (c.money && v && !isNaN(Number(v))) return aed(Number(v));
  return v;
}
export function fieldsTable(app, concepts, { title = "Requested details" } = {}) {
  const pre = DB.preforms.get(app.applicant_id), h01 = DB.applicants.get(app.applicant_id);
  const rows = concepts.map(c => {
    const vp = val(c, pre, c.pre), va = val(c, app, c.app), vh = val(c, h01, c.h01);
    const cells = [];
    const diff = c.pre && c.app && pre?.[c.pre] && app[c.app] && String(pre[c.pre]).trim().toLowerCase() !== String(app[c.app]).trim().toLowerCase() && !c.money;
    return `<tr class="${diff ? "diffrow" : ""}"><td>${esc(c.label)}${c.hist ? ' <span class="tag">historical</span>' : ""}</td>
      <td>${c.pre ? show(vp) : '<span class="muted">—</span>'}</td>
      <td>${c.app ? show(va) : '<span class="muted">—</span>'}</td>
      <td>${c.h01 ? show(vh) : '<span class="muted">—</span>'}</td></tr>`;
  }).join("");
  const used = new Set();
  concepts.forEach(c => { if (c.pre) used.add("P01"); if (c.app) used.add("H02"); if (c.h01) used.add("H01"); });
  const refs = [...used].map(k => fileLink(k, `${k === "H02" ? "application_id " + app.application_id : "applicant_id " + app.applicant_id}`));
  return `<div class="card"><div class="card-title">${esc(title)}</div>
    <table class="t fields"><thead><tr><th>Detail</th><th>Pre-application form</th><th>Application</th><th>Applicant summary</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="muted small">Highlighted rows: the pre-form and the application differ (a recorded difference to confirm, not proof of an error). Volumes on the pre-form are ranges; on the application they are exact figures.</div>
    ${references(refs)}</div>`;
}

export function allDetails(app, { openGroups = [] } = {}) {
  return GROUPS.map(([g, label]) => {
    const cs = CONCEPTS.filter(c => c.g === g);
    const inner = fieldsTable(app, cs, { title: label });
    return `<details class="grp" ${openGroups.includes(g) ? "open" : ""}><summary>${esc(label)}</summary>${inner}</details>`;
  }).join("");
}

// ---------- Full case ----------
export function fullCase(app, opts = {}) {
  const res = precheckById(app.application_id);
  // On the case page the precheck and the staff check sit side by side; in a chat answer they stack.
  return `${caseHeader(app, { onPage: !!opts.withForm })}
    ${opts.withForm ? `<div class="case-grid">${precheckCard(res, { compact: true })}<div id="staff-check-slot">${staffCheckBox(app)}</div></div>` : precheckCard(res, { compact: true })}
    ${documentsBlock(app, res)}
    ${findingsBlock(app)}
    ${reviewsBlock(app, opts)}
    <div class="card"><div class="card-title">All recorded details</div>
      <div class="muted small">Grouped by topic. Click a group to open it. Contact details are for drafting applicant messages only.</div>
      ${allDetails(app, { openGroups: opts.openGroups || ["business", "accounts", "countries"] })}</div>
    ${references([...new Set(res.items.flatMap(i => i.refs).filter(r => r.doc))].map(refLink).concat([fileLink("H02"), fileLink("P01"), fileLink("H01"), fileLink("H03"), DB.documents ? fileLink("H05") : ""]))}`;
}

// Applicant with a pre-form but no application
export function applicantOnly(id) {
  const pre = DB.preforms.get(id), h01 = DB.applicants.get(id);
  if (!pre && !h01) return null;
  const fake = { application_id: "(none)", applicant_id: id, application_status: "No application", accounts_applied_for: "" };
  const res = precheck(fake);
  const groups = GROUPS.filter(([g]) => !["status"].includes(g)).map(([g, label]) => {
    const cs = CONCEPTS.filter(c => c.g === g && (c.pre || c.h01));
    return `<details class="grp" ${["business", "accounts", "form"].includes(g) ? "open" : ""}><summary>${esc(label)}</summary>${fieldsTable(fake, cs, { title: label })}</details>`;
  }).join("");
  return `<div class="case-head"><div><div class="eyebrow">Applicant · no application yet</div><div class="case-title">${esc(pre?.q2_1_legal_name || "(no legal name yet)")}</div>
    <div class="meta"><span class="pill mono">${esc(id)}</span><span class="pill">Form ${esc(pre?.form_version || "—")}</span><span class="pill">Not in applications.csv</span><span class="pill">Furthest stage (historical): <b>${esc(h01?.furthest_stage || "—")}</b></span></div></div></div>
    ${precheckCard(res, { compact: true })}${groups}
    ${references([fileLink("P01", `applicant_id ${id}`), fileLink("H01", `applicant_id ${id}`)])}`;
}

// ---------- Worklist ----------
export function worklistTable(list, { limit = 1000, showNames = false } = {}) {
  const rows = list.slice(0, limit).map(r => {
    const flags = r.items.filter(i => ["fix", "approver"].includes(CATEGORY[i.category].lane));
    const lanes = [...r.lanes].map(l => `<span class="lane lane-${l}">${esc(LANES[l])}</span>`).join(" ");
    const latest = (DB.reviewsByApp.get(r.app.application_id) || [])[0];
    return `<tr><td>${caseLink(r.app.application_id)}${showNames ? `<div class="small">${esc(r.app.legal_name || DB.preforms.get(r.app.applicant_id)?.q2_1_legal_name || "")}</div>` : ""}</td>
      <td>${esc(r.app.application_status)}</td><td>${lanes}</td>
      <td>${flags.slice(0, 4).map(i => `<div>${badge(i.category)} ${esc(i.title)}</div>`).join("")}${flags.length > 4 ? `<div class="muted small">+${flags.length - 4} more</div>` : ""}</td>
      <td>${esc(r.owners.join(", "))}</td>
      <td>${checkCell(r.app.application_id)}</td>
      <td>${latest ? `${esc(latest.review_status)}<div class="small muted">→ ${esc(latest.next_owner || "—")}</div>` : '<span class="muted">none</span>'}</td></tr>`;
  }).join("");
  return `<div class="table-wrap"><table class="t"><thead><tr><th>Application</th><th>Status (export)</th><th>Lane</th><th>What needs attention</th><th>Next owner(s)</th><th>Staff check</th><th>Latest review</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${list.length > limit ? `<div class="muted small">Showing ${limit} of ${list.length}. <a href="#/attention">Open the full worklist</a>.</div>` : ""}`;
}

// ---------- Policy passages ----------
export function policyHits(hits) {
  return hits.map(h => `<div class="card passage">
    <div class="passage-head"><b>${esc(DOCS[h.doc].title)}</b> <span class="tag">${esc(h.status)}</span> · ${esc(h.section || "")} · page ${esc(h.page)} of ${esc(h.pages)}
    <a href="${esc(pdfUrl(h.doc, h.page))}" target="_blank" rel="noopener">Open page</a></div>
    ${h.doc === "D03" ? `<p><b>This price list is withdrawn.</b> Its prices must not be quoted; every new offer uses Price list 7 (D02). Open the page only to confirm its status.</p>` : `<pre>${esc(h.text)}</pre>`}</div>`).join("");
}

// ---------- Files home: the application files in drawers, and the source files Nabat reads ----------
// Each file shows IDs only (never a legal name): names stay on the case page (CLAUDE.md §2, data minimisation).
// The counts come from the same precheck as the worklist; nothing here decides or clears anything.
const FILE_CATS = ["HUMAN_REVIEW_REQUIRED", "INCONSISTENCY", "MISSING_INFORMATION", "CLARIFICATION_NEEDED", "SOURCE_CONFLICT"];
const TONE = { HUMAN_REVIEW_REQUIRED: "rev", INCONSISTENCY: "inc", MISSING_INFORMATION: "mis", CLARIFICATION_NEEDED: "clr", SOURCE_CONFLICT: "inc" };
const SHORT = { HUMAN_REVIEW_REQUIRED: ["Human review", "Human reviews"], INCONSISTENCY: ["Inconsistency", "Inconsistencies"], MISSING_INFORMATION: ["Missing info", "Missing info"], CLARIFICATION_NEEDED: ["Clarification", "Clarifications"], SOURCE_CONFLICT: ["Source conflict", "Source conflicts"] };
const DRAWER_LIMIT = 40;
const ARROW = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`;
const SPARK = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 0c.6 6.4 5 11.4 12 12-7 .6-11.4 5.6-12 12-.6-6.4-5-11.4-12-12 7-.6 11.4-5.6 12-12Z"/></svg>`;
const statusRank = s => ({ Sent: 0, "Started, not sent": 1, "Not started": 2 }[s] ?? 3);

// Items per category, most first (ties in the precheck's own order). With a lane, only that lane's categories.
function catCounts(res, lane) {
  const c = new Map();
  for (const i of res.items) if (FILE_CATS.includes(i.category) && (!lane || CATEGORY[i.category].lane === lane)) c.set(i.category, (c.get(i.category) || 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1] || FILE_CATS.indexOf(a[0]) - FILE_CATS.indexOf(b[0]));
}

function fileCard(res, lane, i) {
  const a = res.app, all = catCounts(res), top = lane ? catCounts(res, lane)[0]?.[0] : null;
  const form = DB.preforms.get(a.applicant_id)?.form_version || "—";
  const n = all.reduce((s, [, v]) => s + v, 0);
  const said = n ? all.map(([c, v]) => `${CATEGORY[c].label} ${v}`).join(", ") : "no discrepancy found in the checks performed";
  return `<li style="--i:${i}"><a class="file t-${top ? TONE[top] : "none"}" href="#/case/${esc(a.application_id)}" aria-label="${esc(`${a.application_id}, applicant ${a.applicant_id}, form ${form}, status in export ${a.application_status || "not recorded"}: ${said}`)}">
    <span class="file-face"><span class="file-status">${esc(a.application_status || "—")}</span><span class="file-id">${esc(a.application_id)}</span><span class="file-meta">${esc(a.applicant_id)} · Form ${esc(form)}</span>
    <span class="file-cats">${n ? all.map(([c, v]) => `<span><i class="dot d-${TONE[c]}"></i>${v} ${esc(SHORT[c][v === 1 ? 0 : 1])}</span>`).join("") : `<span><i class="dot d-none"></i>No discrepancy found</span>`}</span></span>
    <span class="file-spine" aria-hidden="true"><b>${esc(a.application_id)}</b>${all.slice(0, 4).map(([c]) => `<i class="dot d-${TONE[c]}"></i>`).join("")}</span></a></li>`;
}

// The last place in a drawer shows the next files in the same drawer (DRAWER_LIMIT at a time), never another page.
const moreLabel = left => `<b>+${left}</b><span>Show ${Math.min(left, DRAWER_LIMIT)} more</span>`;
function drawer({ key, title, note, list, lane, href }) {
  const more = list.length - DRAWER_LIMIT;
  return `<section class="drawer" aria-labelledby="drawer-${key}">
    <div class="drawer-head"><h3 id="drawer-${key}"><i class="dot d-${key}"></i>${esc(title)}<span class="count">${list.length}</span></h3><p class="muted small">${note}</p>
    ${href ? `<a class="drawer-more" href="${href}">Open in Needs attention</a>` : ""}</div>
    <ul class="rack" id="rack-${key}">${list.slice(0, DRAWER_LIMIT).map((r, i) => fileCard(r, lane, i)).join("")}
    ${more > 0 ? `<li class="rack-end"><button type="button" class="file file-more" data-more="${key}" aria-controls="rack-${key}">${moreLabel(more)}</button></li>` : ""}</ul></section>`;
}

// The three application drawers, in the order the Files home shows them (status in the export, then ID).
function drawerLists() {
  const sorted = [...allPrechecks()].sort((a, b) => statusRank(a.app.application_status) - statusRank(b.app.application_status) || a.app.application_id.localeCompare(b.app.application_id));
  return { fix: sorted.filter(r => r.lanes.has("fix")), approver: sorted.filter(r => r.lanes.has("approver")), none: sorted.filter(r => !r.flagged) };
}
const DRAWER_TITLE = { fix: LANES.fix, approver: LANES.approver, none: "No discrepancy found in the checks performed" };

// The next files for a drawer, from position `start`: the cards, how many are now shown, and the "more" label.
export function drawerFiles(key, start) {
  const list = drawerLists()[key] || [];
  const next = list.slice(start, start + DRAWER_LIMIT);
  const shown = start + next.length, left = list.length - shown;
  return { html: next.map((r, j) => fileCard(r, key === "none" ? null : key, start + j)).join(""), shown, total: list.length, left,
    more: left > 0 ? moreLabel(left) : "", said: `Showing ${shown} of ${list.length} files in ${DRAWER_TITLE[key] || "this drawer"}.` };
}

// The 16 source files (CLAUDE.md §3). PDFs open at the file itself; CSVs open the sources table on About.
const SOURCE_USE = {
  D01: "Account purposes, conditions, currencies", D02: "The only source for prices", D03: "Only to explain an old price", D04: "Background only",
  D06: "Applicant contact and AI identification", D07: "Eligibility, documents, 72 hours, who decides", D08: "Form questions and versions",
  C01: "Country groups A to D", C02: "Refused and higher-risk industries", H01: "Applicant summary", H02: "Submitted application values",
  H03: "Evaluation only, never a precheck input", H04: "Aggregate fairness check only", H05: "Dates, language, readability, names", H06: "Evaluation only, never a precheck input",
  P01: "Pre-application answers",
};
function sourceDrawer() {
  const docs = Object.entries(DOCS).map(([id, d]) => ({ id, title: d.title, status: d.status, kind: "PDF", size: `${DB.policy.find(c => c.doc === id)?.pages || "—"} pages`,
    href: pdfUrl(id), dim: /withdrawn|draft/i.test(d.status) }));
  const csvs = ["C01", "C02", "H01", "H02", "H03", "H04", "H05", "H06", "P01"].map(id => ({ id, title: FILES[id].title.replace(/ \(.*\)$/, ""), kind: "CSV",
    status: FILES[id].problem ? "Reference unavailable" : /H03|H04|H06/.test(id) ? (id === "H04" ? "Aggregate only" : "Evaluation only") : "Case data",
    size: FILES[id].problem ? "not read" : `${fmtNum(DB.counts[id] || 0)} rows`, href: "#/about", dim: !!FILES[id].problem }));
  const card = (s, i) => `<li style="--i:${i}"><a class="file doc t-${s.kind === "PDF" ? "paper" : "csv"}${s.dim ? " is-dim" : ""}" href="${esc(s.href)}"${s.kind === "PDF" ? ' target="_blank" rel="noopener"' : ""} aria-label="${esc(`${s.id} ${s.title}, ${s.kind}, ${s.status}, ${s.size}. ${SOURCE_USE[s.id]}`)}">
    <span class="file-face"><span class="file-status">${esc(s.status)}</span><span class="file-id">${esc(s.id)}</span><span class="file-title">${esc(s.title)}</span><span class="file-meta">${esc(SOURCE_USE[s.id])}</span><span class="file-size">${esc(s.size)}</span></span>
    <span class="file-spine" aria-hidden="true"><b>${esc(s.id)}</b><em>${s.kind}</em></span></a></li>`;
  return `<section class="drawer" aria-labelledby="drawer-sources">
    <div class="drawer-head"><h3 id="drawer-sources"><i class="dot d-src"></i>Source files Nabat reads<span class="count">${docs.length + csvs.length}</span></h3>
    <p class="muted small">The only files used for bank facts and case data. Policy PDFs open in a new tab; data files open the sources table.</p><a class="drawer-more" href="#/about">About and sources</a></div>
    <ul class="rack">${[...docs, ...csvs].map(card).join("")}</ul></section>`;
}

export function filesHome() {
  const all = allPrechecks();
  const { fix, approver: appr, none } = drawerLists();
  const art = [["D07", "Eligibility"], ["H02", "Applications"], ["P01", "Pre-forms"], ["D02", "Price list 7"], ["H05", "Documents"], ["C01", "Countries"]];
  const asks = ["Tell me about APN-0018", "Fees for APN-0018", "Who can hold a Treasury account?"];
  return `<section class="hero">
    <div class="hero-copy">
      <p class="hero-eyebrow">Ghaf Bank · Onboarding precheck</p>
      <h1 class="hero-title">Catch it<br>before compliance.</h1>
      <p class="hero-lead">${fmtNum(all.length)} application files, each prechecked against Ghaf's policy files. Pull a file from a drawer to see what needs a person, or ask Nabat.</p>
      <form class="hero-ask" id="heroask" role="search"><input name="q" autocomplete="off" placeholder="Ask Nabat about a file or a policy" aria-label="Ask Nabat"><button type="submit" class="hero-go" aria-label="Ask Nabat">${ARROW}</button></form>
      <div class="hero-chips">${asks.map(q => `<a href="#/ask?q=${encodeURIComponent(q)}">${esc(q)}</a>`).join("")}</div>
    </div>
    <div class="hero-art" aria-hidden="true"><span class="hero-glow"></span>
      <svg class="hero-swirl" viewBox="0 0 400 300" fill="none"><path d="M-10 230C60 250 90 120 170 140s70 120 140 80 40-150 110-170"/></svg>
      <span class="spark s1">${SPARK}</span><span class="spark s2">${SPARK}</span><span class="spark s3">${SPARK}</span>
      <div class="fan">${art.map(([id, t], i) => `<span class="sheet c${i}" style="--i:${i}"><b>${id}</b><small class="sr">${t}</small></span>`).join("")}</div></div>
    <div class="hero-stats">
      <div class="stat"><b>${fmtNum(all.length)}</b><span>Application files</span></div>
      <a class="stat" href="#/attention"><b>${all.length - none.length}</b><span>With at least one flag</span></a>
      <a class="stat" href="#/attention?lane=fix"><b>${fix.length}</b><span><i class="dot d-fix"></i>${esc(LANES.fix)}</span></a>
      <a class="stat" href="#/attention?lane=approver"><b>${appr.length}</b><span><i class="dot d-approver"></i>${esc(LANES.approver)}</span></a>
    </div>
  </section>
  <div class="drawers-head"><h2>File drawers</h2><p class="muted">Each file is one application, sorted by status in the export. Colour shows the category with the most items. Hover or tab to pull a file out; click or tap to open it. IDs only: names stay on the case page.</p></div>
  ${drawer({ key: "fix", title: LANES.fix, lane: "fix", list: fix, href: "#/attention?lane=fix", note: "Inconsistencies, missing information and clarifications: relationship manager or service officer." })}
  ${drawer({ key: "approver", title: LANES.approver, lane: "approver", list: appr, href: "#/attention?lane=approver", note: "Policy assigns these to a compliance or senior compliance officer." })}
  ${drawer({ key: "none", title: DRAWER_TITLE.none, lane: null, list: none, href: "", note: "Not a clearance: pages, signatures and document contents stay not checked, and a person still decides." })}
  ${sourceDrawer()}
  <p class="sr" id="drawer-live" aria-live="polite"></p>`;
}

// ---------- Page hero: every page opens with the same dark panel as the Files home ----------
// stats: [{ n, label, href?, dot? }]; art: one of the glass motifs below (decorative, hidden from screen readers).
const ART = {
  files: `<span class="glass-stack files"><i></i><i></i><i></i></span>`,
  chat: `<span class="glass-stack chat"><i></i><i></i></span>`,
  bars: `<span class="glass-stack bars"><i></i><i></i><i></i><i></i></span>`,
  papers: `<span class="glass-stack papers"><i></i><i></i><i></i></span>`,
  check: `<span class="glass-stack check"><i></i></span>`,
};
export function pageHero({ eyebrow = "", title, lead = "", stats = [], art = "files", pills = "", extra = "" }) {
  const stat = s => {
    const inner = `<b>${s.n}</b><span>${s.dot ? `<i class="dot d-${s.dot}"></i>` : ""}${s.label}</span>`;
    return s.href ? `<a class="stat" href="${s.href}">${inner}</a>` : `<div class="stat">${inner}</div>`;
  };
  return `<header class="hero page-hero${stats.length ? "" : " no-stats"}">
    <div class="hero-copy">${eyebrow ? `<p class="hero-eyebrow">${eyebrow}</p>` : ""}<h1 class="hero-title">${title}</h1>${lead ? `<p class="hero-lead">${lead}</p>` : ""}${pills ? `<div class="hero-pills">${pills}</div>` : ""}${extra}</div>
    <div class="hero-art" aria-hidden="true"><span class="hero-glow"></span>
      <svg class="hero-swirl" viewBox="0 0 400 300" fill="none" preserveAspectRatio="none"><path d="M-10 230C60 250 90 120 170 140s70 120 140 80 40-150 110-170"/></svg>
      <span class="spark s1">${SPARK}</span><span class="spark s2">${SPARK}</span>${ART[art] || ""}</div>
    ${stats.length ? `<div class="hero-stats" style="--n:${stats.length}">${stats.map(stat).join("")}</div>` : ""}
  </header>`;
}

// Pill bars: a proportion drawn as a filled pill, with the number always written beside it (colour is never the only cue).
// rows: [{ label, n, of, href?, tone? (rev|inc|mis|clr), dot?, note?, shown? (text in place of the number) }]
export function bars(rows) {
  return `<div class="bars">${rows.map(r => {
    const v = r.of ? Math.round((r.n / r.of) * 100) : 0;
    const inner = `<span>${r.dot ? `<i class="dot d-${r.dot}"></i>` : ""}${esc(r.label)}${r.note ? `<small>${esc(r.note)}</small>` : ""}</span><b>${r.shown ?? fmtNum(r.n)}</b>`;
    const cls = `bar${r.tone ? ` b-${r.tone}` : ""}${r.n ? "" : " is-zero"}`;
    return r.href ? `<a class="${cls}" style="--v:${v}%" href="${r.href}">${inner}</a>` : `<div class="${cls}" style="--v:${v}%">${inner}</div>`;
  }).join("")}</div>`;
}

// ---------- Case page: a dashboard ----------
// The case page in one screen: a hero with the counts, tabs for each part, and the staff check beside them.
// Chat answers keep fullCase(), which stacks the same blocks.
const isFlag = i => ["fix", "approver"].includes(CATEGORY[i.category].lane);

function findingRow(i) {
  return `<details class="frow"><summary>${badge(i.category)}<b>${esc(i.title)}</b>${i.owner ? `<span class="frow-owner">${esc(i.owner)}</span>` : ""}</summary>
    <div class="frow-body"><div class="ev">${i.evidence.map(e => `<div><span class="evl">${esc(e.label)}</span> = <span class="evv">${esc(e.value)}</span></div>`).join("")}</div>
    <div class="rule">Rule: ${i.refs.map(refLink).join(" · ")}</div>
    <div class="next">Next: ${esc(i.next)}${i.owner ? ` — <b>${esc(i.owner)}</b>` : ""}</div></div></details>`;
}

function findingsPanel(res) {
  const p = res.profile;
  const flags = res.items.filter(isFlag);
  const info = res.items.filter(i => i.category === "INFO");
  const nc = res.items.filter(i => i.category === "NOT_CHECKED");
  const srcNote = p ? (p.src === "H02" ? "Checked against the application (applications.csv) and the pre-application form." : "Application not sent yet: checked against the pre-application form answers only.") : "";
  const group = (title, list, cls = "", sub = "") => list.length ? `<section class="flane">
    <h3 class="flane-h"><span class="lane ${cls}">${esc(title)}</span><span class="flane-n">${list.length}</span></h3>${sub ? `<p class="flane-sub">${sub}</p>` : ""}
    <div class="frows">${list.map(findingRow).join("")}</div></section>` : "";
  return `<div class="panel-head"><div><h2 class="panel-title">Preliminary review — rule-based, a human makes every decision</h2>
      <p class="panel-sub">${esc(srcNote)} The precheck never reads outcomes, status or Compliance findings. Open a finding to see its evidence, rule and next step.</p></div>
      ${flags.length || nc.length ? `<button type="button" class="pill-link quiet" data-expand aria-pressed="false">Open all</button>` : ""}</div>
    ${flags.length ? "" : `<p class="ok-line"><span class="lane lane-ok">No discrepancy found in the checks performed</span> See "Not checked" below.</p>`}
    ${group(LANES.approver, flags.filter(i => CATEGORY[i.category].lane === "approver"), "lane-approver")}
    ${group(LANES.fix, flags.filter(i => CATEGORY[i.category].lane === "fix"), "lane-fix")}
    ${group("Information", info)}
    ${group("Not checked", nc, "", "The evidence, the field in this form version, or the capability is missing. Not checked is not a pass.")}
    ${res.owners.length ? `<div class="owner">Next owner(s): <b>${res.owners.map(esc).join(", ")}</b></div>` : ""}`;
}

function caseHero(app, res, docs, docFlagged) {
  const pre = DB.preforms.get(app.applicant_id);
  const name = app.legal_name || pre?.q2_1_legal_name || "(no legal name recorded)";
  const flags = res.items.filter(isFlag);
  const nOf = l => flags.filter(i => CATEGORY[i.category].lane === l).length;
  const nc = res.items.filter(i => i.category === "NOT_CHECKED").length;
  const last = latestCheck(app.application_id);
  const stats = [
    { n: nOf("approver"), label: LANES.approver, dot: "rev", tab: "findings" },
    { n: nOf("fix"), label: LANES.fix, dot: "mis", tab: "findings" },
    { n: nc, label: "Not checked", tab: "findings" },
    { n: docs.length ? `${docFlagged}<small> / ${docs.length}</small>` : "—", label: "Documents flagged", tab: "documents" },
  ];
  return `<header class="case-head case-hero">
    <div class="ch-copy"><div class="eyebrow">Application · preliminary review</div><h1 class="case-title">${esc(name)}</h1>
      <div class="meta"><span class="pill mono">${esc(app.application_id)}</span><span class="pill">Applicant <b class="mono">${esc(app.applicant_id)}</b></span><span class="pill">Form ${esc(pre?.form_version || "—")}</span><span class="pill">Status in export: <b>${esc(app.application_status || "—")}</b></span>
      <span class="pill">Staff check: <b>${last ? esc(OUTCOMES[last.outcome].short) : "not recorded yet"}</b></span></div></div>
    <div class="ch-actions"><button type="button" class="btn" data-tab="reviews" data-focus="review">Record a review</button></div>
    <div class="hero-stats case-stats" style="--n:${stats.length}">${stats.map(s => `<button type="button" class="stat" data-tab="${s.tab}"><b>${s.n}</b><span>${s.dot ? `<i class="dot d-${s.dot}"></i>` : ""}${esc(s.label)}</span></button>`).join("")}</div>
  </header>`;
}

function glanceTile(app) {
  const money = v => (v === "" || v == null ? "" : aed(num(v)));
  const rows = [
    ["Business type", app.business_type], ["Incorporated in", app.country_incorporated],
    ["Received per month", money(app.value_received_per_month_aed)], ["Sent per month", money(app.value_sent_per_month_aed)],
    ["Sectors declared", app.sectors_declared], ["Accounts applied for", app.accounts_applied_for],
    ["Owners with 25% or more", app.owners_25pct_or_more],
  ];
  // A compact strip at the top of the main tile, so the side column holds only the staff check and fits the window.
  return `<section class="glance-strip" aria-labelledby="glance-${esc(app.application_id)}">
    <div class="glance-head"><h2 class="glance-title" id="glance-${esc(app.application_id)}">At a glance</h2><span class="muted small">As recorded in the application export (${fileLink("H02", `application_id ${app.application_id}`)}). Full answers are under All details.</span></div>
    <dl class="glance-grid">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${show(v)}</dd></div>`).join("")}</dl></section>`;
}

// The case page in parts: the header, the At a glance strip, the five tabs (key, label, count, content) and the
// references. caseDashboard puts them together for the local app. The Lovable app builds the tabs in React from the
// same parts and puts its own review form in the Reviews tab, so both apps show the same content.
export function caseParts(app, opts = {}) {
  const res = precheckById(app.application_id);
  const id = app.application_id;
  const docs = DB.documents ? DB.docsByApp.get(id) || [] : [];
  const flaggedIds = new Set(res.items.flatMap(i => i.docs || []));
  const docFlagged = docs.filter(d => flaggedIds.has(d.document_id)).length;
  const hist = (DB.findingsByApp.get(id) || []).length;
  const nRev = (DB.reviewsByApp.get(id) || []).length;
  const tabs = [
    ["findings", "Findings", res.items.filter(isFlag).length, findingsPanel(res)],
    ["documents", "Documents", docs.length, documentsBlock(app, res, { open: true }) || `<p class="muted">The document register has no documents for ${esc(id)}.</p>`],
    ["history", `<span class="tab-long">Compliance </span>history`, hist, findingsBlock(app)],
    ["reviews", "Reviews", nRev, reviewsBlock(app, { withForm: true, canWrite: opts.canWrite })],
    ["details", `<span class="tab-long">All </span>details`, null, `<div class="panel-head"><div><h2 class="panel-title">All recorded details</h2>
      <p class="panel-sub">Grouped by topic. Click a group to open it. Contact details are for drafting applicant messages only.</p></div></div>
      ${allDetails(app, { openGroups: opts.openGroups || ["business", "accounts"] })}`],
  ];
  return {
    hero: caseHero(app, res, docs, docFlagged),
    glance: glanceTile(app),
    assist: assistBar(app),
    tabs: tabs.map(([key, label, count, html]) => ({ key, label, count, html })),
    references: references([...new Set(res.items.flatMap(i => i.refs).filter(r => r.doc))].map(refLink).concat([fileLink("H02"), fileLink("P01"), fileLink("H01"), fileLink("H03"), DB.documents ? fileLink("H05") : ""])),
  };
}

// opts: tab (the open tab), canWrite (the local review form), reviewsHtml (other HTML for the Reviews tab: the Lovable
// app passes its reviews card with an empty #review-form-slot, where it puts its own React review form).
export function caseDashboard(app, opts = {}) {
  const id = app.application_id;
  const active = opts.tab || "findings";
  const { hero, glance, assist, tabs, references: refs } = caseParts(app, opts);
  if (opts.reviewsHtml != null) tabs.find(t => t.key === "reviews").html = opts.reviewsHtml;
  return `<div class="case-dash" data-app="${esc(id)}">
    ${hero}
    <div class="dash-grid">
      <div class="dash-main">
        ${glance}
        ${assist}
        <div class="case-tabs" role="tablist" aria-label="Case sections">${tabs.map(({ key: k, label, count: n }) => `<button type="button" role="tab" id="tab-${k}" aria-controls="panel-${k}" aria-selected="${k === active}" tabindex="${k === active ? 0 : -1}" data-tab="${k}"><span>${label}</span>${n == null ? "" : `<span class="tab-n">${n}</span>`}</button>`).join("")}</div>
        ${tabs.map(({ key: k, html: body }) => `<section class="case-panel" role="tabpanel" id="panel-${k}" aria-labelledby="tab-${k}"${k === active ? "" : " hidden"}>${body}</section>`).join("")}
      </div>
      <aside class="dash-side"><div id="staff-check-slot">${staffCheckBox(app)}</div></aside>
    </div>
    ${refs}
  </div>`;
}

// The case page's help bar (assist.js wires it): a draft of the applicant message (always: Nabat's rules), and, when
// Gemini is set up, a brief from the precheck items and a second look at the business description.
function assistBar(app) {
  return `<section class="assist" data-assist="${esc(app.application_id)}" aria-label="Help with this case">
    <div class="assist-head"><h2 class="assist-title">Help with this case</h2>
      <p class="assist-sub">Drafts are unsent: staff review and send them. Nothing here decides, clears or changes a finding.<span data-assist-ai hidden> Gemini's text (<span data-assist-model>Gemini</span>) is checked by Nabat before it is shown.</span></p></div>
    <div class="assist-actions">
      <button type="button" class="btn" data-assist-do="brief" aria-pressed="false" hidden>Brief me</button>
      <button type="button" class="btn" data-assist-do="draft" aria-pressed="false">Draft the applicant message</button>
      <button type="button" class="btn" data-assist-do="describe" aria-pressed="false" hidden>Second look at the description</button>
    </div>
    <div class="assist-out" aria-live="polite"></div>
  </section>`;
}

// ---------- Page behaviour shared by the local app and the Lovable app (plain DOM, no app state) ----------

// The case dashboard: tabs (no hash change: the hash is the router), arrow keys on the tabs, "Open all" in a panel,
// and the header's shortcuts (the counts open a tab; "Record a review" opens Reviews and puts the cursor in its form).
// onTab(key) is told whenever the open tab changes.
export function wireCaseDash(dash, { onTab } = {}) {
  if (!dash) return;
  const tabs = [...dash.querySelectorAll('.case-tabs [role="tab"]')];
  const bar = dash.querySelector(".case-tabs");
  if (!bar) return;
  const select = (key, focus) => {
    for (const t of tabs) {
      const on = t.dataset.tab === key;
      t.setAttribute("aria-selected", on);
      t.tabIndex = on ? 0 : -1;
      const panel = dash.querySelector("#" + t.getAttribute("aria-controls"));
      if (panel) panel.hidden = !on;
      if (on && focus) t.focus();
    }
    onTab?.(key);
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
    // A header count or button: bring the tabs into view, and for "Record a review" put the cursor in the form.
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const review = b.dataset.focus === "review";
    const target = review ? dash.querySelector("#panel-reviews form") || dash.querySelector("#reviews") : bar;
    target?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    if (review) dash.querySelector('#panel-reviews form :is(input:not([type="hidden"]), select, textarea)')?.focus({ preventScroll: true });
  });
  bar.addEventListener("keydown", e => {
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next == null) return;
    e.preventDefault();
    select(tabs[(next + tabs.length) % tabs.length].dataset.tab, true);
  });
  // The help bar (loaded on demand: assist.js brings Gemini's helpers)
  if (dash.querySelector("[data-assist]")) import("./assist.js").then(A => A.wireAssist(dash)).catch(() => {});
}

// The Files home: the ask box opens Ask Nabat with the question (onAsk(q), or #/ask?q=… without one), and each
// drawer's "+N / Show 40 more" adds the next files to the same drawer and moves to the first new one.
export function wireFilesHome(root, { onAsk } = {}) {
  if (!root) return;
  root.querySelector("#heroask")?.addEventListener("submit", e => {
    e.preventDefault();
    const q = String(new FormData(e.currentTarget).get("q") || "").trim();
    if (onAsk) onAsk(q); else location.hash = "#/ask" + (q ? "?q=" + encodeURIComponent(q) : "");
  });
  root.querySelectorAll("[data-more]").forEach(btn => btn.addEventListener("click", () => {
    const rack = root.querySelector("#rack-" + btn.dataset.more), end = btn.closest("li");
    if (!rack || !end) return;
    const start = rack.querySelectorAll(":scope > li:not(.rack-end)").length;
    const next = drawerFiles(btn.dataset.more, start);
    end.insertAdjacentHTML("beforebegin", next.html);
    if (next.left > 0) btn.innerHTML = next.more; else end.remove();
    const live = root.querySelector("#drawer-live");
    if (live) live.textContent = next.said;
    const first = rack.children[start];
    if (!first) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    rack.scrollTo({ left: Math.max(0, first.offsetLeft - 30), behavior: reduce ? "auto" : "smooth" });
    first.querySelector("a")?.focus({ preventScroll: true });
  }));
}

// Lovable: the case page in parts, so React can put its review form inside the reviews card.
// Render: top, then <div class="card" id="reviews"> reviews + <ReviewForm/> + reviewsRefs </div>, then details.
export function caseSections(app, opts = {}) {
  const res = precheckById(app.application_id);
  return {
    top: `${caseHeader(app, { onPage: true })}${precheckCard(res, { compact: true })}${documentsBlock(app, res)}${findingsBlock(app)}`,
    reviews: reviewsSummary(app),
    reviewsRefs: reviewsRefs(app),
    details: `<div class="card"><div class="card-title">All recorded details</div>
      <div class="muted small">Grouped by topic. Click a group to open it. Contact details are for drafting applicant messages only.</div>
      ${allDetails(app, { openGroups: opts.openGroups || ["business", "licence", "accounts", "countries", "sectors", "in", "out"] })}</div>
    ${references([...new Set(res.items.flatMap(i => i.refs).filter(r => r.doc))].map(refLink).concat([fileLink("H02"), fileLink("P01"), fileLink("H01"), fileLink("H03"), DB.documents ? fileLink("H05") : ""]))}`,
  };
}

// Lovable: the Reviews tab for the case dashboard, R.caseDashboard(app, { tab, reviewsHtml: R.reviewsCardWithSlot(app) }):
// the reviews card with an empty #review-form-slot, where the React review form goes (a portal).
export const reviewsCardWithSlot = app => `<div class="card" id="reviews">${reviewsSummary(app)}<div id="review-form-slot"></div>${reviewsRefs(app)}</div>`;

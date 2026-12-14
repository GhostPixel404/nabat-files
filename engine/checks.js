// Nabat engine: copied from the local Nabat website by Lovable/build_upload_folder.py and served from GitHub Pages.
// The Lovable app loads it at startup. Do not edit it here: rebuild and publish again.
// Staff check: on an application the precheck flags, a member of staff records that they have checked the findings,
// with one of two outcomes: ready for Compliance's final decision, or Compliance needs to clarify first.
// Each check is saved as an ordinary review handed to Compliance, in the same reviews table (or file) as every other
// review, so the local app, the GitHub site and the Lovable app all show it. It records a person's check: it never
// approves, refuses or clears anything. Compliance makes the final decision (D07 §7).
import { esc } from "./util.js";
import { DB, FILES } from "./data.js";
import * as D from "./data.js";   // as a namespace: the Lovable copy of data.js has no REVIEWS or saveReview
import { CATEGORY, LANES, REF, ROLES, precheckById } from "./rules.js";
import { account, accountsSettings, accessToken } from "./auth.js";
import { refLink } from "./render.js";

export const OUTCOMES = {
  ready: {
    button: "Checked: ready for Compliance's final decision",
    short: "Ready for Compliance decision",
    next_action: "Ready for Compliance's final decision",
    lead: "I have checked the precheck findings listed below. The file can go to Compliance for the final decision.",
  },
  clarify: {
    button: "Checked: needs clarification from Compliance",
    short: "Needs Compliance clarification",
    next_action: "Needs clarification from Compliance",
    lead: "I have checked the precheck findings listed below. Compliance needs to clarify before the file can proceed.",
  },
};
const STATUS = "Handed to next owner";
const MAX_COMMENT = 1500;

// The precheck items a person must look at (lanes "Fix before Compliance" and "Route to approver").
export const flagsOf = res => (res?.items || []).filter(i => ["fix", "approver"].includes(CATEGORY[i.category]?.lane));

// Which staff check a review records: "ready", "clarify", or "" for any other review.
export function outcomeOf(review) {
  if (review?.review_status !== STATUS) return "";
  return Object.keys(OUTCOMES).find(k => OUTCOMES[k].next_action === review.next_action) || "";
}

// The latest staff check on an application: { outcome, review }, or null. Reviews are newest first.
export function latestCheck(applicationId) {
  const r = (DB.reviewsByApp.get(applicationId) || []).find(outcomeOf);
  return r ? { outcome: outcomeOf(r), review: r } : null;
}

// Who decides next: the senior compliance officer when any finding is theirs (higher-risk industry, Kuwait), otherwise
// the compliance officer, who accepts or refuses applicants (D07 §7).
export function checkOwner(res) {
  return flagsOf(res).some(i => i.owner === "Senior compliance officer") ? "Senior compliance officer" : "Compliance officer";
}

// The review a staff check saves. who = { full_name, job_role } where reviews need a typed name (no staff accounts).
export function checkReview(app, outcome, comment = "", who = null) {
  const o = OUTCOMES[outcome];
  if (!o) throw new Error("Choose one of the two staff checks.");
  const res = precheckById(app.application_id);
  const flags = flagsOf(res);
  if (!flags.length) throw new Error("The precheck found nothing on this application, so there is no staff check to record.");
  const c = String(comment || "").replace(/\r\n?/g, "\n").trim().slice(0, MAX_COMMENT);
  let note = [o.lead, c ? `${outcome === "clarify" ? "What needs clarifying" : "Comment"}: ${c}` : "",
    `Findings checked (${flags.length}):`, ...flags.map(i => `- ${CATEGORY[i.category].label}: ${i.title}`)].filter(Boolean).join("\n");
  if (note.length > 4000) note = note.slice(0, 3998) + "\n…";
  let related = "";
  for (const code of new Set(flags.map(i => i.code))) {
    const next = related ? `${related}; ${code}` : code;
    if (next.length > 600) break;
    related = next;
  }
  return {
    application_id: app.application_id, applicant_id: app.applicant_id,
    reviewer_name: String(who?.full_name || "").trim(), reviewer_role: String(who?.job_role || ""),
    review_status: STATUS, next_owner: checkOwner(res), next_action: o.next_action, related_checks: related, note,
  };
}

// Can this app record a check? Through its own reviews store (shared table or local server), or, in the Lovable app,
// straight to the table with the signed-in person's session.
const ownStore = () => !!D.REVIEWS?.canWrite;
const canRecord = () => ownStore() || !!account();

// Saves a staff check and returns the saved review row.
export async function saveCheck(review) {
  if (ownStore()) return D.saveReview(review);
  const c = await accountsSettings();
  if (!account() || !c) throw new Error(FILES.R01?.problem || "Recording a staff check needs a signed-in staff account or the local Nabat server.");
  const token = await accessToken();
  if (!token) throw new Error("Your sign-in has ended. Reload the page and sign in again.");
  const body = Object.fromEntries(["application_id", "applicant_id", "review_status", "next_owner", "next_action", "related_checks", "note"].map(k => [k, review[k]]));
  let res;
  try {
    res = await fetch(`${c.url}/rest/v1/application_reviews`, {
      method: "POST", cache: "no-store", body: JSON.stringify(body),
      headers: { apikey: c.key, Authorization: `Bearer ${token}`, "Content-Type": "application/json", Prefer: "return=representation" },
    });
  } catch {
    throw new Error("Couldn't reach the shared reviews table. Check the internet connection.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`The shared reviews table refused the staff check (${data?.message || data?.error || `HTTP ${res.status}`}).`);
  return Array.isArray(data) ? data[0] : data;
}

// The worklist cell: the latest staff check, or "Not checked yet".
export function checkCell(applicationId) {
  const last = latestCheck(applicationId);
  if (!last) return `<span class="muted">Not checked yet</span>`;
  return `<span class="check-tag check-${last.outcome}">${esc(OUTCOMES[last.outcome].short)}</span><div class="small muted">${esc(last.review.reviewer_name)}, ${esc(last.review.recorded_at)}</div>`;
}

const lastLine = last => last ? `<div class="check-last check-${last.outcome}">Last staff check: <b>${esc(OUTCOMES[last.outcome].short)}</b>
  <span class="muted small">· ${esc(last.review.reviewer_name)} (${esc(last.review.reviewer_role)}), ${esc(last.review.recorded_at)} · handed to ${esc(last.review.next_owner)}</span></div>` : "";

// The staff check box for one application (HTML). mountStaffCheck() draws it and makes its buttons work.
export function staffCheckBox(app, { canSave = canRecord() } = {}) {
  const res = precheckById(app.application_id);
  if (!res) return "";
  const flags = flagsOf(res);
  const nc = res.items.filter(i => i.category === "NOT_CHECKED").length;
  const last = latestCheck(app.application_id);
  const top = `<div class="card staff-check" id="staff-check"><div class="card-title">Staff check</div>`;
  if (!flags.length) {
    return `${top}<div class="pc-sum"><span class="lane lane-ok">No discrepancy found in the checks performed</span></div>
      <p class="muted small">Nothing for a staff check to record. ${nc} item${nc === 1 ? "" : "s"} couldn't be checked with the files available (see "Not checked" in the precheck), and Compliance still makes the final decision.</p>${lastLine(last)}</div>`;
  }
  const nOf = l => flags.filter(i => CATEGORY[i.category].lane === l).length;
  const chips = ["approver", "fix"].filter(nOf).map(l => `<span class="lane lane-${l}">${nOf(l)} · ${esc(LANES[l])}</span>`).join("");
  const me = account();
  const owner = checkOwner(res);
  const form = !canSave
    ? `<div class="notice">${esc(FILES.R01?.problem || "Recording a staff check needs a signed-in staff account or the local Nabat server.")}</div>`
    : `<form class="staff-check-form" data-app="${esc(app.application_id)}" novalidate>
      ${me ? `<p class="saving-as">Saving as <b>${esc(me.full_name)}</b>, ${esc(me.job_role)} <span class="muted">(${esc(me.email)})</span>.</p>`
        : `<div class="grid2"><label>Your name<input name="reviewer_name" required minlength="2" maxlength="80" autocomplete="name"></label>
          <label>Your role<select name="reviewer_role" required>${ROLES.map(r => `<option>${esc(r)}</option>`).join("")}</select></label></div>`}
      <label><span>Comment for Compliance <span class="muted">(optional)</span></span><textarea name="comment" maxlength="${MAX_COMMENT}" rows="2" placeholder="What you confirmed with the applicant, or what Compliance should clarify"></textarea></label>
      <div class="check-actions">
        <button type="button" class="primary" data-outcome="ready">${esc(OUTCOMES.ready.button)}</button>
        <button type="button" class="btn" data-outcome="clarify">${esc(OUTCOMES.clarify.button)}</button>
      </div>
      <div class="form-err" role="alert" hidden></div>
      <p class="muted small">Either button adds a review handed to the <b>${esc(owner)}</b>, listing the ${flags.length} finding${flags.length === 1 ? "" : "s"} you checked. It records your check; it doesn't approve or refuse the application. Compliance makes the final decision (${refLink(REF.d07_7)}). Earlier reviews are never changed.</p>
    </form>`;
  return `${top}<div class="pc-sum">${chips}</div>
    <p>The precheck found <b>${flags.length}</b> item${flags.length === 1 ? "" : "s"} that need${flags.length === 1 ? "s" : ""} a person to look. Check the evidence in the precheck findings, then record what you found.</p>
    ${lastLine(last)}${form}</div>`;
}

// Draws the staff check box into el and makes its buttons work. After a check is saved, onSaved(row, outcome) is
// called (the host app reloads its reviews and redraws the page); without onSaved the box redraws itself.
export function mountStaffCheck(el, applicationId, { onSaved } = {}) {
  if (!el) return;
  const app = DB.appsById.get(applicationId);
  el.innerHTML = app ? staffCheckBox(app) : "";
  const form = el.querySelector("form.staff-check-form");
  if (!form) return;
  const err = form.querySelector(".form-err");
  const buttons = [...form.querySelectorAll("button[data-outcome]")];
  form.addEventListener("submit", e => e.preventDefault());
  form.addEventListener("click", async e => {
    const btn = e.target.closest("button[data-outcome]");
    if (!btn || btn.disabled) return;
    const outcome = btn.dataset.outcome;
    const me = account();
    const who = me || { full_name: form.reviewer_name?.value || "", job_role: form.reviewer_role?.value || "" };
    if (!me && String(who.full_name).trim().length < 2) { err.hidden = false; err.textContent = "Enter your name."; form.reviewer_name?.focus(); return; }
    err.hidden = true;
    const label = btn.textContent;
    buttons.forEach(b => (b.disabled = true));
    btn.textContent = "Saving…";
    try {
      const saved = await saveCheck(checkReview(app, outcome, form.comment?.value, who));
      if (onSaved) await onSaved(saved, outcome);
      else mountStaffCheck(el, applicationId);
    } catch (ex) {
      err.hidden = false; err.textContent = ex.message;
      buttons.forEach(b => (b.disabled = false));
      btn.textContent = label;
    }
  });
}

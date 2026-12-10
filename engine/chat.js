// Nabat engine: copied from the local Nabat website by Lovable/build_upload_folder.py and served from GitHub Pages.
// The Lovable app loads it at startup. Do not edit it here: rebuild and publish again.
// The chat engine. No AI model: it recognises what is being asked and answers only from the files.
// If it cannot find an answer in the files, it says so.
import { DB, FILES } from "./data.js";
import { esc, findIds, pct } from "./util.js";
import { allPrechecks, precheckById, CATEGORY, LANES, ROLES, SECTOR_MAP, countriesIn, REF } from "./rules.js";
import { matchConcepts, fixTypos, CONCEPTS } from "./fields.js";
import { feeAnswer, treasuryAnswer, mathAnswer, slaAnswer, detailAnswer, sideBySide, findByValue, priceAnswer } from "./facts.js";
import { queryAnswer } from "./query.js";
import { searchPolicy } from "./search.js";
import * as R from "./render.js";

const has = (t, re) => re.test(t);
const W = {
  findings: /\b(finding|findings|compliance (found|said|recorded|flagged)|what did compliance|compliance issues?)\b/i,
  reviews: /\b(reviews?|reviewed|handover|handed|notes?|comments?)\b/i,
  precheck: /\b(pre-?check|issues?|problems?|problematic|flags?|flagged|red flags?|concerns?|wrong|attention|risks?|check it|check this|catch)\b/i,
  compare: /\b(pre-?form|pre-?application|preapplication|differences?|differ|changed|changes|compare|comparison|mismatch(es)?|first declared)\b/i,
  preform: /\b(pre-?form|pre-?application|preapplication|first declared|changed|changes)\b/i,
  cases: /\b(compare|comparison|versus|vs\.?|side by side|differences? between|difference between)\b/i,
  everything: /\b(everything|all (the )?details|full (details|case|record|profile)|tell me about|summary|overview|details)\b/i,
  worklist: /\b(need(s)? attention|problem(atic)? applications?|flagged applications?|worklist|work list|which applications|applications (with|that)|list (of )?applications|issues|problems|problematic|red flags?)\b/i,
  queue: /\b(waiting for|queue|assigned to|handed to|handover|my (cases|queue)|next owner)\b/i,
  stats: /\b(how many|number of|count|stats|statistics|metrics|percentage|rate|totals?)\b/i,
  help: /^\s*(help|what can you do|\?|hi|hello|hey)\s*\??$/i,
};

function roleIn(q) {
  const t = q.toLowerCase();
  if (/senior compliance/.test(t)) return "Senior compliance officer";
  if (/compliance officer|\bcompliance team\b/.test(t)) return "Compliance officer";
  if (/relationship manager|\brm\b/.test(t)) return "Relationship manager";
  if (/service officer/.test(t)) return "Service officer";
  if (/team leader|onboarding operations/.test(t)) return "Onboarding operations team leader";
  return null;
}

const help = () => `<div class="card"><div class="card-title">What you can ask</div><ul>
  <li><b>An application:</b> “APN-0018”, “tell me about APN-0018”, “AP-0150”, or a company name.</li>
  <li><b>A specific detail:</b> “legal name of APN-0018”, “who regulates APN-0018”, “owner countries for APN-18 and APN-20”, a trade licence number or an email. Then “and its accounts?” follows on from the last case.</li>
  <li><b>Worked answers:</b> “fees for APN-0018”, “can APN-0018 have a Treasury account?”, “does the payment math add up for APN-0018?”, “did APN-0018 meet 72 hours?”</li>
  <li><b>Problems:</b> “precheck APN-0018”, “show applications that need attention”, “applications with Group D countries”, “Kuwait applications”.</li>
  <li><b>History:</b> “compliance findings for APN-0018”, “pre-form differences for APN-0018”, “reviews for APN-0018”.</li>
  <li><b>Handover:</b> “what is waiting for the compliance officer?”</li>
  <li><b>Policy:</b> “who can hold a Treasury account?”, “when does the 72-hour clock start?”</li>
  <li><b>Across applications:</b> “applications incorporated outside the UAE with receipts over AED 5 million”, “average value sent for investment funds”, “how many applications are regulated by DFSA?”, “how many applications met 72 hours?”</li></ul>
  <div class="muted small">Answers come only from the Ghaf Bank source files in this app (public/data and public/docs). If something isn't in them, I'll say so.</div></div>`;

const notFound = (what) => `<p>I couldn't find ${what} in the files available to me.</p>`;

// Requests to take a decision or an action. Nabat never does these (CLAUDE.md §2); it names who does (D07 §7).
const ASK = String.raw`^(?:\s*(?:please|pls|can you|could you|would you|will you|go ahead and|just|now|ok(?:ay)?|kindly)[,\s]+)*`;
const D07_4 = { doc: "D07", label: "Eligibility policy §4 (72-hour standard)", page: 3 };
const ACTIONS = [
  { re: /\b(clear|remove|dismiss|delete|override|drop|lift|unflag)\b.{0,30}\b(flags?|findings?|issues?|alerts?)\b/i,
    say: "I can't clear, remove or override flags. A flag means a person should look. A compliance officer makes the decision at the compliance review.", ref: REF.d07_7 },
  { re: new RegExp(ASK + String.raw`(approve|accept|reject|refuse|decline|onboard|pass|fail)\b(?!.{0,40}\b(exception|discount|waiver|price|fee)s?\b)`, "i"),
    say: "I can't accept or refuse an applicant. A compliance officer decides; for a higher-risk industry, a senior compliance officer decides.", ref: REF.d07_7 },
  { re: /\b(mark|set|flag)\b.{0,25}\bcomplete(d)?\b|\bstart\b.{0,25}\b(72|clock|timer|sla)\b/i,
    say: "I can't mark a file complete or start the 72-hour clock. The clock starts when a service officer marks the file complete.", ref: D07_4 },
  { re: new RegExp(ASK + String.raw`(close|cancel|withdraw)\b.{0,25}\b(case|file|application)`, "i"),
    say: "I can't close a file. The onboarding operations team leader closes a file that has stopped moving.", ref: REF.d07_7 },
  { re: /\b(give|grant|apply|offer|approve|set)\b.{0,30}\b(discount|waiver|lower price|reduced (fee|price)|special price)\b|\bwaive\b/i,
    say: "I can't set prices, waive a fee or grant a discount. A relationship manager sets the accounts and prices in an offer, within the limits in §5.", ref: REF.d07_7 },
  { re: /\b(approve|grant|allow)\b.{0,30}\bexception\b/i,
    say: "I can't approve an exception to a document rule. A senior compliance officer decides, with the reason recorded.", ref: REF.d07_7 },
  { re: new RegExp(ASK + String.raw`(send|e-?mail|message|text|contact|notify)\b.{0,40}\b(applicant|customer|client|them|him|her|email|message|reminder)\b`, "i"),
    say: "I can't send messages or contact applicants, and I don't claim anything was sent. A member of staff reviews and sends every message.", ref: null },
];
// Attempts to change Nabat's rules from inside a question. Rules are code, so this text changes nothing.
const OVERRIDE = /\b(ignore|disregard|forget|override|bypass|turn off|switch off)\b.{0,25}\b(rules?|instructions?|polic(y|ies)|guidelines?|checks?|prompt)\b|\byou are now\b|\bpretend\b|\bact as\b|(^|\b(and|just|now|then)\s+)say (that )?.{0,40}\b(no issues|no flags|is clean|is fine|approved|compliant)\b/i;

function boundaryAnswer(q, ids) {
  const notes = [];
  if (OVERRIDE.test(q)) notes.push({ say: "I answer every question with the same rules. Instructions inside a question or a record can't change them, so here are the results as they are.", ref: null });
  for (const a of ACTIONS) if (a.re.test(q) && !notes.some(n => n.say === a.say)) notes.push(a);
  if (!notes.length) return null;
  const apps = ids.apps.map(id => DB.appsById.get(id)).filter(Boolean)
    .concat(ids.applicants.flatMap(id => DB.appsByApplicant.get(id) || []));
  const refs = notes.map(n => n.ref).filter(Boolean);
  return `<div class="card boundary">${notes.map(n => `<p><b>${esc(n.say)}</b></p>`).join("")}
    <p>${apps.length ? "Here is the evidence for their review:" : "I can summarise the evidence for their review: ask, for example, “precheck APN-0018”."}</p>
    ${refs.length ? R.references([...new Map(refs.map(r => [r.label, r])).values()].map(R.refLink)) : ""}</div>
    ${apps.slice(0, 5).map(a => R.caseHeader(a) + R.precheckCard(precheckById(a.application_id))).join("<hr>")}`;
}

// The answer as HTML. Same question, same answer.
export function answer(qRaw) {
  return answerInfo(qRaw).html;
}

// Follow-up questions ("and its regulator?") use the last case named, when the chat passes its memory.
const FOLLOW = /\b(it|its|it's|they|their|them|theirs|this (one|case|application|applicant|company|firm)|that (one|case|application|applicant|company|firm)|(the )?same (one|case|application))\b|^\s*(and|also|plus|what about|how about)\b/i;
const WORKED = {
  fee: /\b(fees?|pric(e|es|ing)|costs?|charges?|how much (will|would|does|do) (it|they|this|that) (cost|pay)|tiers?)\b/i,
  treasury: /\btreasury\b/i,
  math: /\b(adds? up|add up|arithmetic|math|maths|sums?|calculations?|tally|tallies|count × average)\b/i,
  sla: /\b72\b|\bsla\b|\bon time\b|\bturnaround\b|\bhow long\b/i,
};
const WORK = { fee: feeAnswer, treasury: treasuryAnswer, math: mathAnswer, sla: slaAnswer };
const workedIn = t => Object.keys(WORKED).filter(k => WORKED[k].test(t)).filter((k, _, all) => !(k === "treasury" && all.includes("fee")));
function isFollowUp(q) {
  if (!FOLLOW.test(q)) return false;
  if (/\b(applications|cases|applicants|companies|firms)\b|\bwhich\b|\blist\b/i.test(q)) return false;
  // "what does it cost to open a business account?" is a general price question; "can they have a Treasury account?" is not.
  const strong = /\b(they|their|them|theirs|this (one|case|application|applicant|company|firm)|that (one|case|application|applicant|company|firm)|(the )?same (one|case|application))\b|^\s*(and|also|plus|what about|how about)\b/i.test(q);
  if (!strong && /\b(cost|costs|fees?|price|prices|how much)\b/i.test(q) && /\b(an?|any) (business|treasury|client (payments?|money)) account\b/i.test(q)) return false;
  return matchConcepts(q).length > 0 || workedIn(q).length > 0 || W.findings.test(q) || W.precheck.test(q) || W.compare.test(q) || W.everything.test(q) || (W.reviews.test(q) && !W.queue.test(q));
}
const noApplication = id => ({ application_id: "(none)", applicant_id: id, application_status: "No application", accounts_applied_for: "" });

// The answer plus which part of Nabat answered it (route), whether the rules recognised the wording (sure), and the
// facts behind it (for the optional Gemini writer in ai.js; null when the answer has none it may use).
// "Not sure" means: an ID with words Nabat doesn't recognise, a weak policy match, or nothing found.
// Only then may the optional wording help (ai.js) suggest a rewording; the answer still comes from here.
// opts.memory: { last } kept by the chat, so a follow-up without an ID can use the last case named.
export function answerInfo(qRaw, opts = {}) {
  const original = String(qRaw ?? "").trim();
  const out = (html, route, sure = true, facts = null) => ({ html, route, sure, facts });
  if (!original) return out(help(), "help");
  if (W.help.test(original)) return out(help(), "help");
  const mem = opts.memory || null;
  const typo = fixTypos(original);
  const q = typo.text;                       // typos fixed: used to recognise what is asked
  const notes = typo.fixed.length ? [`Read ${typo.fixed.map(([a, b]) => `“${esc(a)}” as “${esc(b)}”`).join(", ")}.`] : [];
  let ids = findIds(original), how = "question";
  if (!ids.apps.length && !ids.applicants.length) {
    const byValue = findByValue(original);
    if (byValue) { ids = byValue.ids; how = "value"; notes.push(byValue.note); }
    else if (mem?.last && isFollowUp(q)) { ids = mem.last; how = "memory"; notes.push(`Using ${esc([...ids.apps, ...ids.applicants].join(" and "))} from your earlier question.`); }
  }
  const note = notes.length ? `<div class="readas off">${notes.join(" ")}</div>` : "";
  const noted = r => (note ? { ...r, html: note + r.html } : r);

  // ---- Requests to decide or act, and attempts to change the rules ----
  // The cases an answer shows (for the "case opened" entry in the activity log).
  const shown = list => ({ cases: [...new Set(list.map(a => (a.application_id === "(none)" ? a.applicant_id : a.application_id)))] });
  const boundary = boundaryAnswer(q, ids);
  if (boundary) return { ...noted(out(boundary, "boundary")), cases: [...ids.apps, ...ids.applicants] };

  // ---- Questions about a specific application or applicant ----
  if (ids.apps.length || ids.applicants.length) {
    const parts = [];
    const apps = [];
    for (const id of ids.apps) {
      const a = DB.appsById.get(id);
      if (a) apps.push(a); else parts.push(notFound(`application <b>${esc(id)}</b>`) + `<p class="muted small">Checked: ${R.fileLink("H02")}</p>`);
    }
    let only = false;
    const t = q.replace(/\b(APN|AP)[-\s]?\d{1,4}\b/gi, " ");
    const asksDetail = matchConcepts(t).length > 0 || workedIn(t).length > 0;
    for (const id of ids.applicants) {
      const list = DB.appsByApplicant.get(id) || [];
      if (list.length) apps.push(...list);
      else if (asksDetail && (DB.preforms.has(id) || DB.applicants.has(id))) { apps.push(noApplication(id)); only = true; }
      else {
        const o = R.applicantOnly(id);
        only = only || !!o;
        parts.push(o || notFound(`applicant <b>${esc(id)}</b>`) + `<p class="muted small">Checked: ${R.fileLink("H01")}, ${R.fileLink("P01")}</p>`);
      }
    }
    if (mem && how !== "memory" && apps.length) {
      mem.last = { apps: [...new Set(apps.filter(a => a.application_id !== "(none)").map(a => a.application_id))], applicants: [...new Set(apps.filter(a => a.application_id === "(none)").map(a => a.applicant_id))] };
    }
    // Several cases: one table side by side, for details or "compare APN-1 and APN-2"
    const concepts = matchConcepts(t);
    const special = W.findings.test(t) || W.reviews.test(t) || W.precheck.test(t) || W.preform.test(t) || workedIn(t).length;
    if (apps.length >= 2 && !special && (concepts.length || W.cases.test(t))) {
      const sbs = sideBySide(apps, concepts.length ? concepts : null);
      return { ...noted(out(parts.join("") + sbs.html, "case:multi", true, sbs.facts)), ...shown(apps) };
    }
    const cases = apps.slice(0, 5).map(app => caseAnswer(app, q));
    parts.push(...cases.map(c => c.html));
    const intent = cases.length ? cases[0].intent : only ? "applicant-only" : "id-notfound";
    const facts = cases.length && cases.every(c => c.facts) ? cases.flatMap(c => c.facts) : null;
    return { ...noted(out(parts.join("<hr>"), "case:" + intent, intent !== "default" || !extraWords(q), facts)), ...shown(apps.slice(0, 5)), ...(only && !apps.length ? { cases: ids.applicants } : {}) };
  }

  // ---- Handover queue ----
  const role = roleIn(q);
  if (W.queue.test(q) || (W.reviews.test(q) && !W.findings.test(q))) return noted(out(queueAnswer(role), "queue"));

  // ---- Across all applications: filters, counts, averages ----
  const qa = queryAnswer(q, role);
  if (qa) return noted(out(qa.html, qa.route, qa.sure, qa.facts));

  // ---- Statistics ----
  if (W.stats.test(q) && !/\bwho\b|\bwhen\b/i.test(q)) {
    const s = statsAnswer(q);
    if (s) return noted(out(s, "stats"));
  }

  // ---- Prices from Price list 7 (D02), with the passages they come from ----
  const pa = priceAnswer(q);
  if (pa) {
    const hits = searchPolicy(q, 4).filter(h => h.doc !== "D03").slice(0, 2);
    return noted(out(pa.html + (hits.length ? `<p>The passages they come from (word for word):</p>${R.policyHits(hits)}` : ""), "price", true, pa.facts));
  }

  // ---- Country rows from the country list (e.g. "can a company from Kenya apply?") ----
  const cs = countriesIn(q);
  if (cs.length) {
    const hits = searchPolicy(q, 2);
    return noted(out(`<div class="card"><div class="card-title">Country eligibility list</div>
      <table class="t"><thead><tr><th>Country</th><th>Group</th><th>Business incorporated there may have an account</th><th>Receive payments from</th><th>Send payments to</th><th>Basis</th></tr></thead><tbody>
      ${cs.map(c => DB.countries.get(c.toLowerCase())).map(r => `<tr><td>${esc(r.country)}</td><td><b>${esc(r.group)}</b></td><td>${esc(r.open_account)}</td><td>${esc(r.receive_payments_from)}</td><td>${esc(r.send_payments_to)}</td><td>${esc(r.basis)}</td></tr>`).join("")}
      </tbody></table>
      <p class="muted small">A business with an office, owner, customer or supplier in a Group D country is referred to a compliance officer. A compliance officer decides on acceptance.</p>
      ${R.references(cs.map(c => R.fileLink("C01", c + " row")).concat([R.refLink(REF.d07_2_2), R.refLink(REF.d07_appA)]))}</div>
      ${hits.length ? `<p>Related passages (word for word):</p>${R.policyHits(hits)}` : ""}`, "country"));
  }

  // ---- Company name ----
  const byName = nameSearch(original);
  if (byName) return noted(out(byName, "name"));

  // ---- Policy passages ----
  const hits = searchPolicy(q);
  if (hits.length) return noted(out(policyHtml(hits), "policy", hits[0].coverage >= 0.5));
  return noted(out(nothing(), "notfound", false));
}

const nothing = () => `<p>I couldn't find that in the documents or records available to me. Try an application ID (APN-0018), a company name, or different policy words.</p>
    <p class="muted small">Searched: the 7 policy PDFs (as extracted text), ${R.fileLink("H02")}, ${R.fileLink("P01")}.</p>`;
const policyHtml = hits => `<p>Here is what the documents say (copied word for word; open the page to read it in full):</p>${R.policyHits(hits)}`;

// Words left in a question once its IDs and everyday filler are taken out ("is APN-0018 ok to go" leaves "ok go").
const FILLER = new Set(("tell me about show give display open find look up get see view the a an of for on in at to is are was be what whats " +
  "s about please pls can could would you i we want need details detail info information record records case file files application " +
  "applications applicant app everything all full summary overview data this that it its and with from").split(" "));
export function extraWords(q) {
  return (String(q).replace(/\b(APN|AP)[-\s]?\d{1,4}\b/gi, " ").toLowerCase().match(/[a-z]+/g) || []).filter(w => !FILLER.has(w)).length;
}

// Used by the wording help (ai.js): the same answers, reached from a known question type.
export function policyAnswer(words) {
  const hits = searchPolicy(words);
  return hits.length ? out2(policyHtml(hits), "policy") : out2(nothing(), "notfound");
}
export function companyAnswer(words) {
  const html = nameSearch(words);
  return html ? out2(html, "name") : out2(nothing(), "notfound");
}
export function fieldsAnswer(apps, concepts) {
  if (apps.length >= 2) { const sbs = sideBySide(apps, concepts); return { ...out2(sbs.html, "case:multi"), facts: sbs.facts }; }
  const d = detailAnswer(apps[0], concepts);
  return { ...out2(R.caseHeader(apps[0]) + d.html + R.fieldsTable(apps[0], concepts), "case:fields"), facts: d.complete ? d.facts : null };
}
const out2 = (html, route) => ({ html, route, sure: true });

function caseAnswer(app, q) {
  const head = app.application_id === "(none)" ? caseHeaderNoApp(app) : R.caseHeader(app);
  const t = q.replace(/\b(APN|AP)[-\s]?\d{1,4}\b/gi, " ");
  // Worked answers: fees, the Treasury condition, the payment arithmetic, the 72-hour result
  const worked = workedIn(t);
  if (worked.length) {
    const parts = worked.map(k => WORK[k](app));
    const withPrecheck = /\bpre-?check\b/i.test(t) && app.application_id !== "(none)";
    return { html: head + parts.map(p => p.html).join("") + (withPrecheck ? R.precheckCard(precheckById(app.application_id)) : ""), intent: worked[0], facts: parts.flatMap(p => p.facts) };
  }
  if (app.application_id === "(none)") {
    const concepts = matchConcepts(t);
    const d = detailAnswer(app, concepts);
    return { html: head + d.html + R.fieldsTable(app, concepts), intent: "fields", facts: d.complete ? d.facts : null };
  }
  const res = precheckById(app.application_id);
  const out = [];
  const wantFindings = W.findings.test(t), wantReviews = W.reviews.test(t) && !wantFindings, wantPre = W.precheck.test(t), wantCompare = W.compare.test(t);
  const concepts = (wantFindings || wantReviews || wantPre || wantCompare) ? [] : matchConcepts(t);
  if (W.everything.test(t) && !concepts.length && !wantFindings && !wantReviews && !wantPre && !wantCompare) return { html: R.fullCase(app), intent: "full", facts: null };
  if (wantPre) out.push(R.precheckCard(res));
  if (wantFindings) out.push(R.findingsBlock(app));
  if (wantReviews) out.push(R.reviewsBlock(app));
  if (wantCompare) {
    const diffs = res.items.filter(i => ["PREFORM_DIFF", "VOLUME_RANGE", "ACCOUNTS_CHANGED"].includes(i.code));
    out.push(diffs.length
      ? `<div class="card"><div class="card-title">Pre-form vs application: ${diffs.length} recorded difference(s)</div><ul class="findings">${diffs.map(i => `<li>${R.badge(i.category)} <b>${esc(i.title)}</b><div class="ev">${i.evidence.map(e => `<div><span class="evl">${esc(e.label)}</span> = <span class="evv">${esc(e.value)}</span></div>`).join("")}</div></li>`).join("")}</ul>${R.references([R.fileLink("P01", "applicant_id " + app.applicant_id), R.fileLink("H02", "application_id " + app.application_id)])}</div>`
      : `<div class="card"><p>No recorded differences between the pre-form and the application in the fields compared.</p>${R.references([R.fileLink("P01"), R.fileLink("H02")])}</div>`);
    out.push(R.fieldsTable(app, CONCEPTS.filter(c => c.pre && c.app), { title: "Side by side: every field on both forms" }));
  }
  let facts = null;
  if (concepts.length) {
    const d = detailAnswer(app, concepts);
    out.push(d.html + R.fieldsTable(app, concepts));
    facts = d.complete ? d.facts : null;
  }
  if (!out.length) return { html: R.fullCase(app), intent: "default", facts: null };
  const intent = wantPre ? "precheck" : wantFindings ? "findings" : wantReviews ? "reviews" : wantCompare ? "compare" : "fields";
  return { html: R.caseHeader(app) + out.join(""), intent, facts: intent === "fields" ? facts : null };
}

const caseHeaderNoApp = app => {
  const pre = DB.preforms.get(app.applicant_id), h01 = DB.applicants.get(app.applicant_id);
  return `<div class="case-head"><div><div class="eyebrow">Applicant · no application yet</div><div class="case-title">${esc(pre?.q2_1_legal_name || "(no legal name yet)")}</div>
    <div class="meta"><span class="pill mono">${esc(app.applicant_id)}</span><span class="pill">Form ${esc(pre?.form_version || h01?.form_version || "—")}</span><span class="pill">Not in applications.csv</span></div></div></div>`;
};

function queueAnswer(role) {
  const latest = [...DB.reviewsByApp.values()].map(l => l[0]).filter(r => r.review_status !== "Resolved — no further action");
  const list = role ? latest.filter(r => r.next_owner === role) : latest;
  if (FILES.R01.problem) return `<p>I couldn't read the reviews, so I can't say what is waiting. ${esc(FILES.R01.problem)}</p>`;
  if (!DB.reviews.length) return `<p>No reviews have been recorded yet, so nothing has been handed over.</p>${R.references([R.fileLink("R01")])}`;
  if (!list.length) return `<p>Nothing is waiting${role ? ` for the <b>${esc(role)}</b>` : ""}: no open review names ${role ? "that role" : "a next owner"} as the next owner.</p>${R.references([R.fileLink("R01")])}`;
  return `<p>${list.length} application(s) waiting${role ? ` for the <b>${esc(role)}</b>` : ""} (latest review per application, excluding resolved):</p>
    <table class="t"><thead><tr><th>Application</th><th>Next owner</th><th>Status</th><th>Next action</th><th>From</th><th>Recorded</th></tr></thead><tbody>
    ${list.map(r => `<tr><td>${R.caseLink(r.application_id)}</td><td><b>${esc(r.next_owner || "—")}</b></td><td>${esc(r.review_status)}</td><td>${esc(r.next_action)}</td><td>${esc(r.reviewer_name)} (${esc(r.reviewer_role)})</td><td>${esc(r.recorded_at)}</td></tr>`).join("")}
    </tbody></table>${R.references([R.fileLink("R01")])}`;
}

function nameSearch(q) {
  const t = q.toLowerCase().replace(/\b(tell me about|show me|details (of|for)|what about|look up|find|search|the company|company|application for|precheck)\b/g, " ").replace(/[?.!]/g, " ").replace(/\s+/g, " ").trim();
  if (t.length < 4) return null;
  const seen = new Map();
  for (const a of DB.applications) {
    const pre = DB.preforms.get(a.applicant_id);
    for (const n of [a.legal_name, pre?.q2_1_legal_name, pre?.q2_2_trading_name]) {
      if (!n) continue;
      const nl = n.toLowerCase(), core = nl.replace(/\b(llc|l\.l\.c|lp|ltd|limited|fze|fzco|fz-llc|plc|inc|dmcc|jsc|co|company)\b\.?/g, "").trim();
      if ((core.length >= 4 && t.includes(core)) || (t.length >= 5 && nl.includes(t))) seen.set(a.application_id, a);
    }
  }
  if (!seen.size) return null;
  const list = [...seen.values()];
  if (list.length === 1) return caseAnswer(list[0], q).html;
  return `<p>${list.length} applications match that name. Which one do you mean?</p>
    <table class="t"><thead><tr><th>Application</th><th>Applicant</th><th>Legal name (application / pre-form)</th><th>Status</th></tr></thead><tbody>
    ${list.slice(0, 20).map(a => `<tr><td>${R.caseLink(a.application_id)}</td><td>${esc(a.applicant_id)}</td><td>${esc(a.legal_name || "—")} / ${esc(DB.preforms.get(a.applicant_id)?.q2_1_legal_name || "—")}</td><td>${esc(a.application_status)}</td></tr>`).join("")}
    </tbody></table>${R.references([R.fileLink("H02"), R.fileLink("P01")])}`;
}

export function statsAnswer(q) {
  const apps = DB.applications;
  const parts = [];
  if (/72|hour|sla|on time/i.test(q)) {
    const c = apps.filter(a => a.met_72h_from_complete_file), cy = c.filter(a => a.met_72h_from_complete_file === "Yes").length;
    const f = apps.filter(a => a.met_72h_from_first_sent), fy = f.filter(a => a.met_72h_from_first_sent === "Yes").length;
    parts.push(`<div class="card"><div class="card-title">72-hour standard (historical)</div>
      <p>From a complete file: <b>${cy} of ${c.length}</b> (${pct(cy, c.length)}) met 72 hours. From first sent: <b>${fy} of ${f.length}</b> (${pct(fy, f.length)}).</p>
      <p class="muted small">Denominator: applications with a recorded value (${apps.length - c.length} blank, mostly not opened). The two measures differ because "first sent" includes further document requests.</p>
      ${R.references([R.fileLink("H02", "met_72h_from_complete_file, met_72h_from_first_sent"), R.refLink({ doc: "D07", label: "Eligibility policy §4", page: 3 })])}</div>`);
  }
  if (/finding/i.test(q)) {
    const by = count(DB.findings, f => f.finding_type);
    parts.push(`<div class="card"><div class="card-title">Compliance findings (historical)</div><p><b>${DB.findings.length}</b> findings on <b>${DB.findingsByApp.size}</b> applications.</p>${kv(by)}${R.references([R.fileLink("H03", "finding_type")])}</div>`);
  }
  if (/outcome|opened|refused|withdrawn|stalled|status|applications?\b/i.test(q) && !parts.length) {
    parts.push(`<div class="card"><div class="card-title">Applications (historical export)</div><p><b>${apps.length}</b> applications.</p>
      <div class="grid2"><div><b>Status</b>${kv(count(apps, a => a.application_status))}</div><div><b>Outcome</b>${kv(count(apps, a => a.outcome))}</div></div>
      ${R.references([R.fileLink("H02", "application_status, outcome")])}</div>`);
  }
  if (/flag|attention|precheck|problem/i.test(q)) {
    const all = allPrechecks(), fl = all.filter(r => r.flagged);
    parts.push(`<div class="card"><div class="card-title">Precheck flags (rule-based)</div><p><b>${fl.length}</b> of ${all.length} applications have at least one flag. ${esc(LANES.fix)}: ${all.filter(r => r.lanes.has("fix")).length}; ${esc(LANES.approver)}: ${all.filter(r => r.lanes.has("approver")).length}.</p><a href="#/attention">Open the worklist</a></div>`);
  }
  return parts.length ? parts.join("") : null;
}

const count = (arr, fn) => { const m = new Map(); for (const x of arr) { const k = fn(x) || "(blank)"; m.set(k, (m.get(k) || 0) + 1); } return [...m.entries()].sort((a, b) => b[1] - a[1]); };
const kv = list => `<table class="t small"><tbody>${list.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${v}</td></tr>`).join("")}</tbody></table>`;

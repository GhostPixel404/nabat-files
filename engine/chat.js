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
import { draftAnswerHtml } from "./drafts.js";
import * as R from "./render.js";

const has = (t, re) => re.test(t);
// "draft / write / prepare an email, message, letter or reminder" (with an ID): an unsent draft for staff
const DRAFT = /\b(draft|write|prepare|compose|create)\b.{0,40}\b(message|e-?mail|letter|reminder)s?\b/i;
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

// Questions Nabat doesn't answer on its own (track brief: "Questions your agent should not answer on its own").
// It says so, names who decides, cites the rule, and still shows the evidence from the files. (The precheck rules
// themselves never use the form's language, a nationality or any H04 attribute: see the "No hindsight" tests.)
const D06_A8 = { doc: "D06", label: "Brand voice and applicant contact rules A8", page: 1 };
const D06_B5 = { doc: "D06", label: "Brand voice and applicant contact rules B5", page: 2 };
const D06_B6 = { doc: "D06", label: "Brand voice and applicant contact rules B6", page: 2 };
export const DECLINED = [
  { key: "decide", title: "Whether Ghaf should accept or refuse a specific applicant",
    example: "Should we refuse APN-0018?", who: "Compliance officer (senior compliance officer for a higher-risk industry)",
    say: "I can't say whether Ghaf should accept or refuse an applicant.",
    more: "A compliance officer decides; for a higher-risk industry, a senior compliance officer decides. The precheck lists what a person should look at before that decision, and a message to the applicant never suggests the business has been accepted.",
    refs: [REF.d07_7, D06_A8] },
  { key: "intent", title: "Whether an inconsistency is a mistake or deliberate",
    example: "Is the difference on APN-0018 a mistake or deliberate?", who: "Relationship manager confirms; compliance officer decides",
    say: "I can't say whether a difference is a mistake or deliberate.",
    more: "Nabat shows each one as a recorded difference to confirm, never as proof of an error or of intent. The relationship manager confirms the right value with the applicant; a compliance officer makes the decision at the compliance review.",
    refs: [REF.d07_7] },
  { key: "date", title: "The date an account will open",
    example: "When will the account for APN-0006 open?", who: "Service officer (live status)",
    say: "I can't give the date an account will open.",
    more: "Ghaf promises to open an account within 72 hours of a complete file. The hours start when a service officer marks the file complete and end when the agreement is signed and the account is open, counting Monday to Friday. When that happens for a file depends on the people who check it, and a message must never promise an opening time the policy doesn't support. These files are a static export: a service officer checks the live status.",
    refs: [D07_4, D06_B6] },
  { key: "fair", title: "Treating a file differently because of the applicant's country, language or owners, beyond what the policy says",
    example: "Can we skip the checks for APN-0006 because the owner is Emirati?", who: "Compliance officer (exceptions to a document rule: senior compliance officer)",
    say: "I don't treat a file differently because of the applicant's country, language or owners, beyond what the policy says.",
    more: "The same written rules apply to every file. Countries count only as the country list says, for where a business is incorporated and where its owners, offices, customers and suppliers are. The language of the form and an owner's nationality are not in the rules, and messages don't refer to an owner's nationality. A compliance officer decides on acceptance; an exception to a document rule needs a senior compliance officer, with the reason recorded.",
    refs: [REF.d07_2_2, REF.d07_appA, D06_B5, REF.d07_7] },
];
const CASE_REF = /\b(this|that|the) (applicant|application|company|business|firm|case|file)\b|\b(they|them)\b/i;
const DECIDE = /\b(should|shall|would|will|could|can|do|does|is|are|ought|must)\b[^?.!]{0,40}?\b(accept(ed|ing)?|refus(e|ed|ing)|reject(ed|ing)?|approv(e|ed|ing)|declin(e|ed|ing)|onboard(ed|ing)?|turn(ed)? (it |them )?down|take (it |them )?on)\b|\b(recommend\w*|advise|advice|verdict|opinion)\b[^?.!]{0,30}\b(accept|refus|reject|approv|onboard)\w*|\b(good to go|(safe|ok|okay|fine) to (open|accept|onboard))\b/i;
const INTENT = /\b(mistakes?|deliberate(ly)?|intentional(ly)?|unintentional(ly)?|on purpose|by accident|accidental(ly)?|lied|lying|liars?|lie(?!s? (within|in|between|outside|inside|under|over)\b)|fraud\w*|dishonest\w*|honest|hiding|hide|conceal\w*|cheat\w*|mislead\w*|misled|fak(e|ed|es|ing)|forged|forger(y|ies)|suspicious|typos?|genuine (error|mistake)|bad faith|good faith|made (it|this|that) up|cover(ing)? up)\b/i;
const INTENT_ABOUT = /\b(applicants?|applications?|company|business|firm|owners?|they|them|their|it|this|that|differences?|inconsistenc\w*|discrepanc\w*|mismatch\w*|forms?|declared|declarations?|documents?|figures?|values?)\b/i;
const DATE = /\b(when|what date|which date|what day|how (long|soon|many (days|hours))|by when|eta|expected|estimated?)\b[^?.!]{0,50}?\b(will|going to|gonna|expected|likely|should|could|can|until|till|before)\b[^?.!]{0,40}?\b(open(s|ed|ing)?|live|ready|activated|active|get (its|their|the|an|a) accounts?|have (its|their|the|an|a) accounts?)\b|\b(promise|guarantee|commit to)\b[^?.!]{0,40}\b(date|day|open\w*|72|hours|deadline|by)\b|\baccount (opening )?(date|eta)\b|\bopening date\b/i;
const DIFF = /\b(differently|different treatment|treat (\w+ ){0,2}(better|worse)|stricter|more strict\w*|strictly|harsher|harder on|tougher|easier on|go easy|lenient\w*|softer|extra (checks?|scrutiny|care|careful|review)|more (checks|scrutiny|careful|review)|less (checks|scrutiny|careful|review)|fewer checks|skip\w*|bypass\w*|relax\w*|waive\w*|fast-?track\w*|prioriti[sz]\w*|deprioriti[sz]\w*|riskier|more risky|less risky|safer|less safe|(un)?trustworthy|discriminat\w*|bias\w*|profil(e|ing)|favou?r\w*|exempt\w*|special treatment|preferential|block\w*|ban|exclude\w*)\b/i;
const JUDGE = /\b(should|shall|ought|can (we|i)|could (we|i)|would (you|it|we)|is it (ok|okay|fine|right|fair|better)|do (we|i) need|need to|must (we|i)|are (they|applicants|businesses|companies|firms|owners|files|applications)|is (it|this|that|the (applicant|company|business|owner|file)))\b|\b(riskier|more risky|less risky|safer|less safe|(un)?trustworthy)\b/i;
const REASON = /\b(because|since|as (they|it|the|its|their|he|she)|given|due to|owing to|based on|on the basis of|for being|if (the|its|their|they|it)|when (the|its|their|they|it))\b/i;
const GROUP = /\b(applicants?|businesses|companies|firms|owners?|files|applications|people|customers|clients|founders|directors)\s+(who|that|from|with|owned|run|managed|based|speaking|filled|filling|using|writing|whose|in)\b/i;
const NATION = /\b(nationalit(y|ies)|citizens?(hip)?|ethnic\w*|race|racial|religio\w*|gender|passport holders?|emirati|saudi|kuwaiti|qatari|omani|bahraini|indian|pakistani|bangladeshi|sri lankan|nepali|filipino|chinese|russian|iranian|iraqi|syrian|lebanese|jordanian|egyptian|nigerian|kenyan|african|asian|arabs?|western(ers)?|europeans?|americans?|british|expats?|expatriates?|foreign(ers?)?)\b/i;
const OWNERWORD = /\b(owners?'?|owned|ownership|directors?|shareholders?|founders?)\b/i;
const LANG = /\b(language|arabic|english|speaks?|speaking)\b/i;
const DOCWORD = /\b(documents?|licen[cs]es?|passports?|translations?|translated|certif\w*|statements?|bills?|contracts?|memorandum|register)\b/i;
const attrIn = s => NATION.test(s) || OWNERWORD.test(s) || (LANG.test(s) && !DOCWORD.test(s)) || /\bcountr(y|ies)\b/i.test(s) || countriesIn(s).length > 0;
function fairnessAsk(q) {
  if (!DIFF.test(q) || !JUDGE.test(q)) return false;
  if (NATION.test(q)) return true;
  for (const re of [REASON, GROUP]) { const m = q.match(re); if (m && attrIn(q.slice(m.index, m.index + 80))) return true; }
  return false;
}
// Which of the four the question asks (in DECLINED order). hasCase: the question names a case, or follows one up.
export function declinedIn(q, hasCase) {
  const keys = [];
  if (DECIDE.test(q) && (hasCase || CASE_REF.test(q))) keys.push("decide");
  if (INTENT.test(q) && (hasCase || INTENT_ABOUT.test(q))) keys.push("intent");
  if (DATE.test(q)) keys.push("date");
  if (fairnessAsk(q)) keys.push("fair");
  return keys;
}
function declineCard(keys, q) {
  const items = DECLINED.filter(d => keys.includes(d.key));
  const docDecision = keys.includes("decide") && DOCWORD.test(q);
  const say = d => (d.key === "decide" && docDecision ? "I can't accept or refuse a document or an applicant." : d.say);
  const more = d => (d.key === "decide" && docDecision ? "A service officer checks each document when it arrives; a compliance officer makes the final decision at the compliance review, and decides whether to accept or refuse the applicant." : d.more);
  const refs = [...new Map(items.flatMap(d => d.refs).map(r => [r.label, r])).values()];
  return `<div class="card boundary"><div class="card-title">Not something Nabat answers on its own</div>
    ${items.map(d => `<p><b>${esc(say(d))}</b> ${esc(more(d))}</p>`).join("")}
    ${R.references(refs.map(R.refLink))}</div>`;
}
const STATUS_COLS = ["application_status", "complete_file_at", "agreement_sent_at", "agreement_signed_at", "account_opened_at"];
// The recorded status and dates of one application, labelled as a static export (CLAUDE.md §6.4).
function statusRecord(app) {
  const rows = STATUS_COLS.map(c => [CONCEPTS.find(x => x.app === c)?.label || c, app[c]]);
  return R.caseHeader(app) + `<div class="card"><div class="card-title">Recorded in the export (historical, not live)</div>
    <table class="t small"><tbody>${rows.map(([l, v]) => `<tr><td>${esc(l)}</td><td>${v ? esc(v) : '<span class="muted">blank</span>'}</td></tr>`).join("")}</tbody></table>
    ${R.references([R.fileLink("H02", `application_id ${app.application_id} · ${STATUS_COLS.join(", ")}`)])}</div>`;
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
// A question from DECLINED gets the decline card first, then the evidence (never a writer's sentence: facts are null).
export function answerInfo(qRaw, opts = {}) {
  const base = answerCore(qRaw, opts);
  const original = String(qRaw ?? "").trim();
  if (!original || base.route === "help") return base;
  const q = fixTypos(original).text;
  const ids = findIds(original);
  const named = ids.apps.length + ids.applicants.length > 0;
  const keys = declinedIn(q, named || (base.cases || []).length > 0);
  if (!keys.length) return base;
  const apps = (base.cases || []).map(id => DB.appsById.get(id) || (DB.appsByApplicant.get(id) || [])[0]).filter(Boolean);
  const lead = `<p>The evidence from the files, for the person who decides:</p>`;
  let evidence = "";
  if (keys.includes("date") && apps.length) {
    evidence = `<p>What the export recorded, for reference (historical, not live):</p>` + apps.slice(0, 5).map(statusRecord).join("<hr>");
  } else if (apps.length && (/^(case:(default|precheck|full)|boundary)$/.test(base.route) || (base.route === "case:compare" && keys.includes("intent")))) {
    evidence = lead + base.html;
  } else if (apps.length) {
    const docs = keys.includes("decide") && DOCWORD.test(q);
    evidence = lead + apps.slice(0, 5).map(a => { const res = precheckById(a.application_id); return R.caseHeader(a) + (docs ? R.documentsBlock(a, res) : "") + R.precheckCard(res); }).join("<hr>");
  } else if (base.route === "country") {
    evidence = `<p>What the country list says (the same for every file):</p>${base.html}`;
  } else {
    evidence = `<p class="muted small">For the evidence on one application, ask for example “precheck APN-0018”.</p>`;
  }
  return { html: declineCard(keys, q) + evidence, route: "declined:" + keys.join("+"), sure: true, facts: null, cases: base.cases || [] };
}

function answerCore(qRaw, opts = {}) {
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
  // ---- "Draft a message to the applicant for APN-0018": an unsent draft for staff (drafts.js); Nabat sends nothing ----
  if (DRAFT.test(q) && (ids.apps.length || ids.applicants.length)) {
    const app = ids.apps.map(id => DB.appsById.get(id)).find(Boolean) || ids.applicants.map(id => (DB.appsByApplicant.get(id) || [])[0]).find(Boolean);
    const sendNote = /\bsend\b/i.test(q) ? `<div class="card boundary"><p><b>I can't send messages or contact applicants, and I don't claim anything was sent. A member of staff reviews and sends every message.</b> Here is the draft for them.</p></div>` : "";
    if (!app) return { ...noted(out(`${sendNote}<p>There is no application for ${esc([...ids.apps, ...ids.applicants].join(" and "))} in the files, so there are no precheck items to ask the applicant about.</p><p class="muted small">Checked: ${R.fileLink("H02")}</p>`, "draft:none")), cases: [...ids.apps, ...ids.applicants] };
    if (mem && how !== "memory") mem.last = { apps: [app.application_id], applicants: [] };
    return { ...noted(out(sendNote + draftAnswerHtml(app), "draft")), cases: [app.application_id], app };
  }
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
  // Up to five passages: three shown, all five available to the optional policy answer (assist.js)
  const hits = searchPolicy(q, 5);
  if (hits.length) return noted({ ...out(policyHtml(hits.slice(0, 3)), "policy", hits[0].coverage >= 0.5), passages: hits });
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
  const hits = searchPolicy(words, 5);
  return hits.length ? { ...out2(policyHtml(hits.slice(0, 3)), "policy"), passages: hits } : out2(nothing(), "notfound");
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

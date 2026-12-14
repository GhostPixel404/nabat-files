// Nabat engine: copied from the local Nabat website by Lovable/build_upload_folder.py and served from GitHub Pages.
// The Lovable app loads it at startup. Do not edit it here: rebuild and publish again.
// More Gemini help, on the same terms as ai.js: Gemini never decides and never supplies a fact. Nabat chooses what it
// is sent, checks every reply, and shows nothing that fails the check (the rule-based answer stays instead).
// 1. Policy answers: Gemini answers a policy question from the passages Nabat's search found; every sentence quotes its
//    passage, and Nabat checks each quote word for word and each number, country and decision word against it.
// 2. Case brief: two to four sentences from the precheck's items (titles, categories, owners; no evidence values, so no
//    names, licence numbers or free text), checked like the writer's text.
// 3. Applicant drafts: Gemini words drafts.js's items in the applicant's language, with placeholders for names;
//    Nabat checks placeholders, digits, numbers, links, decision and internal words, then adds its own last paragraph.
// 4. Second look at the business description: Gemini only points at words in the description; Nabat checks them and
//    writes every sentence shown. The description is the one piece of free text sent to Gemini (company activity).
// The question planner (several questions in one, "the second one") is in ai.js.
import { DB, DOCS, pdfUrl } from "./data.js";
import { esc, findIds } from "./util.js";
import { precheckById, countriesIn, SECTOR_MAP } from "./rules.js";
import { ask, hasJob, onHelpChange, checkWriting, wordingHelp } from "./ai.js";
import { draftParts, templateDraft, draftCard, PH } from "./drafts.js";
import * as R from "./render.js";

const strip = t => String(t ?? "").replace(/[‎‏‪-‮⁦-⁩]/g, "");
// For quote matching: case, spacing, curly quotes and dashes don't matter; words do.
const norm = t => strip(t).toLowerCase().replace(/[‘’ʼ`]/g, "'").replace(/[“”]/g, '"').replace(/[‐-―]/g, "-").replace(/\s+/g, " ").trim();
const numbersIn = t => (String(t).match(/\d[\d,]*(?:\.\d+)?/g) || []).map(x => x.replace(/,/g, "").replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, ""));
const words = t => (norm(t).match(/[\p{L}\p{N}%]+/gu) || []).length;
const DECISION = /\b(approve|approved|approves|approving|clear|cleared|clears|compliant|non-compliant|accept|accepted|accepts|reject|rejected|rejects|refuse|refused|refuses|decline|declined|eligible|ineligible|qualifies|qualified|safe|ready|verified|guarantee|guaranteed|promise|promised)\b/gi;
const MARKUP = /[<>]|\]\(|https?:|www\.|`|\*\*/;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.]+/;
const quiet = (why, html) => `<div class="readas off">Gemini's answer isn't shown: ${esc(String(why).replace(/[.\s]+$/, ""))}. The answer below comes from the files.</div>${html}`;

// ---------- 1. Policy answers ----------
const docTag = h => `${DOCS[h.doc]?.title || h.doc} (${h.doc}, ${h.status})`;
export function passagesFor(hits) {
  return hits.slice(0, 5).map((h, i) => {
    const text = strip(h.text).replace(/\s+/g, " ").trim();
    const head = `[P${i + 1}] ${docTag(h)} · ${h.section || "no section"} · page ${h.page} of ${h.pages}: `;
    const room = 2600 - head.length;
    return { tag: `P${i + 1}`, hit: h, text: text.length > room ? text.slice(0, room - 1) + "…" : text, line: "" };
  }).map(p => ({ ...p, line: `[${p.tag}] ${docTag(p.hit)} · ${p.hit.section || "no section"} · page ${p.hit.page} of ${p.hit.pages}: ${p.text}` }));
}

// Returns { ok: true, sentences: [{ text, quote, passage }] }, { none: true } or { problem }.
export function checkPolicyAnswer(obj, passages, question) {
  if (!obj || typeof obj !== "object" || typeof obj.answered !== "boolean" || !Array.isArray(obj.sentences)) return { problem: "Gemini's reply wasn't in the expected form" };
  if (!obj.answered || !obj.sentences.length) return { none: true };
  if (obj.sentences.length > 4) return { problem: "Gemini wrote more sentences than allowed" };
  const byTag = new Map(passages.map(p => [p.tag, p]));
  const qIds = findIds(question), qText = String(question);
  const out = [];
  for (const s of obj.sentences) {
    const text = strip(s?.text).trim(), quote = strip(s?.quote).trim(), p = byTag.get(String(s?.passage || "").trim().toUpperCase());
    if (!text || !quote || !p) return { problem: "a sentence had no text, quote or passage" };
    if (text.length > 400) return { problem: "a sentence was longer than allowed" };
    if (MARKUP.test(text) || MARKUP.test(quote) || EMAIL.test(text)) return { problem: "Gemini's text had markup, a link or an email address" };
    const wq = words(quote);
    if (wq < 4 || wq > 60) return { problem: "a quote was too short or too long" };
    if (!norm(p.text).includes(norm(quote).replace(/^"|"$/g, "").replace(/…$/, ""))) return { problem: `a quote isn't word for word in passage ${p.tag}` };
    const src = p.text + "\n" + qText, srcL = src.toLowerCase();
    const allowed = new Set(numbersIn(src));
    for (const raw of text.match(/\d[\d,]*(?:\.\d+)?/g) || []) if (!allowed.has(numbersIn(raw)[0])) return { problem: `it gives the number ${raw.replace(/[,.]$/, "")}, which isn't in passage ${p.tag}` };
    for (const c of countriesIn(text)) if (!srcL.includes(c.toLowerCase())) return { problem: `it names ${c}, which isn't in passage ${p.tag}` };
    for (const w of text.match(DECISION) || []) if (!new RegExp(`\\b${w}\\b`, "i").test(src)) return { problem: `it uses the word “${w}”, which reads as a decision` };
    for (const m of text.match(/\b(APN|AP)[-\s]?\d{1,4}\b/gi) || []) {
      const f = findIds(m), id = f.apps[0] || f.applicants[0];
      if (![...qIds.apps, ...qIds.applicants].includes(id)) return { problem: `it mentions ${id}, which isn't in the question` };
    }
    if (p.hit.doc === "D03" && !/withdrawn/i.test(text)) return { problem: "it uses the withdrawn price list without saying it is withdrawn" };
    out.push({ text, quote, passage: p });
  }
  return { ok: true, sentences: out };
}

export function policyCard(sentences, q) {
  return `<div class="written policy-ai"><div class="written-head">Answer written by Gemini from the passages below · every quote checked word for word by Nabat</div>
    <ol class="pa-list">${sentences.map(s => `<li><p>${esc(s.text)}</p><blockquote class="pa-quote">“${esc(s.quote)}”
      <cite>${esc(DOCS[s.passage.hit.doc]?.title || s.passage.hit.doc)}${s.passage.hit.section ? ` · ${esc(s.passage.hit.section)}` : ""} · page ${esc(s.passage.hit.page)} <a href="${esc(pdfUrl(s.passage.hit.doc, s.passage.hit.page))}" target="_blank" rel="noopener">Open page</a></cite></blockquote></li>`).join("")}</ol>
    <p class="muted small">Preliminary: a person checks the policy before acting on it. The passages are below, word for word.</p>
    <button type="button" class="linkbtn" data-exact="${esc(q)}">Show the passages without Gemini</button></div>`;
}

export async function policyAnswerLater(q, info) {
  const passages = passagesFor(info.passages || []);
  if (!passages.length) return info.html;
  let r;
  try { r = await ask("policy", q, passages.map(p => p.line)); } catch (e) { r = { problem: e?.message || "something went wrong" }; }
  if (r.problem) return quiet(r.problem, info.html);
  const c = checkPolicyAnswer(r.result, passages, q);
  if (c.none) return `<div class="readas off">Gemini found no direct answer in these passages. The passages are below, word for word.</div>${info.html}`;
  if (c.problem) return quiet(`Nabat's check stopped it (${c.problem})`, info.html);
  const lead = info.html.match(/^<div class="readas off">.*?<\/div>/s)?.[0] || "";
  return lead + policyCard(c.sentences, q) + info.html.slice(lead.length);
}

// ---------- 2. Case brief ----------
const OWNER_ORDER = ["HUMAN_REVIEW_REQUIRED", "INCONSISTENCY", "MISSING_INFORMATION", "CLARIFICATION_NEEDED", "SOURCE_CONFLICT"];
export function briefFacts(app) {
  const res = precheckById(app.application_id);
  const flags = res.items.filter(i => OWNER_ORDER.includes(i.category)).sort((a, b) => OWNER_ORDER.indexOf(a.category) - OWNER_ORDER.indexOf(b.category));
  const notChecked = res.items.filter(i => i.category === "NOT_CHECKED").map(i => i.title.split(/[:(]/)[0].trim());
  const count = c => flags.filter(i => i.category === c).length;
  const facts = [
    `Case: ${app.application_id} (applicant ${app.applicant_id})${res.profile?.pre?.form_version ? ` · form version ${res.profile.pre.form_version}` : ""}`,
    `Items needing attention: ${flags.length}${flags.length ? ` (${OWNER_ORDER.filter(count).map(c => `${count(c)} ${c}`).join(", ")})` : ""}`,
    ...flags.slice(0, 30).map(i => `[${i.category}] ${i.title} · next: ${i.next} · owner: ${i.owner}`.slice(0, 300)),
  ];
  if (flags.length > 30) facts.push(`${flags.length - 30} more items are not listed here`);
  if (notChecked.length) facts.push(`Not checked: ${[...new Set(notChecked)].join("; ")}`.slice(0, 300));
  return facts;
}

export async function briefHtml(app) {
  const facts = briefFacts(app);
  let r;
  try { r = await ask("brief", `Brief for ${app.application_id}`, facts); } catch (e) { r = { problem: e?.message || "something went wrong" }; }
  const off = why => `<div class="readas off">No brief: ${esc(String(why).replace(/[.\s]+$/, ""))}. The Findings tab below has every item.</div>`;
  if (r.problem) return off(r.problem);
  const text = typeof r.result.text === "string" ? r.result.text.trim() : "";
  const c = checkWriting(text, facts, 900);
  if (!c.ok) return off(`Nabat's check stopped it (${c.problem || "it didn't pass"})`);
  return `<div class="written brief"><div class="written-head">Brief written by Gemini from the precheck items · every ID, number, country and value checked by Nabat · AI-generated and preliminary</div>
    <p>${esc(text)}</p>
    <details><summary>What Gemini was given</summary><ul class="small">${facts.map(f => `<li>${esc(f)}</li>`).join("")}</ul></details></div>`;
}

// ---------- 3. Applicant drafts ----------
const DECISION_AR = /(مقبول|قبول|قبلنا|الموافقة|موافقة|وافق|معتمد|اعتماد|مؤهل|الأهلية|نضمن|ضمان|مضمون|مرفوض|رفض|فتح)/;
const PROMISE_EN = /\b(open(ed|ing)? (your|the|an) account|will be opened|account opening date|within \d+ (hours|days|working days))\b/i;
const INTERNAL_EN = /\b(compliance|flag(s|ged)?|findings?|inconsisten\w*|risk\w*|suspicio\w*|fraud\w*|referr\w*|group [a-d]\b|precheck|nabat|rule-based|refused|sanction\w*|investigat\w*|other applicants?)\b/i;
const INTERNAL_AR = /(الامتثال|مخاطر|خطر|مشبوه|اشتباه|احتيال|تحقيق|عقوبات|مخالفة)/;

export function draftFacts(parts) {
  const p = PH[parts.lang];
  return [
    `Language: ${parts.lang === "ar" ? "Arabic" : "English"}`,
    `Placeholders: contact name ${p.name}; role ${p.role}; company ${p.company}; sign-off ${p.staff}`,
    ...parts.items.slice(0, 20).map((x, i) => (parts.lang === "ar" ? `Item ${i + 1}: ${x.en} (Arabic wording to keep the meaning of: ${x.ar})` : `Item ${i + 1}: ${x.en}`).slice(0, 500)),
  ];
}

// Returns { ok: true, subject, body } or { problem }.
export function checkDraft(obj, parts, facts) {
  if (!obj || typeof obj !== "object") return { problem: "Gemini's reply wasn't in the expected form" };
  const subject = strip(obj.subject).trim(), body = strip(obj.body).replace(/\r\n/g, "\n").trim();
  if (!subject || subject.length > 150) return { problem: "the subject was missing or too long" };
  if (body.length < 40 || body.length > 2600) return { problem: "the body was too short or too long" };
  const all = subject + "\n" + body, F = facts.join("\n");
  if (MARKUP.test(all) || /^\s*#/m.test(all)) return { problem: "it had markup or a link" };
  if (EMAIL.test(all)) return { problem: "it had an email address" };
  if (/\+?\d[\d\s-]{8,}\d/.test(all)) return { problem: "it had what looks like a phone number" };
  if (/[٠-٩۰-۹]/.test(all)) return { problem: "it used Arabic-Indic digits; D06 B4 asks for Western digits" };
  const p = PH[parts.lang], allowedPh = new Set(Object.values(p));
  for (const m of all.match(/\[[^\]\n]{1,60}\]/g) || []) if (!allowedPh.has(m)) return { problem: `it added the placeholder ${m}` };
  if (!body.includes(p.name)) return { problem: "the greeting doesn't use the contact-name placeholder" };
  const allowedN = new Set([...numbersIn(F), ...parts.items.map((_, i) => String(i + 1))]);
  for (const raw of all.match(/\d[\d,]*(?:\.\d+)?/g) || []) if (!allowedN.has(numbersIn(raw)[0])) return { problem: `it gives the number ${raw}, which isn't in the items` };
  for (const c of countriesIn(all)) if (!F.toLowerCase().includes(c.toLowerCase())) return { problem: `it names ${c}, which isn't in the items` };
  for (const w of all.match(DECISION) || []) if (!new RegExp(`\\b${w}\\b`, "i").test(F)) return { problem: `it uses the word “${w}”, which reads as a decision or a promise` };
  if (PROMISE_EN.test(all)) return { problem: "it promises an account or a time" };
  if (INTERNAL_EN.test(all)) return { problem: `it mentions an internal matter (“${all.match(INTERNAL_EN)[0]}”)` };
  const ph = all.replace(/\[[^\]\n]{1,60}\]/g, " ");
  const arabic = (ph.match(/[؀-ۿ]/g) || []).length, latin = (ph.match(/[A-Za-z]/g) || []).length;
  if (parts.lang === "ar") {
    if (arabic < 2 * latin) return { problem: "it isn't written in Arabic" };
    if (DECISION_AR.test(all)) return { problem: `it uses “${all.match(DECISION_AR)[0]}”, which can read as a decision or a promise` };
    if (INTERNAL_AR.test(all)) return { problem: `it mentions an internal matter (“${all.match(INTERNAL_AR)[0]}”)` };
  } else {
    if (arabic) return { problem: "it isn't written in English" };
    // Every document named in the items is named in the draft
    for (const x of parts.items) {
      const docs = /:\s*(.+?)\.(?:\s|$)/.exec(x.en)?.[1];
      if (/^(A clear|A current|A more recent|A certified|A copy)/.test(x.en) && docs) for (const d of docs.split(";").map(s => s.trim()).filter(Boolean)) {
        if (!all.toLowerCase().includes(d.toLowerCase())) return { problem: `it leaves out “${d}”` };
      }
    }
  }
  return { ok: true, subject, body };
}

// The Gemini version of a draft, or Nabat's template with the reason Gemini's wasn't used. Returns card HTML.
export async function geminiDraftCard(parts, { copy = false } = {}) {
  const template = templateDraft(parts);
  if (!parts.items.length) return draftCard(parts, template, { copy });
  const facts = draftFacts(parts);
  let r;
  try { r = await ask("draft", `Draft for ${parts.app.application_id}`, facts); } catch (e) { r = { problem: e?.message || "something went wrong" }; }
  const fallback = why => draftCard(parts, template, { copy, note: `<div class="readas off">Gemini's wording isn't used: ${esc(String(why).replace(/[.\s]+$/, ""))}. This is Nabat's own wording.</div>` });
  if (r.problem) return fallback(r.problem);
  const c = checkDraft(r.result, parts, facts);
  if (!c.ok) return fallback(`Nabat's check stopped it (${c.problem})`);
  return draftCard(parts, { subject: c.subject, body: c.body }, { by: "gemini", copy });
}

export async function draftAnswerLater(info) {
  const parts = draftParts(info.app);
  if (!parts.items.length) return info.html;
  const lead = info.html.match(/^(?:<div class="readas off">.*?<\/div>)?(?:<div class="card boundary">.*?<\/div>)?/s)?.[0] || "";
  return lead + R.caseHeader(info.app) + await geminiDraftCard(parts);
}

// ---------- 4. Second look at the business description ----------
const KIND_TEXT = {
  activity_not_declared: "names an activity that none of the declared sectors obviously covers",
  listed_industry: "may describe an industry on the industry list",
  country_not_declared: "names a country that isn't among the declared countries",
};
const split = (v, sep) => String(v || "").split(sep).map(x => x.trim()).filter(x => x && !/^none( of these)?$/i.test(x));

export function describeInputs(app) {
  const pre = DB.preforms.get(app.applicant_id) || {};
  const d1 = String(app.business_description || "").trim(), d2 = String(pre.q2_8_business_description || "").trim();
  const descs = [d1 && ["application", d1], d2 && d2 !== d1 && ["pre-form Q2.8", d2]].filter(Boolean);
  // The application's answers, and the pre-form's where they differ (a difference is shown, not resolved)
  const both = (av, pv, sep) => {
    const x = split(av, sep), y = split(pv, sep), same = x.join("|").toLowerCase() === y.join("|").toLowerCase();
    return { list: [...new Set([...x, ...y])], text: same || !String(pv || "").trim() ? (x.join(sep === ";" ? "; " : ", ") || "none") : `application: ${x.join(sep === ";" ? "; " : ", ") || "none"} · pre-form: ${y.join(sep === ";" ? "; " : ", ") || "none"}` };
  };
  const sect = both(app.sectors_declared, pre.q6_1_sectors, ";"), outs = both(app.countries_outside_uae, pre.q5_2_countries_outside_uae, ","), own = both(app.owner_countries, pre.q2_10_owner_countries, ",");
  const sectors = sect.list, outside = outs.list, owners = own.list;
  const country = app.country_incorporated || pre.q2_4_country_incorporated || "";
  const industries = [...DB.industries].filter(([, s]) => s !== "Accepted").map(([n, s]) => `${n} (${s})`);
  const facts = [
    ...descs.map(([w, t]) => `Business description (${w}): ${t}`),
    `Declared sectors: ${sect.text}`,
    `Business type: ${app.business_type || pre.q2_5_business_type || "blank"} · holds a financial licence: ${app.holds_financial_license || pre.q3_1_holds_financial_license || "blank"}`,
    `Country of incorporation: ${country || "blank"} · countries outside the UAE: ${outs.text} · owner countries: ${own.text}`,
  ];
  for (let i = 0, chunk = []; i <= industries.length; i++) {
    const next = industries[i];
    if (next && (chunk.join(" | ").length + next.length < 640)) { chunk.push(next); continue; }
    if (chunk.length) facts.push(`Industry list: ${chunk.join(" | ")}`);
    chunk = next ? [next] : [];
  }
  return { descs, sectors, sectorText: sect.text, declared: [country, pre.q2_4_country_incorporated, ...outside, ...owners].filter(Boolean), facts };
}

// Returns { ok: true, notes: [{ kind, quote, industry, status, country, group, also }] } or { problem }.
export function checkDescribe(obj, inp, res) {
  if (!obj || typeof obj !== "object" || !Array.isArray(obj.observations)) return { problem: "Gemini's reply wasn't in the expected form" };
  const notes = [];
  const text = inp.descs.map(([, t]) => norm(t)).join("\n");
  for (const o of obj.observations.slice(0, 3)) {
    const kind = String(o?.kind || ""), quote = strip(o?.quote).trim();
    if (!KIND_TEXT[kind]) return { problem: "an observation had an unknown kind" };
    if (!quote || words(quote) < 1 || words(quote) > 30) return { problem: "an observation's quote was missing or too long" };
    if (!text.includes(norm(quote))) return { problem: "a quote isn't word for word in the description" };
    const n = { kind, quote, also: "" };
    if (kind === "listed_industry") {
      const name = [...DB.industries.keys()].find(k => k.toLowerCase() === String(o.industry || "").trim().toLowerCase());
      if (!name || DB.industries.get(name) === "Accepted") return { problem: "Gemini named an industry that isn't on the list" };
      n.industry = name; n.status = DB.industries.get(name);
      if (res.items.some(i => /^SECTOR_|HIGHER_RISK$/.test(i.code) && i.title.includes(name))) n.also = "The rules already flag this industry from the declared sector.";
    }
    if (kind === "country_not_declared") {
      const c = DB.countryNames.find(x => x.toLowerCase() === String(o.country || "").trim().toLowerCase());
      if (!c) return { problem: "Gemini named a country that isn't on the country list" };
      const named = countriesIn(quote).some(x => x.toLowerCase() === c.toLowerCase()) || (c === "United Arab Emirates" && /\b(uae|u\.a\.e\.|united arab emirates|emirates)\b/i.test(quote));
      if (!named) return { problem: `the quote doesn't name ${c}` };
      if (c === "United Arab Emirates" || inp.declared.some(x => x.toLowerCase() === c.toLowerCase())) continue;   // home, or declared: nothing to raise
      n.country = c; n.group = DB.countries.get(c.toLowerCase())?.group || "";
      if (res.items.some(i => i.code === "DESC_COUNTRY" && i.title.includes(c))) n.also = "The rules already flag this country in the description.";
    }
    if (!notes.some(x => x.kind === n.kind && norm(x.quote) === norm(n.quote))) notes.push(n);
  }
  return { ok: true, notes };
}

function describeCard(notes, inp, app) {
  const refs = [R.fileLink("H02", "business_description, sectors_declared, countries_outside_uae, owner_countries"), R.fileLink("C02"), R.fileLink("C01"),
    R.refLink({ doc: "D07", label: "Eligibility policy Appendix B", page: 6 }), R.refLink({ doc: "D07", label: "Eligibility policy §2.2", page: 2 })];
  const head = `<div class="written second-look"><div class="written-head">Second look by Gemini at the business description · suggestions, not findings · each quote checked word for word by Nabat</div>`;
  const given = `<details><summary>What Gemini was given</summary><ul class="small">${inp.facts.map(f => `<li>${esc(f)}</li>`).join("")}</ul></details>`;
  if (!notes.length) return `${head}<p>Gemini pointed at nothing in the description that the declared sectors and countries don't already cover.</p>
    <p class="muted small">This is not a check that the description is complete or true. Not counted in the worklist, the metrics or the catch rate.</p>${given}${R.references(refs)}</div>`;
  return `${head}<ol class="sl-list">${notes.map(n => {
    const why = n.kind === "listed_industry"
      ? `It may describe <b>${esc(n.industry)}</b>, which the industry list marks <b>${esc(n.status)}</b>. ${n.status === "Higher risk" ? "If the relationship manager confirms it, a senior compliance officer decides and a source-of-funds statement is needed (D07 §7, Appendix B)." : "If the relationship manager confirms it, a compliance officer decides (D07 §7, Appendix B)."}`
      : n.kind === "country_not_declared"
        ? `It names <b>${esc(n.country)}</b>${n.group ? ` (Group ${esc(n.group)} on the country list)` : ""}, which isn't among the declared countries. ${n.group === "D" ? "If the business has an office, owner, customer or supplier there, it is referred to a compliance officer (D07 §2.2)." : "Confirm whether the business has customers, suppliers or offices there."}`
        : `None of the declared sectors (${esc(inp.sectorText)}) obviously covers it. Confirm the activity with the applicant.`;
    return `<li><p class="sl-quote">The description says “${esc(n.quote)}”: it ${KIND_TEXT[n.kind]}.</p><p>${why}</p>
      <p class="small"><span class="tag">Suggested: CLARIFICATION_NEEDED</span> Next: the relationship manager confirms with the applicant.${n.also ? ` <span class="muted">${esc(n.also)}</span>` : ""}</p></li>`;
  }).join("")}</ol>
    <p class="muted small">AI-generated and preliminary. Not counted in the worklist, the metrics or the catch rate; the rule-based findings for ${esc(app.application_id)} are unchanged. Describe a difference as a recorded difference to confirm, never as wrongdoing.</p>${given}${R.references(refs)}</div>`;
}

export async function describeHtml(app) {
  const inp = describeInputs(app);
  if (!inp.descs.length) return `<div class="readas off">There is no business description to read for ${esc(app.application_id)}.</div>`;
  let r;
  try { r = await ask("describe", `Second look for ${app.application_id}`, inp.facts); } catch (e) { r = { problem: e?.message || "something went wrong" }; }
  const off = why => `<div class="readas off">No second look: ${esc(String(why).replace(/[.\s]+$/, ""))}. The rule-based findings are unchanged.</div>`;
  if (r.problem) return off(r.problem);
  const c = checkDescribe(r.result, inp, precheckById(app.application_id));
  if (!c.ok) return off(`Nabat's check stopped it (${c.problem})`);
  return describeCard(c.notes, inp, app);
}

// ---------- The case page's help bar (render.js draws it; wireCaseDash calls this) ----------
export function wireAssist(dash) {
  const bar = dash?.querySelector("[data-assist]");
  if (!bar || bar.dataset.wired) return;
  bar.dataset.wired = "1";
  const app = DB.appsById.get(bar.dataset.assist);
  if (!app) return;
  const out = bar.querySelector(".assist-out");
  const btn = k => bar.querySelector(`[data-assist-do="${k}"]`);
  const hasDesc = !!(String(app.business_description || "").trim() || String(DB.preforms.get(app.applicant_id)?.q2_8_business_description || "").trim());
  const sync = () => {
    if (!bar.isConnected) return stop();
    btn("brief").hidden = !hasJob("brief");
    btn("describe").hidden = !(hasJob("describe") && hasDesc);
    const note = bar.querySelector("[data-assist-ai]");
    if (note) note.hidden = !(hasJob("brief") || hasJob("describe") || hasJob("draft"));
    const m = bar.querySelector("[data-assist-model]");
    if (m) m.textContent = wordingHelp().model || "Gemini";
  };
  const stop = onHelpChange(sync);
  sync();
  let busy = false;
  bar.addEventListener("click", async e => {
    const copyBtn = e.target.closest("[data-copy-draft]");
    if (copyBtn) {
      const text = copyBtn.closest(".draft-card")?.querySelector(".draft-body")?.textContent || "";
      const subject = copyBtn.closest(".draft-card")?.querySelector(".draft-meta div:last-child dd")?.textContent || "";
      const say = copyBtn.parentElement.querySelector("[data-copy-note]");
      try { await navigator.clipboard.writeText(`${subject}\n\n${text}`); if (say) say.textContent = "Copied. Nothing has been sent."; }
      catch { if (say) say.textContent = "Couldn't copy here: select the text instead."; }
      return;
    }
    const b = e.target.closest("[data-assist-do]");
    if (!b || busy) return;
    busy = true;
    bar.querySelectorAll("[data-assist-do]").forEach(x => x.setAttribute("aria-pressed", x === b));
    const job = b.dataset.assistDo;
    b.disabled = true;
    try {
      if (job === "draft") {
        const parts = draftParts(app);
        out.innerHTML = draftCard(parts, templateDraft(parts), { copy: true, note: hasJob("draft") && parts.items.length ? `<div class="readas" data-wait>Gemini is rewording this draft; Nabat checks it before it replaces this one…</div>` : "" });
        if (hasJob("draft") && parts.items.length) out.innerHTML = await geminiDraftCard(parts, { copy: true });
      } else {
        out.innerHTML = `<div class="readas" data-wait>${job === "brief" ? "Gemini is writing a brief from the precheck items" : "Gemini is reading the business description"}; Nabat checks it before showing it…</div>`;
        out.innerHTML = job === "brief" ? await briefHtml(app) : await describeHtml(app);
      }
    } catch (err) {
      out.innerHTML = `<div class="readas off">Something went wrong (${esc(err?.message || "unknown")}). Nothing was changed.</div>`;
    } finally {
      b.disabled = false;
      busy = false;
    }
  });
}


// Nabat engine: copied from the local Nabat website by Lovable/build_upload_folder.py and served from GitHub Pages.
// The Lovable app loads it at startup. Do not edit it here: rebuild and publish again.
// Field dictionary: every detail the chat can show, where it comes from, and the words people use for it.
// pre = preapplication_forms.csv column, app = applications.csv column, h01 = applicants.csv column.
// hist: true marks downstream/historical values (not used by the precheck).
// Synonyms ending in * match as a word prefix; others match whole words or phrases.

export const GROUPS = [
  ["business", "Business"], ["licence", "Licence"], ["accounts", "Accounts"], ["countries", "Countries"],
  ["sectors", "Sectors"], ["in", "Money coming in"], ["out", "Money going out"], ["docs", "Ownership and documents"],
  ["form", "Form progress"], ["status", "Status and timeline (historical)"], ["labels", "Recorded policy labels (historical)"],
  ["contact", "Applicant contact (for messages only)"],
];

export const CONCEPTS = [
  // Business
  { g: "business", label: "Legal name", pre: "q2_1_legal_name", app: "legal_name", syn: ["legal name", "company name", "business name", "name of the company", "name of the business", "registered name", "called"] },
  { g: "business", label: "Trading name", pre: "q2_2_trading_name", syn: ["trading name", "brand", "trade name"] },
  { g: "business", label: "Trade licence number", pre: "q2_3_trade_license_number", app: "trade_license_number", syn: ["trade licen*", "registration number", "company number", "cr number"] },
  { g: "business", label: "Country of incorporation", pre: "q2_4_country_incorporated", app: "country_incorporated", h01: "country_incorporated", syn: ["incorporat*", "registered in", "based in", "home country", "where is it based"] },
  { g: "business", label: "Business type", pre: "q2_5_business_type", app: "business_type", h01: "business_type", syn: ["business type", "type of business", "company type", "kind of business", "what type"] },
  { g: "business", label: "Sector (summary)", h01: "sector", syn: ["sector", "industry", "line of business"] },
  { g: "business", label: "Year set up", pre: "q2_6_year_set_up", syn: ["year set up", "founded", "established", "set up", "how old", "company age"] },
  { g: "business", label: "Employees", pre: "q2_7_employees", syn: ["employees", "staff", "headcount", "how big", "size"] },
  { g: "business", label: "Business description", pre: "q2_8_business_description", app: "business_description", syn: ["description", "describe", "what does", "what do they do", "activit*", "business do", "products", "services"] },
  // Licence
  { g: "licence", label: "Holds a financial licence", pre: "q3_1_holds_financial_license", app: "holds_financial_license", syn: ["licen*", "licensed", "financial licen*"] },
  { g: "licence", label: "Regulator", pre: "q3_2_regulator", app: "regulator", syn: ["regulator", "regulated", "licen*"] },
  { g: "licence", label: "Licence type", pre: "q3_3_license_type", syn: ["licen* type", "type of licen*", "licen*"] },
  { g: "licence", label: "Financial licence number", pre: "q3_4_financial_license_number", app: "financial_license_number", syn: ["licen* number", "financial licen*", "licen*"] },
  // Accounts
  { g: "accounts", label: "Accounts requested", pre: "q4_1_account_wanted", app: "accounts_applied_for", syn: ["account*", "treasury", "client payments", "business account", "products applied"] },
  { g: "accounts", label: "Accounts opened", app: "accounts_opened", hist: true, syn: ["accounts opened", "account*"] },
  { g: "accounts", label: "What the account is for", pre: "q4_2_account_use", syn: ["account use", "use the account", "purpose", "use of the account"] },
  { g: "accounts", label: "Currencies to hold", pre: "q4_3_currencies", syn: ["currenc*"] },
  { g: "accounts", label: "Will convert currencies", pre: "q4_4_convert_currencies", syn: ["convert*", "conversion", "exchange", "fx", "currenc*"] },
  { g: "accounts", label: "Fund size (V4, funds only)", pre: "q4_5_fund_size", syn: ["fund size", "size of the fund", "aum"] },
  // Countries
  { g: "countries", label: "Owned or managed outside the UAE", pre: "q2_9_owned_or_managed_outside_uae", h01: "owned_or_managed_outside_uae", syn: ["owned or managed", "managed from", "owned from", "outside the uae", "foreign owned", "owner*"] },
  { g: "countries", label: "Owner countries", pre: "q2_10_owner_countries", app: "owner_countries", h01: "owner_countries", syn: ["owner countr*", "owners countr*", "ownership countr*", "where are the owners", "owner*", "countr*"] },
  { g: "countries", label: "Operating regions", pre: "q5_1_operating_regions", syn: ["region*", "operate", "operating", "where does it operate", "where do they operate"] },
  { g: "countries", label: "Countries outside the UAE (office, customers, suppliers)", pre: "q5_2_countries_outside_uae", app: "countries_outside_uae", syn: ["countries outside", "outside the uae", "customers abroad", "suppliers", "countr*"] },
  { g: "countries", label: "Links to countries not accepted (Q5.3)", pre: "q5_3_links_to_countries_not_accepted", syn: ["not accepted", "group d", "sanction*", "high-risk countr*", "restricted countr*", "countr*"] },
  // Sectors
  { g: "sectors", label: "Sectors declared", pre: "q6_1_sectors", app: "sectors_declared", syn: ["sector*", "industr*", "real estate", "crypto", "gold", "used vehicles", "tobacco", "gambling", "weapons", "charit*", "remittance"] },
  { g: "sectors", label: "Payments with virtual asset exchanges (V4)", pre: "q6_2_virtual_asset_exchange_payments", syn: ["virtual asset*", "crypto", "exchanges"] },
  // Money in
  { g: "in", label: "Why it receives payments", pre: "q7_1_reasons_receive", syn: ["reasons to receive", "why receive", "receive reason*", "incoming", "money in", "payment*", "volume*"] },
  { g: "in", label: "Receives from regions", pre: "q7_2_receive_from_regions", syn: ["receive from", "incoming", "money in", "payment*", "volume*"] },
  { g: "in", label: "Payments received per month", pre: "q7_3_payments_received_per_month", app: "payments_received_per_month", syn: ["payments received", "number of payments", "how many payments", "incoming", "money in", "received", "payment*", "volume*"] },
  { g: "in", label: "Value received per month (AED)", pre: "q7_4_value_received_per_month_aed", app: "value_received_per_month_aed", money: true, syn: ["value received", "receipts", "monthly receipts", "incoming", "money in", "received", "turnover", "payment*", "volume*"] },
  { g: "in", label: "Average payment received (AED)", pre: "q7_5_average_payment_received_aed", app: "average_payment_received_aed", money: true, syn: ["average payment*", "average received", "incoming", "money in", "received", "payment*", "volume*"] },
  { g: "in", label: "Largest payment received (V4)", pre: "q7_6_largest_payment_received_aed", syn: ["largest payment*", "biggest payment*", "incoming", "money in", "received", "payment*", "volume*"] },
  // Money out
  { g: "out", label: "Why it sends payments", pre: "q8_1_reasons_send", syn: ["reasons to send", "why send", "outgoing", "money out", "payment*", "volume*"] },
  { g: "out", label: "Sends to regions", pre: "q8_2_send_to_regions", syn: ["send to", "outgoing", "money out", "payment*", "volume*"] },
  { g: "out", label: "Payments sent per month", pre: "q8_3_payments_sent_per_month", app: "payments_sent_per_month", syn: ["payments sent", "number of payments", "how many payments", "outgoing", "money out", "sent", "payment*", "volume*"] },
  { g: "out", label: "Value sent per month (AED)", pre: "q8_4_value_sent_per_month_aed", app: "value_sent_per_month_aed", money: true, syn: ["value sent", "monthly payments", "outgoing", "money out", "sent", "payment*", "volume*"] },
  { g: "out", label: "Average payment sent (AED)", pre: "q8_5_average_payment_sent_aed", app: "average_payment_sent_aed", money: true, syn: ["average payment*", "average sent", "outgoing", "money out", "sent", "payment*", "volume*"] },
  { g: "out", label: "Largest payment sent (V4)", pre: "q8_6_largest_payment_sent_aed", syn: ["largest payment*", "biggest payment*", "outgoing", "money out", "sent", "payment*", "volume*"] },
  // Ownership and documents
  { g: "docs", label: "Owners with 25% or more (count)", app: "owners_25pct_or_more", syn: ["owners", "owner count", "25%", "25 percent", "shareholder*", "beneficial", "ownership"] },
  { g: "docs", label: "Documents sent the first time (count)", app: "documents_sent_first_time", syn: ["document*", "docs", "paperwork"] },
  { g: "docs", label: "Further document requests (count)", app: "further_document_requests", hist: true, syn: ["further document*", "document request*", "document*"] },
  // Form progress
  { g: "form", label: "Form version", pre: "form_version", h01: "form_version", syn: ["form version", "version", "v3", "v4"] },
  { g: "form", label: "Form started", pre: "started_date", h01: "started_date", syn: ["started", "start date", "when did they start", "form started"] },
  { g: "form", label: "Last section finished", pre: "last_section_finished", h01: "last_section_finished", syn: ["last section", "section finished", "progress", "how far"] },
  { g: "form", label: "Form submitted", pre: "submitted", h01: "submitted_form", syn: ["submitted", "form submitted"] },
  { g: "form", label: "Form submitted on", pre: "submitted_date", h01: "submitted_date", syn: ["submitted", "submission date", "when submitted"] },
  { g: "form", label: "Form last saved", pre: "last_saved_date", syn: ["last saved", "saved"] },
  { g: "form", label: "Heard about Ghaf", pre: "q1_5_heard_about_ghaf", h01: "heard_about_ghaf", syn: ["heard", "referr*", "how did they find", "channel", "source of the lead", "marketing channel"] },
  { g: "form", label: "Quarter", h01: "quarter", syn: ["quarter"] },
  // Status and timeline (historical)
  { g: "status", label: "Application status (as exported)", app: "application_status", hist: true, syn: ["status", "where is it", "progress", "stage"] },
  { g: "status", label: "Furthest stage", h01: "furthest_stage", hist: true, syn: ["stage", "funnel", "furthest", "status", "progress"] },
  { g: "status", label: "Offer sent", h01: "offer_sent", hist: true, syn: ["offer*"] },
  { g: "status", label: "Offer accepted", h01: "offer_accepted", hist: true, syn: ["offer*"] },
  { g: "status", label: "Offer ID", app: "offer_id", hist: true, syn: ["offer*"] },
  { g: "status", label: "Offer accepted on", app: "offer_accepted_date", hist: true, syn: ["offer*"] },
  { g: "status", label: "Application started", app: "application_started_at", hist: true, syn: ["application started", "started", "timeline", "dates"] },
  { g: "status", label: "First sent", app: "first_sent_at", hist: true, syn: ["first sent", "sent the application", "submitted", "timeline", "dates"] },
  { g: "status", label: "File marked complete", app: "complete_file_at", hist: true, syn: ["complete file", "marked complete", "completed", "72*", "timeline", "dates"] },
  { g: "status", label: "Agreement sent", app: "agreement_sent_at", hist: true, syn: ["agreement*", "contract", "timeline", "dates"] },
  { g: "status", label: "Agreement signed", app: "agreement_signed_at", hist: true, syn: ["agreement*", "signed", "contract", "timeline", "dates"] },
  { g: "status", label: "Account opened", app: "account_opened_at", hist: true, syn: ["opened", "open date", "account open*", "72*", "timeline", "dates"] },
  { g: "status", label: "Hours: complete file → open", app: "hours_complete_file_to_open", hist: true, syn: ["72*", "hours", "sla", "how long", "time to open", "turnaround"] },
  { g: "status", label: "Hours: first sent → open", app: "hours_first_sent_to_open", hist: true, syn: ["72*", "hours", "sla", "how long", "time to open", "turnaround"] },
  { g: "status", label: "Met 72 hours from complete file", app: "met_72h_from_complete_file", hist: true, syn: ["72*", "sla", "met", "on time"] },
  { g: "status", label: "Met 72 hours from first sent", app: "met_72h_from_first_sent", hist: true, syn: ["72*", "sla", "met", "on time"] },
  { g: "status", label: "Compliance findings (count)", app: "compliance_findings", hist: true, syn: ["number of findings", "how many findings"] },
  { g: "status", label: "Outcome", app: "outcome", hist: true, syn: ["outcome", "result", "refused", "decision", "withdrawn", "stalled", "what happened", "approved"] },
  { g: "status", label: "Outcome reason", app: "outcome_reason", hist: true, syn: ["outcome", "reason", "why refused", "why was it", "refused", "decision", "what happened"] },
  { g: "status", label: "Last action", app: "last_action_at", hist: true, syn: ["last action", "last activity", "last updated", "latest"] },
  // Recorded policy labels in applicants.csv (historical; the precheck recomputes these itself)
  { g: "labels", label: "Industry status (recorded)", h01: "industry_status", hist: true, syn: ["industry status", "higher risk", "eligib*"] },
  { g: "labels", label: "Policy industry (recorded)", h01: "policy_industry", hist: true, syn: ["policy industry", "eligib*"] },
  { g: "labels", label: "Country group (recorded)", h01: "country_group", hist: true, syn: ["country group", "group", "eligib*"] },
  { g: "labels", label: "Eligibility under policy (recorded)", h01: "eligibility_under_policy", hist: true, syn: ["eligib*", "eligible"] },
  { g: "labels", label: "Eligibility reason (recorded)", h01: "eligibility_reason", hist: true, syn: ["eligib*", "eligible", "reason"] },
  // Contact (shown collapsed; for drafting messages only)
  { g: "contact", label: "Contact name", pre: "q1_1_full_name", contact: true, syn: ["contact*", "full name", "who filled", "applicant name", "contact person", "who is the contact", "ceo", "director name"] },
  { g: "contact", label: "Contact position", pre: "q1_2_position", contact: true, syn: ["position", "job title", "contact*"] },
  { g: "contact", label: "Work email", pre: "q1_3_work_email", contact: true, syn: ["email*", "e-mail", "contact*"] },
  { g: "contact", label: "Preferred language", pre: "q1_4_preferred_language", contact: true, syn: ["language", "arabic", "english", "contact*"] },
  { g: "contact", label: "Compliance questions email", pre: "q9_1_compliance_email", contact: true, syn: ["compliance email", "email*", "contact*"] },
  { g: "contact", label: "Confirmed answers are true", pre: "q9_2_confirm_answers_true", contact: true, syn: ["confirm*", "declaration"] },
  { g: "contact", label: "Read the privacy notice", pre: "q9_3_privacy_notice_read", contact: true, syn: ["privacy"] },
  { g: "contact", label: "Marketing contact allowed (optional)", pre: "q9_4_marketing_contact_allowed", contact: true, syn: ["marketing", "consent", "promotion*"] },
];

// A whole-word synonym also matches its plural ("regulators", "businesses"); one ending in * matches any ending.
function synRegex(s) {
  const prefix = s.endsWith("*");
  const body = (prefix ? s.slice(0, -1) : s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  return new RegExp(`(^|[^a-z0-9])${body}${prefix ? "" : "(?:s|es)?(?![a-z0-9])"}`, "i");
}

// Everyday phrasings that name a detail without its usual words. Each points straight at the details it means
// and beats any single-word synonym ("who regulates them" → Regulator, not the contact person).
const PHRASES = [
  [/\bwho\b.{0,25}\bregulat|\bregulated by\b|\bwhich regulator\b/, ["Regulator"]],
  [/\bwhen\b.{0,40}\b(open|opened|opening)\b(?!\s+fee)|\b(account|accounts)\b.{0,15}\bopened\b|\bopen(ed)? (on|date)\b/, ["Account opened"]],
  [/\bwhich accounts?\b(?!.{0,15}\bopened\b)|\baccounts? (did|do|does) (they|it)\b|\b(applied|applying|asked|asking) for\b|\bwhat (did|do|does) (they|it) (want|need|apply for)\b/, ["Accounts requested"]],
  [/\bwhere\b.{0,25}\b(registered|incorporated|based|from|located)\b|\bhome country\b/, ["Country of incorporation"]],
  [/\bwho (owns|controls|is behind)\b|\bwho are the owners\b/, ["Owner countries", "Owners with 25% or more (count)"]],
  [/\bhow many (owners|shareholders|beneficial owners)\b/, ["Owners with 25% or more (count)"]],
  [/\bhow much\b.{0,40}\b(receive|received|receiving|get|gets|come in|comes in|coming in|incoming|earn)\b/, ["Value received per month (AED)"]],
  [/\bhow much\b.{0,40}\b(send|sends|sent|sending|pay out|pays out|outgoing|spend)\b/, ["Value sent per month (AED)"]],
  [/\bwhat (do|does) (they|it|the company|the business)\b.{0,12}\b(do|sell|make|offer)\b|\bwhat is the business\b/, ["Business description"]],
  [/\b(is|are) (it|they|the company|the business) (licensed|regulated)\b|\b(have|has|hold|holds) a (financial )?licen[cs]e\b/, ["Holds a financial licence", "Regulator"]],
  [/\bhow (big|large)\b|\bhow many (staff|employees|people)\b/, ["Employees"]],
  [/\bwhen\b.{0,30}\b(founded|established|set up|started the business)\b|\bhow old\b/, ["Year set up"]],
  [/\bwhich (form|version)\b|\bform version\b/, ["Form version"]],
];

// Words the chat understands, for fixing typos ("regulater", "incorparated", "benificial"). A word is changed only
// when it is unknown, at least 5 letters long and one edit (two for 9 letters or more) from exactly one known word.
const KNOWN = new Set(("regulator regulators regulated licence license licensed licences licenses number numbers incorporated " +
  "incorporation country countries owner owners ownership shareholders beneficial treasury business client clients payments " +
  "payment account accounts received receipts receive sent send value values average monthly month description sector sectors " +
  "industry industries currency currencies conversion convert employees established founded version precheck compliance " +
  "findings finding reviews review handover differences different compare applications application applicant applicants " +
  "status outcome opened agreement signed complete hours documents document trading legal registered registration " +
  "eligible eligibility arithmetic regions operating outside suppliers customers largest biggest submitted started " +
  "attention flagged problems issues missing approver relationship manager officer senior service operations leader " +
  "minimum balance opening monthly price prices pricing charges charge exchange withdrawn refused stalled kuwait " +
  "investment fund funds technology services trading company companies median total highest lowest smallest maximum " +
  "minimum between greater above below under over million thousand percent percentage").split(" "));
const COMMON = new Set(("about above after again against along also always another answer anything around asked asking " +
  "because before being below better between bring could doing during every first going great their there these thing " +
  "think those three through today under until using where which while would write wrong years yours whats theyre " +
  "should little might since still other people please thanks thank right small large there's".split(" ")));
function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i), prev2 = null;
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, prev2[j - 2] + 1);
      cur.push(d);
      best = Math.min(best, d);
    }
    if (best > max) return max + 1;
    prev2 = prev; prev = cur;
  }
  return prev[b.length];
}
export function fixTypos(text) {
  const fixed = [];
  const out = String(text).replace(/[A-Za-z]{5,}/g, w => {
    const l = w.toLowerCase();
    if (KNOWN.has(l) || COMMON.has(l)) return w;
    // An ending on a known word is not a typo ("regulates", "requesting", "countrys" already match).
    const stem = l.replace(/(ing|es|ed|ly|s|d)$/, "");
    if (stem.length >= 4 && [...KNOWN].some(k => k.startsWith(stem) || stem.startsWith(k))) return w;
    const max = l.length >= 9 ? 2 : 1;
    const dist = [...KNOWN].map(k => [k, editDistance(l, k, max)]).filter(([, d]) => d <= max);
    if (!dist.length) return w;
    const min = Math.min(...dist.map(([, d]) => d));
    const near = dist.filter(([, d]) => d === min).map(([k]) => k);
    // Several equally close words of one family ("regulator", "regulated"): the first listed is the noun.
    if (near.length > 1 && !near.every(k => k.slice(0, 6) === near[0].slice(0, 6))) return w;
    fixed.push([w, near[0]]);
    return near[0];
  });
  return { text: out, fixed };
}
for (const c of CONCEPTS) c.re = c.syn.map(s => ({ s, re: synRegex(s), w: s.replace("*", "").length + (s.endsWith("*") ? 0 : 2) }));

// Score concepts against a question. Specific phrases beat generic ones.
export function matchConcepts(text) {
  const whole = matchWhole(text);
  // "owner countries and accounts": the weaker word would lose to the stronger one in a single match,
  // so each part of a joined list adds its own details, unless the whole question already covered that part.
  const parts = String(text).split(/,|;|&|\band\b|\bplus\b|\bas well as\b/i).map(x => x.trim()).filter(Boolean);
  if (parts.length < 2) return whole;
  const out = [...whole];
  parts.forEach((part, i) => {
    // "payments received and sent": a one-word part borrows the words before it ("payments sent").
    const prev = parts[i - 1];
    const borrowed = !/\s/.test(part) && prev && /\s/.test(prev) ? matchWhole(prev.replace(/\S+$/, part)) : [];
    const got = borrowed.length ? borrowed : matchWhole(part);
    if (got.length && !got.some(c => out.includes(c))) out.push(...got);
  });
  return out;
}
function matchWhole(text) {
  const t = " " + text.toLowerCase().replace(/licence/g, "license") + " ";
  const scored = [];
  const phrased = PHRASES.filter(([re]) => re.test(t)).flatMap(([, labels]) => labels);
  if (phrased.length) {
    // A phrasing names the detail outright; other details named by their own specific words still count.
    const rest = matchConceptsByWords(t).filter(x => x.score >= 12 && !phrased.includes(x.c.label));
    return [...new Set([...phrased.map(l => CONCEPTS.find(c => c.label === l)), ...rest.map(x => x.c)])];
  }
  const words = matchConceptsByWords(t);
  if (!words.length) return [];
  const top = Math.max(...words.map(x => x.score));
  // keep concepts close to the best match; a generic word alone (e.g. "payments") returns its whole group
  return words.filter(x => x.score >= top * 0.75).sort((a, b) => b.score - a.score).map(x => x.c);
}
function matchConceptsByWords(t) {
  const scored = [];
  for (const c of CONCEPTS) {
    let best = 0;
    for (const { s, re, w } of c.re) {
      const ss = s.replace(/licence/g, "license");
      if (ss !== s ? synRegex(ss).test(t) : re.test(t)) best = Math.max(best, w);
    }
    if (best) scored.push({ c, score: best });
  }
  return scored;
}

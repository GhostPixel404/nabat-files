// Nabat engine: copied from the local Nabat website by Lovable/build_upload_folder.py and served from GitHub Pages.
// The Lovable app loads it at startup. Do not edit it here: rebuild and publish again.
// Rule-based precheck. Deterministic: the same inputs always give the same result.
// Reads ONLY the precheck input fields (CLAUDE.md §6.3). Never reads status, outcomes,
// H01 policy labels, compliance findings (H03) or applicant attributes (H04).
import { DB } from "./data.js";
import { splitList, splitSemi, num, aed, fmtNum, parseRange, inRange, normAccounts, sameText, sameSet } from "./util.js";

// Policy locations, verified against the PDF text (website/data/policy_pages.json).
export const REF = {
  d07_2_1: { doc: "D07", label: "Eligibility policy §2.1", page: 1 },
  d07_2_2: { doc: "D07", label: "Eligibility policy §2.2", page: 1 },
  d07_2_3: { doc: "D07", label: "Eligibility policy §2.3", page: 1 },
  d07_2_4: { doc: "D07", label: "Eligibility policy §2.4", page: 2 },
  d07_3: { doc: "D07", label: "Eligibility policy §3 (documents)", page: 2 },
  d07_3_sof: { doc: "D07", label: "Eligibility policy §3 (source of funds statement)", page: 3 },
  d07_5: { doc: "D07", label: "Eligibility policy §5", page: 4 },
  d07_7: { doc: "D07", label: "Eligibility policy §7", page: 4 },
  d07_appA: { doc: "D07", label: "Eligibility policy Appendix A", page: 5 },
  d07_appB: { doc: "D07", label: "Eligibility policy Appendix B", page: 6 },
  d01_2_2: { doc: "D01", label: "Account terms §2.2–2.3", page: 1 },
  d01_3_2: { doc: "D01", label: "Account terms §3.2", page: 2 },
  d01_3_6: { doc: "D01", label: "Account terms §3.6", page: 2 },
  d08_s2: { doc: "D08", label: "Pre-application form Q2.9–Q2.10", page: 2 },
  d08_q4_1: { doc: "D08", label: "Pre-application form Q4.1", page: 3 },
  d08_q5_3: { doc: "D08", label: "Pre-application form Q5.3", page: 4 },
  d08_q6_1: { doc: "D08", label: "Pre-application form Q6.1", page: 5 },
  d08_v3: { doc: "D08", label: "Pre-application form, Version 3 differences", page: 7 },
  data: { doc: null, label: "Data consistency check (no policy rule — a recorded difference to confirm)" },
};

export const CATEGORY = {
  INCONSISTENCY: { label: "Inconsistency", lane: "fix" },
  CLARIFICATION_NEEDED: { label: "Clarification needed", lane: "fix" },
  MISSING_INFORMATION: { label: "Missing information", lane: "fix" },
  HUMAN_REVIEW_REQUIRED: { label: "Human review required", lane: "approver" },
  SOURCE_CONFLICT: { label: "Source conflict", lane: "fix" },
  INFO: { label: "Information", lane: "info" },
  NOT_CHECKED: { label: "Not checked", lane: "nc" },
};
export const LANES = {
  fix: "Fix before Compliance",
  approver: "Route to approver",
};
export const ROLES = ["Service officer", "Relationship manager", "Compliance officer", "Senior compliance officer", "Onboarding operations team leader"];

// Form sector labels (D08 Q6.1) → industry names (D07 Appendix B / C02). Staff should confirm this mapping.
export const SECTOR_MAP = {
  "Money exchange or remittance": ["Licensed money exchange and remittance firms", "Money exchange, remittance or payment services without a license"],
  "Virtual assets (crypto)": ["Licensed virtual asset firms", "Virtual asset services without a license"],
  "Charities or non-profit organizations": ["Licensed charities and non-profit organizations", "Charities and fundraising without a license"],
  "Gold, precious metals or precious stones": ["Dealers in gold, precious metals and precious stones"],
  "Real estate": ["Real estate brokers and developers"],
  "Gambling or betting": ["Gambling, betting and lotteries"],
  "Weapons or defense": ["Weapons, ammunition and military equipment"],
  "Tobacco or vaping products": ["Tobacco and vaping products"],
  "Used vehicles": ["Used vehicle dealers"],
  "Legal, accounting or company formation services": ["Legal, accounting and company formation services"],
  "Adult entertainment": ["Adult entertainment"],
};
// Licence type (Q3.3) → industry name, for a "Licensed payment or financial firm".
const LICENCE_TYPE_MAP = {
  "Payment services": "Licensed payment and stored value firms",
  "Stored value or electronic money": "Licensed payment and stored value firms",
  "Money exchange or remittance": "Licensed money exchange and remittance firms",
  "Investment or asset management": "Licensed investment firms, brokers and asset managers",
  "Virtual asset services": "Licensed virtual asset firms",
};
const UAE_REGULATORS = [
  "Central Bank of the UAE", "Securities and Commodities Authority", "Dubai Financial Services Authority",
  "Financial Services Regulatory Authority of Abu Dhabi Global Market", "Virtual Assets Regulatory Authority",
];
const TREASURY_LIMIT = 2000000; // D07 §2.4: "more than AED 2 million"

// Build the declared profile: application values when sent, otherwise the pre-form answers.
export function profileFor(app) {
  const pre = DB.preforms.get(app.applicant_id) || null;
  const sent = !!app.accounts_applied_for;
  if (sent) {
    return {
      src: "H02", srcLabel: "applications.csv", pre,
      country: app.country_incorporated, businessType: app.business_type,
      owners: splitList(app.owner_countries), outside: splitList(app.countries_outside_uae),
      sectors: splitSemi(app.sectors_declared), licence: app.holds_financial_license,
      regulator: app.regulator, licenceNo: app.financial_license_number,
      accounts: normAccounts(app.accounts_applied_for),
      recv: { exact: num(app.value_received_per_month_aed) }, sent: { exact: num(app.value_sent_per_month_aed) },
      col: { country: "country_incorporated", businessType: "business_type", owners: "owner_countries", outside: "countries_outside_uae", sectors: "sectors_declared", licence: "holds_financial_license", regulator: "regulator", licenceNo: "financial_license_number", accounts: "accounts_applied_for", recv: "value_received_per_month_aed", sent: "value_sent_per_month_aed" },
    };
  }
  if (pre && (pre.q2_4_country_incorporated || pre.q4_1_account_wanted)) {
    return {
      src: "P01", srcLabel: "preapplication_forms.csv", pre,
      country: pre.q2_4_country_incorporated, businessType: pre.q2_5_business_type,
      owners: splitList(pre.q2_10_owner_countries), outside: splitList(pre.q5_2_countries_outside_uae),
      sectors: splitSemi(pre.q6_1_sectors), licence: pre.q3_1_holds_financial_license,
      regulator: pre.q3_2_regulator, licenceNo: pre.q3_4_financial_license_number,
      accounts: normAccounts(pre.q4_1_account_wanted),
      recv: { range: parseRange(pre.q7_4_value_received_per_month_aed) }, sent: { range: parseRange(pre.q8_4_value_sent_per_month_aed) },
      col: { country: "q2_4_country_incorporated", businessType: "q2_5_business_type", owners: "q2_10_owner_countries", outside: "q5_2_countries_outside_uae", sectors: "q6_1_sectors", licence: "q3_1_holds_financial_license", regulator: "q3_2_regulator", licenceNo: "q3_4_financial_license_number", accounts: "q4_1_account_wanted", recv: "q7_4_value_received_per_month_aed", sent: "q8_4_value_sent_per_month_aed" },
    };
  }
  return null;
}

const ev = (p, key, value) => ({ label: `${p.srcLabel} · ${p.col[key] || key}`, value });

export function precheck(app) {
  const p = profileFor(app);
  const out = { app, profile: p, items: [] };
  const add = (category, code, title, evidence, refs, next, owner) =>
    out.items.push({ category, code, title, evidence, refs: refs.map(r => REF[r]), next, owner });

  if (!p) {
    add("NOT_CHECKED", "NO_DATA", "No declared answers to check yet", [{ label: "applications.csv · accounts_applied_for", value: "blank" }, { label: "preapplication_forms.csv · q2_4_country_incorporated / q4_1_account_wanted", value: "blank" }], ["data"], "Nothing to check until the applicant fills in the form or sends the application.", "Relationship manager");
    return finish(out);
  }

  // A1. Incorporation country
  const c = DB.countries.get(String(p.country).toLowerCase());
  if (!p.country) add("MISSING_INFORMATION", "COUNTRY_BLANK", "Country of incorporation is blank", [ev(p, "country", "")], ["d07_2_2"], "Ask the applicant for the country of incorporation.", "Relationship manager");
  else if (!c) add("HUMAN_REVIEW_REQUIRED", "COUNTRY_UNLISTED", `Incorporation country "${p.country}" is not on the country list`, [ev(p, "country", p.country)], ["d07_2_2"], "Refer to a compliance officer (a country not on the list is referred).", "Compliance officer");
  else if (c.group !== "A") add("INCONSISTENCY", "INCORP_NOT_A", `Incorporated in ${c.country} (Group ${c.group}); accounts are opened only for businesses incorporated in Group A`, [ev(p, "country", p.country), { label: "eligibility_countries.csv · group / open_account", value: `${c.group} / ${c.open_account}` }], ["d07_2_2", "d07_appA"], "Confirm the country of incorporation with the applicant; a compliance officer decides on acceptance.", "Compliance officer");
  else if (c.country === "Kuwait") add("HUMAN_REVIEW_REQUIRED", "KUWAIT", "Incorporated in Kuwait: each new account needs senior compliance approval", [ev(p, "country", p.country), { label: "eligibility_countries.csv · basis", value: c.basis }], ["d07_appA"], "Route to a senior compliance officer for approval.", "Senior compliance officer");

  // A2. Other country connections (owners, offices/customers/suppliers, pre-form Q5.3)
  // Countries declared on the application, plus any declared only on the pre-form
  const conn = [["owners", p.owners, null], ["outside", p.outside, null]];
  if (p.src === "H02" && p.pre) {
    const extra = (pcol, list) => splitList(p.pre[pcol]).filter(x => !list.some(y => y.toLowerCase() === x.toLowerCase()));
    conn.push(["owners", extra("q2_10_owner_countries", p.owners), "q2_10_owner_countries"], ["outside", extra("q5_2_countries_outside_uae", p.outside), "q5_2_countries_outside_uae"]);
  }
  for (const [key, list, preCol] of conn) {
    for (const name of list) {
      const e = preCol ? { label: `preapplication_forms.csv · ${preCol} (not on the application)`, value: name } : ev(p, key, name);
      const r = DB.countries.get(name.toLowerCase());
      if (!r) add("HUMAN_REVIEW_REQUIRED", "CONN_UNLISTED", `"${name}" (${key === "owners" ? "owner country" : "country outside the UAE"}) is not on the country list`, [e], ["d07_2_2"], "Refer to a compliance officer.", "Compliance officer");
      else if (r.group === "D") add("HUMAN_REVIEW_REQUIRED", "CONN_GROUP_D", `${key === "owners" ? "Owner" : "Office, customer or supplier"} connection to ${r.country} (Group D)`, [e, { label: "eligibility_countries.csv · group", value: "D" }], ["d07_2_2", "d07_appA"], "Refer to a compliance officer (Group D connection).", "Compliance officer");
    }
  }
  if (p.pre) {
    const q53 = splitSemi(p.pre.q5_3_links_to_countries_not_accepted);
    if (q53.length) add("HUMAN_REVIEW_REQUIRED", "Q53_LINK", `Pre-form Q5.3 declares a link to: ${q53.join(", ")}`, [{ label: "preapplication_forms.csv · q5_3_links_to_countries_not_accepted", value: p.pre.q5_3_links_to_countries_not_accepted }], ["d08_q5_3", "d07_2_2"], "Refer to a compliance officer (Group D connection).", "Compliance officer");
    if (p.pre.q2_9_owned_or_managed_outside_uae === "Yes" && !p.pre.q2_10_owner_countries) add("MISSING_INFORMATION", "Q210_BLANK", "Owned or managed from outside the UAE, but the owner countries (Q2.10) are blank", [{ label: "preapplication_forms.csv · q2_9 / q2_10", value: "Yes / blank" }], ["d08_s2"], "Ask the applicant which countries the business is owned or managed from.", "Relationship manager");
  }

  // A3. Industry (declared sectors and business type)
  const licensed = p.licence === "Yes";
  const sectorList = p.sectors.map(s => [s, ev(p, "sectors", s)]);
  if (p.src === "H02" && p.pre) for (const s of splitSemi(p.pre.q6_1_sectors)) if (!p.sectors.includes(s)) sectorList.push([s, { label: "preapplication_forms.csv · q6_1_sectors (not on the application)", value: s }]);
  for (const [s, sEv] of sectorList) {
    const m = SECTOR_MAP[s];
    if (!m) { add("CLARIFICATION_NEEDED", "SECTOR_UNKNOWN", `Sector "${s}" has no mapping to the industry list`, [sEv], ["d07_2_3"], "Confirm the activity and its industry category.", "Compliance officer"); continue; }
    const name = !licensed && m[1] ? m[1] : m[0];
    const status = DB.industries.get(name);
    if (status === "Refused") add("HUMAN_REVIEW_REQUIRED", "SECTOR_REFUSED", `Declared sector "${s}" maps to a refused industry: ${name}`, [sEv, ev(p, "licence", p.licence || "blank"), { label: "eligibility_industries.csv · status", value: `${name} → Refused` }], ["d07_2_3", "d07_appB"], "Refer to a compliance officer (refused industry). Sector mapping is pending staff confirmation.", "Compliance officer");
    else if (status === "Higher risk") add("HUMAN_REVIEW_REQUIRED", "SECTOR_HIGHER_RISK", `Declared sector "${s}" maps to a higher-risk industry: ${name}`, [sEv, { label: "eligibility_industries.csv · status", value: `${name} → Higher risk` }], ["d07_2_3", "d07_appB", "d07_3_sof"], "Route to a senior compliance officer; a signed source-of-funds statement is required. Sector mapping is pending staff confirmation.", "Senior compliance officer");
  }
  if (p.businessType === "Licensed payment or financial firm") {
    if (!licensed) add("INCONSISTENCY", "LICENSED_TYPE_NO_LICENCE", "Business type is \"Licensed payment or financial firm\" but no financial licence is declared", [ev(p, "businessType", p.businessType), ev(p, "licence", p.licence || "blank")], ["d07_2_3", "d07_appB"], "Ask the applicant to confirm the licence; unlicensed payment services are a refused industry.", "Compliance officer");
    else {
      const types = splitSemi(p.pre?.q3_3_license_type).map(t => LICENCE_TYPE_MAP[t]).filter(Boolean);
      const names = types.length ? [...new Set(types)] : ["licensed financial firm (licence type not given)"];
      add("HUMAN_REVIEW_REQUIRED", "LICENSED_FIRM_HIGHER_RISK", `Licensed financial firm: higher-risk industry (${names.join("; ")})`, [ev(p, "businessType", p.businessType), { label: "preapplication_forms.csv · q3_3_license_type", value: p.pre?.q3_3_license_type || "blank" }], ["d07_2_3", "d07_appB", "d07_3_sof"], "Route to a senior compliance officer; a signed source-of-funds statement is required.", "Senior compliance officer");
    }
  }
  if (p.businessType === "Investment fund or asset manager") add("HUMAN_REVIEW_REQUIRED", "FUND_HIGHER_RISK", "Investment fund or asset manager: higher-risk industry (Investment funds / Licensed investment firms)", [ev(p, "businessType", p.businessType)], ["d07_2_3", "d07_appB", "d07_3_sof"], "Route to a senior compliance officer; a signed source-of-funds statement is required.", "Senior compliance officer");

  // A4. Accounts and licence
  const has = a => p.accounts.includes(a);
  if (licensed && (!p.regulator || !p.licenceNo)) add("MISSING_INFORMATION", "LICENCE_DETAILS_BLANK", "A financial licence is declared but the regulator or licence number is blank", [ev(p, "regulator", p.regulator || "blank"), ev(p, "licenceNo", p.licenceNo || "blank")], ["d07_2_4", "d07_5"], "Ask the applicant for the regulator and licence number.", "Relationship manager");
  if (licensed && p.regulator && !UAE_REGULATORS.includes(p.regulator)) add("CLARIFICATION_NEEDED", "REGULATOR_NOT_UAE", `Regulator "${p.regulator}" is not one of the five UAE regulators named in the policy`, [ev(p, "regulator", p.regulator)], ["d07_2_4"], "Confirm it is the financial regulator of a Group A country; the app cannot verify this.", "Compliance officer");
  if (has("Client payments account") && !licensed) add("INCONSISTENCY", "CLIENT_PAY_NO_LICENCE", "Client payments account requested, but no financial licence is declared", [ev(p, "accounts", p.accounts.join("; ")), ev(p, "licence", p.licence || "blank")], ["d07_2_4", "d01_3_2", "d07_5"], "Clarify with the applicant; only a licensed financial firm can hold this account.", "Relationship manager");
  if (has("Client payments account") && p.pre?.q4_4_convert_currencies === "Yes") add("CLARIFICATION_NEEDED", "CLIENT_PAY_FX", "Client payments account requested and pre-form Q4.4 says the business will convert currencies", [{ label: "preapplication_forms.csv · q4_4_convert_currencies", value: "Yes" }, ev(p, "accounts", p.accounts.join("; "))], ["d01_3_6"], "Explain that exchange is not available on this account; conversion needs a Business or Treasury account.", "Relationship manager");
  if (has("Treasury account")) {
    if (!has("Business account") && !has("Client payments account") && p.businessType !== "Investment fund or asset manager")
      add("INCONSISTENCY", "TREASURY_ALONE", "Treasury account requested on its own (only an investment fund may hold it alone)", [ev(p, "accounts", p.accounts.join("; ")), ev(p, "businessType", p.businessType)], ["d01_2_2", "d07_2_4"], "Confirm the account combination with the applicant.", "Relationship manager");
    if (!licensed) {
      const over = side => side.exact != null ? side.exact > TREASURY_LIMIT : side.range && !side.range.bad ? side.range.lo >= TREASURY_LIMIT : null;
      const r = over(p.recv), s = over(p.sent);
      const show = side => side.exact != null ? aed(side.exact) : side.range?.text || "blank";
      if (r === false && s === false) add("INCONSISTENCY", "TREASURY_NOT_ELIGIBLE", "Treasury account requested: no licence, and neither monthly receipts nor payments are over AED 2,000,000", [ev(p, "licence", p.licence || "blank"), ev(p, "recv", show(p.recv)), ev(p, "sent", show(p.sent))], ["d07_2_4", "d01_2_2"], "Confirm volumes with the applicant; the relationship manager adjusts the account combination.", "Relationship manager");
      else if (r == null && s == null) add("MISSING_INFORMATION", "TREASURY_NO_VOLUME", "Treasury account requested without a licence, and monthly volumes are blank", [ev(p, "recv", "blank"), ev(p, "sent", "blank")], ["d07_2_4"], "Ask the applicant for expected monthly receipts and payments.", "Relationship manager");
    }
  }

  // A5. Payment arithmetic (exact application figures only)
  if (p.src === "H02") {
    for (const d of ["received", "sent"]) {
      const n = num(app[`payments_${d}_per_month`]), av = num(app[`average_payment_${d}_aed`]), v = num(app[`value_${d}_per_month_aed`]);
      if (n == null || av == null || v == null) continue;
      const calc = n * av;
      if (Math.abs(calc - v) > n * 0.5) add("INCONSISTENCY", "ARITHMETIC", `Payments ${d}: count × average does not match the stated monthly value`, [
        { label: `applications.csv · payments_${d}_per_month × average_payment_${d}_aed`, value: `${fmtNum(n)} × ${aed(av)} = ${aed(calc)}` },
        { label: `applications.csv · value_${d}_per_month_aed`, value: aed(v) },
      ], ["data"], "Ask the applicant to confirm the figures (averages are rounded to whole AED; this gap is larger than rounding).", "Relationship manager");
    }
  }

  // B. Pre-form vs application (recorded differences needing confirmation)
  if (p.src === "H02" && p.pre) comparePreform(app, p.pre, add);

  // C. Countries named in the business description but not declared
  const declared = new Set([p.country, ...p.owners, ...p.outside].map(x => String(x).toLowerCase()));
  const desc = p.src === "H02" ? app.business_description : p.pre?.q2_8_business_description;
  for (const name of countriesIn(desc)) {
    if (!declared.has(name.toLowerCase())) add("CLARIFICATION_NEEDED", "DESC_COUNTRY", `The business description mentions ${name}, which is not among the declared countries`, [{ label: `${p.srcLabel} · ${p.src === "H02" ? "business_description" : "q2_8_business_description"}`, value: sentenceWith(desc, name) }], ["d07_2_2"], "Ask the applicant about the connection to this country and record it.", "Relationship manager");
  }

  // D. Never checkable from these files
  add("NOT_CHECKED", "DOCS", "Documents: readability, validity, issue dates and the legal name on the trade licence", [{ label: "applications.csv · documents_sent_first_time", value: app.documents_sent_first_time || "blank" }], ["d07_3"], "A service officer checks each document (only a count is in the data).", "Service officer");
  add("NOT_CHECKED", "OWNERSHIP", "Ownership completeness (who owns or controls 25% or more)", [{ label: "applications.csv · owners_25pct_or_more", value: app.owners_25pct_or_more || "blank" }], ["d07_2_1"], "A service officer checks the ownership chart and IDs (only a count is in the data).", "Service officer");
  if ((p.pre?.form_version || DB.applicants.get(app.applicant_id)?.form_version) === "V3")
    add("NOT_CHECKED", "V3", "Form Version 3 did not ask Q4.5, Q6.2, Q7.6 or Q8.6 (answers not collected, not \"No\")", [{ label: "preapplication_forms.csv · form_version", value: "V3" }], ["d08_v3"], "Ask for these answers only if they matter for the offer.", "Relationship manager");

  return finish(out);
}

function comparePreform(app, pre, add) {
  const pairs = [
    ["Legal name", "q2_1_legal_name", "legal_name", "text", "INCONSISTENCY"],
    ["Trade licence number", "q2_3_trade_license_number", "trade_license_number", "text", "INCONSISTENCY"],
    ["Country of incorporation", "q2_4_country_incorporated", "country_incorporated", "text", "INCONSISTENCY"],
    ["Business type", "q2_5_business_type", "business_type", "text", "CLARIFICATION_NEEDED"],
    ["Business description", "q2_8_business_description", "business_description", "text", "CLARIFICATION_NEEDED"],
    ["Owner countries", "q2_10_owner_countries", "owner_countries", "list", "CLARIFICATION_NEEDED"],
    ["Holds a financial licence", "q3_1_holds_financial_license", "holds_financial_license", "text", "INCONSISTENCY"],
    ["Regulator", "q3_2_regulator", "regulator", "text", "CLARIFICATION_NEEDED"],
    ["Financial licence number", "q3_4_financial_license_number", "financial_license_number", "text", "INCONSISTENCY"],
    ["Countries outside the UAE", "q5_2_countries_outside_uae", "countries_outside_uae", "list", "CLARIFICATION_NEEDED"],
    ["Sectors", "q6_1_sectors", "sectors_declared", "semi", "CLARIFICATION_NEEDED"],
  ];
  for (const [label, q, h, kind, cat] of pairs) {
    const a = pre[q], b = app[h];
    if (!a && !b) continue;
    const same = kind === "text" ? sameText(a, b) : sameSet(kind === "semi" ? splitSemi(a) : splitList(a), kind === "semi" ? splitSemi(b) : splitList(b));
    if (!same) add(cat, "PREFORM_DIFF", `${label} differs between the pre-form and the application`, [
      { label: `preapplication_forms.csv · ${q}`, value: a || "blank" },
      { label: `applications.csv · ${h}`, value: b || "blank" },
    ], ["data"], "Recorded difference: confirm with the applicant which is correct (it may be a legitimate update).", "Relationship manager");
  }
  const vols = [
    ["Payments received per month", "q7_3_payments_received_per_month", "payments_received_per_month"],
    ["Value received per month", "q7_4_value_received_per_month_aed", "value_received_per_month_aed"],
    ["Average payment received", "q7_5_average_payment_received_aed", "average_payment_received_aed"],
    ["Payments sent per month", "q8_3_payments_sent_per_month", "payments_sent_per_month"],
    ["Value sent per month", "q8_4_value_sent_per_month_aed", "value_sent_per_month_aed"],
    ["Average payment sent", "q8_5_average_payment_sent_aed", "average_payment_sent_aed"],
  ];
  for (const [label, q, h] of vols) {
    const r = parseRange(pre[q]), v = num(app[h]);
    if (!r || r.bad || v == null) continue;
    if (!inRange(v, r)) add("CLARIFICATION_NEEDED", "VOLUME_RANGE", `${label} on the application is outside the pre-form range`, [
      { label: `preapplication_forms.csv · ${q}`, value: pre[q] },
      { label: `applications.csv · ${h}`, value: /value|average/.test(h) ? aed(v) : fmtNum(v) },
    ], ["data"], "Ask the applicant to confirm the expected volumes.", "Relationship manager");
  }
  const pa = normAccounts(pre.q4_1_account_wanted), aa = normAccounts(app.accounts_applied_for);
  if (pa.length && !sameSet(pa, aa)) add("INFO", "ACCOUNTS_CHANGED", "Accounts changed between the pre-form and the application", [
    { label: "preapplication_forms.csv · q4_1_account_wanted", value: pre.q4_1_account_wanted },
    { label: "applications.csv · accounts_applied_for", value: app.accounts_applied_for },
  ], ["d08_q4_1"], "Usually an adjustment by the relationship manager (e.g. a Business account added to Treasury). Information only.", "Relationship manager");
}

let countryRe = null;
export function countriesIn(text) {
  if (!text) return [];
  if (!countryRe) {
    const names = DB.countryNames.filter(n => n !== "United Arab Emirates").sort((a, b) => b.length - a.length);
    countryRe = new RegExp(`\\b(${names.map(n => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "gi");
  }
  const found = new Map();
  for (const m of String(text).matchAll(countryRe)) {
    const canon = DB.countryNames.find(n => n.toLowerCase() === m[1].toLowerCase());
    found.set(canon, true);
  }
  return [...found.keys()];
}
function sentenceWith(text, word) {
  const s = String(text).split(/(?<=[.!?])\s+/).find(x => x.toLowerCase().includes(word.toLowerCase()));
  return s || text;
}

function finish(out) {
  const order = ["HUMAN_REVIEW_REQUIRED", "INCONSISTENCY", "MISSING_INFORMATION", "CLARIFICATION_NEEDED", "SOURCE_CONFLICT", "INFO", "NOT_CHECKED"];
  out.items.sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category));
  out.lanes = new Set(out.items.map(i => CATEGORY[i.category].lane).filter(l => l === "fix" || l === "approver"));
  out.flagged = out.lanes.size > 0;
  out.owners = [...new Set(out.items.filter(i => CATEGORY[i.category].lane !== "nc" && CATEGORY[i.category].lane !== "info").map(i => i.owner))];
  return out;
}

let cache = null;
export function allPrechecks() {
  if (!cache) cache = DB.applications.map(precheck);
  return cache;
}
export const precheckById = id => allPrechecks().find(r => r.app.application_id === id);

// Nabat engine: copied from the local Nabat website by Lovable/build_upload_folder.py and served from GitHub Pages.
// The Lovable app loads it at startup. Do not edit it here: rebuild and publish again.
// Rule-based precheck. Deterministic: the same inputs always give the same result.
// Reads ONLY the precheck input fields (CLAUDE.md §6.3). Never reads status, outcomes,
// H01 policy labels, compliance findings (H03), applicant attributes (H04), the service officer's
// results in the document register (H05) or the further document requests (H06).
import { DB, FILES } from "./data.js";
import { splitList, splitSemi, num, aed, fmtNum, parseRange, inRange, normAccounts, sameText, sameSet } from "./util.js";

// Policy locations, verified against the PDF text (website/data/policy_pages.json).
export const REF = {
  d07_2_1: { doc: "D07", label: "Eligibility policy §2.1", page: 1 },
  d07_2_2: { doc: "D07", label: "Eligibility policy §2.2", page: 1 },
  d07_2_3: { doc: "D07", label: "Eligibility policy §2.3", page: 1 },
  d07_2_4: { doc: "D07", label: "Eligibility policy §2.4", page: 2 },
  d07_3: { doc: "D07", label: "Eligibility policy §3 (documents)", page: 2 },
  d07_3_sof: { doc: "D07", label: "Eligibility policy §3 (source of funds statement)", page: 3 },
  d07_3_p3: { doc: "D07", label: "Eligibility policy §3 (document table, continued)", page: 3 },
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

// opts.docs replaces the application's documents (used by the tests).
export function precheck(app, opts = {}) {
  const p = profileFor(app);
  const out = { app, profile: p, items: [] };
  const add = (category, code, title, evidence, refs, next, owner, docs) => {
    const item = { category, code, title, evidence, refs: refs.map(r => REF[r]), next, owner };
    if (docs) item.docs = docs;
    out.items.push(item);
    return item;
  };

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
  // D01 §3.6: no exchange on a Client payments account; "a firm that converts currencies uses a Business account or a Treasury account".
  if (has("Client payments account") && !has("Business account") && !has("Treasury account") && p.pre?.q4_4_convert_currencies === "Yes") add("CLARIFICATION_NEEDED", "CLIENT_PAY_FX", "Pre-form Q4.4 says the business will convert currencies, but only a Client payments account is requested", [{ label: "preapplication_forms.csv · q4_4_convert_currencies", value: "Yes" }, ev(p, "accounts", p.accounts.join("; "))], ["d01_3_6"], "Explain that exchange is not available on this account; conversion needs a Business or Treasury account.", "Relationship manager");
  if (has("Treasury account")) {
    if (!has("Business account") && !has("Client payments account") && p.businessType !== "Investment fund or asset manager")
      add("INCONSISTENCY", "TREASURY_ALONE", "Treasury account requested on its own (only an investment fund may hold it alone)", [ev(p, "accounts", p.accounts.join("; ")), ev(p, "businessType", p.businessType)], ["d01_2_2", "d07_2_4"], "Confirm the account combination with the applicant.", "Relationship manager");
    if (!licensed) {
      // true = over AED 2,000,000; false = not over; null = unknown (blank, or a range on both sides of the limit)
      const overRange = r => !r || r.bad ? null : (r.open ? r.lo >= TREASURY_LIMIT : r.lo > TREASURY_LIMIT) ? true : (!r.open && r.hi <= TREASURY_LIMIT) ? false : null;
      const over = side => side.exact != null ? side.exact > TREASURY_LIMIT : overRange(side.range);
      const r = over(p.recv), s = over(p.sent);
      const show = side => side.exact != null ? aed(side.exact) : side.range?.text || "blank";
      // D07 §2.4 measures the limit with form questions 7.4 and 8.4. When the application's exact figures and
      // those answers disagree about the limit, report both and let a person confirm.
      const f = p.src === "H02" && p.pre ? [overRange(parseRange(p.pre.q7_4_value_received_per_month_aed)), overRange(parseRange(p.pre.q8_4_value_sent_per_month_aed))] : null;
      const appYes = r === true || s === true, appNo = r === false && s === false;
      const formYes = !!f && f.some(x => x === true), formNo = !!f && f.every(x => x === false);
      if ((appNo && formYes) || (appYes && formNo)) add("CLARIFICATION_NEEDED", "TREASURY_SOURCES_DIFFER", "Treasury account requested without a licence: the application and the pre-form disagree about the AED 2,000,000 limit", [
        ev(p, "licence", p.licence || "blank"), ev(p, "recv", show(p.recv)), ev(p, "sent", show(p.sent)),
        { label: "preapplication_forms.csv · q7_4_value_received_per_month_aed", value: p.pre.q7_4_value_received_per_month_aed || "blank" },
        { label: "preapplication_forms.csv · q8_4_value_sent_per_month_aed", value: p.pre.q8_4_value_sent_per_month_aed || "blank" },
      ], ["d07_2_4", "d01_2_2"], "Confirm the expected monthly volumes with the applicant; the policy measures the limit with form questions 7.4 and 8.4. The relationship manager adjusts the account combination if needed.", "Relationship manager");
      else if (appNo) add("INCONSISTENCY", "TREASURY_NOT_ELIGIBLE", "Treasury account requested: no licence, and neither monthly receipts nor payments are over AED 2,000,000", [ev(p, "licence", p.licence || "blank"), ev(p, "recv", show(p.recv)), ev(p, "sent", show(p.sent))], ["d07_2_4", "d01_2_2"], "Confirm volumes with the applicant; the relationship manager adjusts the account combination.", "Relationship manager");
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

  // D. Documents in the register (D07 §3)
  const docs = opts.docs || DB.docsByApp?.get(app.application_id) || [];
  if (!DB.documents && !opts.docs)
    add("NOT_CHECKED", "DOCS", "Documents: the document register couldn't be read, so no document rule was checked", [{ label: "document_register.csv", value: FILES.H05?.problem || "not loaded" }], ["d07_3"], "A service officer checks each document.", "Service officer");
  else if (!docs.length)
    add("NOT_CHECKED", "DOCS", "Documents: none in the register for this application", [{ label: "document_register.csv · application_id", value: `${app.application_id || "no application"}: 0 documents` }, { label: "applications.csv · documents_sent_first_time", value: app.documents_sent_first_time || "blank" }], ["d07_3"], p?.src === "H02" ? "Ask a service officer to check where the documents are recorded." : "Nothing to check until the application and its documents are sent.", "Service officer");
  else {
    documentChecks(app, p, docs, out, add);
    add("NOT_CHECKED", "DOCS", "Documents: complete pages, the right document type, signatures, amendments, and what each document says", [{ label: "document_register.csv · application_id", value: `${app.application_id}: ${docs.length} documents` }], ["d07_3"], "The register records dates, language, readability and the name on each document, not its pages. A service officer checks the documents themselves.", "Service officer");
    add("NOT_CHECKED", "DOCS_BANK", "Whether bank statements are required (only for a business that holds a bank account)", [{ label: "document_register.csv · document_code BNK", value: docs.some(d => d.document_code === "BNK") ? "sent" : "not sent" }], ["d07_3_p3"], "Neither form asks whether the business holds a bank account; a service officer confirms.", "Service officer");
  }

  // E. Never checkable from these files
  add("NOT_CHECKED", "OWNERSHIP", "Ownership completeness (who owns or controls 25% or more)", [{ label: "applications.csv · owners_25pct_or_more", value: app.owners_25pct_or_more || "blank" }], ["d07_2_1"], "A service officer checks the ownership chart and IDs (only a count is in the data).", "Service officer");
  if ((p.pre?.form_version || DB.applicants.get(app.applicant_id)?.form_version) === "V3")
    add("NOT_CHECKED", "V3", "Form Version 3 did not ask Q4.5, Q6.2, Q7.6 or Q8.6 (answers not collected, not \"No\")", [{ label: "preapplication_forms.csv · form_version", value: "V3" }], ["d08_v3"], "Ask for these answers only if they matter for the offer.", "Relationship manager");

  return finish(out);
}

// ---------- Documents (D07 §3, document table on pp. 2–3) ----------
// months: "Issued within", counted back from the day the document is sent.
// minDaysLeft: days it must still be valid on the day it is sent ("Not expired" = 0; trade licence = 30).
// person: identity document (the name is a person's, not compared). otherName: issued in another firm's name.
export const DOC_RULES = {
  TL: { short: "Trade licence", ref: "d07_3", minDaysLeft: 30 },
  MOA: { short: "Memorandum and articles", ref: "d07_3" },
  SHR: { short: "Shareholder register", ref: "d07_3", months: 12 },
  RES: { short: "Board resolution or power of attorney", ref: "d07_3", months: 12 },
  ADR: { short: "Proof of business address", ref: "d07_3", months: 3, utilityOnly: true },
  BNK: { short: "Bank statements", ref: "d07_3_p3", months: 2 },
  IDO: { short: "Owner's passport or Emirates ID", ref: "d07_3_p3", person: true },
  IDS: { short: "Account operator's passport or Emirates ID", ref: "d07_3_p3", person: true },
  CGS: { short: "Certificate of good standing", ref: "d07_3_p3", months: 6 },
  LIC: { short: "Licence from the financial regulator", ref: "d07_3_p3" },
  AML: { short: "Anti-money laundering policy", ref: "d07_3_p3", months: 24 },
  FIN: { short: "Audited financial statements", ref: "d07_3_p3", months: 18 },
  FOD: { short: "Offering document of the fund", ref: "d07_3_p3" },
  FML: { short: "Licence of the fund manager", ref: "d07_3_p3", otherName: true },
  SOF: { short: "Source-of-funds statement", ref: "d07_3_sof", months: 6 },
};
const HIGHER_RISK_CODES = ["SECTOR_HIGHER_RISK", "LICENSED_FIRM_HIGHER_RISK", "FUND_HIGHER_RISK"];
const day = v => (/^\d{4}-\d{2}-\d{2}/.test(String(v || "")) ? String(v).slice(0, 10) : null);
const utc = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const daysFrom = (a, b) => Math.round((utc(b) - utc(a)) / 86400000);
// The same day n calendar months earlier (the last day of that month when it is shorter).
export function monthsBefore(d, n) {
  let y = +d.slice(0, 4), m = +d.slice(5, 7) - n;
  while (m <= 0) { m += 12; y--; }
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${y}-${String(m).padStart(2, "0")}-${String(Math.min(+d.slice(8, 10), last)).padStart(2, "0")}`;
}
const docLabel = d => `${d.document_id} · ${DOC_RULES[d.document_code]?.short || d.document_type || d.document_code}`;

function documentChecks(app, p, docs, out, add) {
  const legal = app.legal_name || p?.pre?.q2_1_legal_name || "";
  const L = { unreadable: [], expired: [], old: [], address: [], noIssue: [], language: [], name: [], unknown: [] };
  for (const d of docs) {
    const R = DOC_RULES[d.document_code];
    if (!R) { L.unknown.push(d); continue; }
    if (d.readable === "No") { L.unreadable.push(d); continue; }   // dates and names can't be read either
    const sent = day(d.sent_at);
    const exp = day(d.expiry_date);
    if (sent && exp) {
      const left = daysFrom(sent, exp), need = R.minDaysLeft || 0;
      if (left < need) L.expired.push([d, left, need]);
    }
    if (sent && R.months) {
      const iss = day(d.issue_date), from = monthsBefore(sent, R.months);
      if (!iss) L.noIssue.push(d);
      else if (iss < from) (R.utilityOnly ? L.address : L.old).push([d, from]);
    }
    if (d.language && !/\b(arabic|english)\b/i.test(d.language) && d.certified_translation !== "Yes") L.language.push(d);
    if (!R.person && !R.otherName && d.name_on_document && legal && !sameText(d.name_on_document, legal)) L.name.push(d);
  }
  const ids = list => list.map(x => (Array.isArray(x) ? x[0] : x).document_id);
  const refsOf = (list, base = []) => [...new Set([...base, ...list.map(x => DOC_RULES[(Array.isArray(x) ? x[0] : x).document_code]?.ref || "d07_3")])];
  const n = (k, w) => `${k} document${k === 1 ? "" : "s"}${w ? " " + w : ""}`;
  const S = "Service officer";
  const confirm = "Service officer to confirm on the document; if confirmed, the applicant is asked for a replacement with the reason (D07 §3).";

  if (L.unreadable.length) add("INCONSISTENCY", "DOC_UNREADABLE", `${n(L.unreadable.length)} recorded as unreadable`,
    L.unreadable.map(d => ({ label: `document_register.csv · ${docLabel(d)} · readable`, value: `No (sent ${day(d.sent_at) || "date blank"})` })),
    refsOf(L.unreadable, ["d07_3"]), confirm, S, ids(L.unreadable));
  if (L.expired.length) add("INCONSISTENCY", "DOC_EXPIRED", `${n(L.expired.length)} expired, or too close to expiry, on the day sent`,
    L.expired.map(([d, left, need]) => ({ label: `document_register.csv · ${docLabel(d)} · expiry_date / sent_at`,
      value: `${day(d.expiry_date)} / ${day(d.sent_at)}: ${left < 0 ? `expired ${-left} day${left === -1 ? "" : "s"} before it was sent` : `${left} day${left === 1 ? "" : "s"} left; at least ${need} needed`}` })),
    refsOf(L.expired, ["d07_3"]), confirm, S, ids(L.expired));
  if (L.old.length) add("INCONSISTENCY", "DOC_TOO_OLD", `${n(L.old.length)} issued longer ago than the policy allows`,
    L.old.map(([d, from]) => ({ label: `document_register.csv · ${docLabel(d)} · issue_date / sent_at`,
      value: `${day(d.issue_date)} / ${day(d.sent_at)}: must be issued within ${DOC_RULES[d.document_code].months} months, so on or after ${from}` })),
    refsOf(L.old, ["d07_3"]), confirm, S, ids(L.old));
  if (L.address.length) add("CLARIFICATION_NEEDED", "DOC_ADDRESS_OLD", "Proof of business address issued more than 3 months before it was sent",
    L.address.map(([d, from]) => ({ label: `document_register.csv · ${docLabel(d)} · issue_date / sent_at`, value: `${day(d.issue_date)} / ${day(d.sent_at)}: a utility bill must be issued on or after ${from}` })),
    ["d07_3"], "Service officer to check which document it is: a utility bill must be issued within 3 months; a tenancy contract must be in force. The register doesn't say which.", S, ids(L.address));
  if (L.noIssue.length) add("CLARIFICATION_NEEDED", "DOC_ISSUE_BLANK", `${n(L.noIssue.length)} with no issue date recorded, although the policy limits how old it can be`,
    L.noIssue.map(d => ({ label: `document_register.csv · ${docLabel(d)} · issue_date`, value: "blank" })),
    refsOf(L.noIssue, ["d07_3"]), "Service officer to read the issue date on the document.", S, ids(L.noIssue));
  if (L.language.length) add("INCONSISTENCY", "DOC_LANGUAGE", `${n(L.language.length)} not in Arabic or English, with no certified translation`,
    L.language.map(d => ({ label: `document_register.csv · ${docLabel(d)} · language / certified_translation`, value: `${d.language} / ${d.certified_translation || "blank"}` })),
    refsOf(L.language, ["d07_3"]), "Service officer to confirm; if confirmed, the applicant is asked for a certified translation (D07 §3).", S, ids(L.language));
  if (L.name.length) add("INCONSISTENCY", "DOC_NAME", `Name on ${n(L.name.length)} differs from the legal name on the application`,
    [{ label: "applications.csv · legal_name", value: legal }, ...L.name.map(d => ({ label: `document_register.csv · ${docLabel(d)} · name_on_document`, value: d.name_on_document }))],
    refsOf(L.name, ["d07_3"]), "Service officer to compare the document with the form; the business name on each document must match the legal name on the form (D07 §3).", S, ids(L.name));
  if (L.unknown.length) add("CLARIFICATION_NEEDED", "DOC_TYPE_UNKNOWN", `${n(L.unknown.length)} of a type that isn't in the policy's document table`,
    L.unknown.map(d => ({ label: `document_register.csv · ${d.document_id} · document_code / document_type`, value: `${d.document_code || "blank"} / ${d.document_type || "blank"}` })),
    ["d07_3"], "Service officer to confirm what the document is.", S, ids(L.unknown));

  // The trade licence against the legal name the applicant first gave (pre-form Q2.1)
  const q21 = p?.pre?.q2_1_legal_name;
  const tl = docs.filter(d => d.document_code === "TL" && d.readable !== "No" && d.name_on_document && q21 && !sameText(d.name_on_document, q21));
  if (tl.length) add("INCONSISTENCY", "DOC_NAME_PREFORM", "Legal name on the pre-form differs from the name on the trade licence",
    [{ label: "preapplication_forms.csv · q2_1_legal_name", value: q21 }, ...tl.map(d => ({ label: `document_register.csv · ${docLabel(d)} · name_on_document`, value: d.name_on_document })), ...(app.legal_name ? [{ label: "applications.csv · legal_name", value: app.legal_name }] : [])],
    ["d07_3"], "Confirm the legal name with the applicant: the name on the form must match the trade licence (a recorded difference, not proof of an error).", "Relationship manager", ids(tl));

  // Documents the policy requires for this business that are not in the register
  const codes = new Set(docs.map(d => d.document_code));
  const need = [];   // [code, why]
  for (const c of ["TL", "MOA", "SHR", "RES", "ADR"]) need.push([c, "every applicant"]);
  if (p?.country && p.country !== "United Arab Emirates") need.push(["CGS", `incorporated outside the UAE (${p.country})`]);
  if (p?.businessType === "Licensed payment or financial firm") for (const c of ["LIC", "AML", "FIN"]) need.push([c, "licensed financial firm"]);
  if (p?.businessType === "Investment fund or asset manager") need.push(["FIN", "investment fund"]);
  if (out.items.some(i => HIGHER_RISK_CODES.includes(i.code))) need.push(["SOF", "higher-risk industry (flagged above)"]);
  const missing = need.filter(([c]) => !codes.has(c));
  if (missing.length) add("MISSING_INFORMATION", "DOC_MISSING", `Required document${missing.length === 1 ? "" : "s"} not in the register: ${missing.map(([c]) => DOC_RULES[c].short).join(", ")}`,
    missing.map(([c, why]) => ({ label: `document_register.csv · document_code ${c}`, value: `not sent; required for ${why}` })),
    [...new Set(missing.map(([c]) => DOC_RULES[c].ref))], "Service officer to confirm the document is missing and, if so, ask the applicant for it.", S);
  if (p?.businessType === "Investment fund or asset manager" && !(codes.has("FOD") && codes.has("FML")) && !(codes.has("LIC") && codes.has("AML")))
    add("CLARIFICATION_NEEDED", "DOC_FUND_SET", "Investment fund or asset manager: neither the fund documents nor the licensed-firm documents are complete",
      [ev(p, "businessType", p.businessType), ev(p, "licence", p.licence || "blank"),
        { label: "document_register.csv · document_code", value: `sent: ${["FOD", "FML", "LIC", "AML"].filter(c => codes.has(c)).join(", ") || "none of FOD, FML, LIC, AML"}` }],
      ["d07_3_p3"], "Confirm whether the policy treats this business as an investment fund (offering document and fund manager's licence) or a licensed financial firm (regulator licence and AML policy), then ask for what is missing.", "Compliance officer");
  const owners = num(app.owners_25pct_or_more);
  const idPeople = new Set(docs.filter(d => d.document_code === "IDO").map(d => String(d.person_name || d.document_id).trim().toLowerCase())).size;
  if (owners != null && idPeople < owners) add("MISSING_INFORMATION", "DOC_OWNER_IDS", `Identity documents for ${idPeople} owner${idPeople === 1 ? "" : "s"}, but ${owners} declared with 25% or more`,
    [{ label: "applications.csv · owners_25pct_or_more", value: String(owners) }, { label: "document_register.csv · document_code IDO", value: `${idPeople} people` }],
    ["d07_3_p3", "d07_2_1"], "Service officer to ask for the missing passport or Emirates ID.", S);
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
  if (!cache) cache = DB.applications.map(a => precheck(a));
  return cache;
}
export const precheckById = id => allPrechecks().find(r => r.app.application_id === id);

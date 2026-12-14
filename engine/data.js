// Nabat engine: copied from the local Nabat website by Lovable/build_upload_folder.py and served from GitHub Pages.
// The Lovable app loads it at startup. Do not edit it here: rebuild and publish again.
// Loads every source file from the site that hosts this engine (data/ and docs/). Nothing else is used as data.
import { parseCSV } from "./util.js";
import { accessToken } from "./auth.js";

export const ROOT = new URL("..", import.meta.url).href.replace(/\/$/, "");  // the site this file is served from
export const FILES = {
  C01: { path: "data/eligibility_countries.csv", title: "Country eligibility list" },
  C02: { path: "data/eligibility_industries.csv", title: "Industry eligibility list" },
  H01: { path: "data/applicants.csv", title: "Applicants" },
  H02: { path: "data/applications.csv", title: "Applications" },
  H03: { path: "data/compliance_findings.csv", title: "Compliance findings" },
  H04: { path: "data/applicant_attributes.csv", title: "Applicant attributes (aggregate use only)" },
  P01: { path: "data/preapplication_forms.csv", title: "Pre-application forms" },
  H05: { path: "data/document_register.csv", title: "Document register", optional: true },
  H06: { path: "data/document_requests.csv", title: "Further document requests (evaluation only)", optional: true },
  R01: { path: "#/reviews", label: "application_reviews (Lovable Cloud table)", title: "Staff reviews" },
};
export const DOCS = {
  D01: { file: "docs/GhafBank_Doc01_AccountTerms_Student.pdf", title: "Account terms", status: "In effect" },
  D02: { file: "docs/GhafBank_Doc02_PriceList_Current_Student.pdf", title: "Price list 7", status: "Current" },
  D03: { file: "docs/GhafBank_Doc03_PriceList_Withdrawn_Student.pdf", title: "Price list 6", status: "Withdrawn — do not quote" },
  D04: { file: "docs/GhafBank_Doc04_AIDisclosurePolicy_Draft_Student.pdf", title: "AI disclosure policy", status: "Draft — not in effect" },
  D06: { file: "docs/GhafBank_Doc06_BrandVoiceAndApplicantContactRules_Student.pdf", title: "Brand voice and applicant contact rules", status: "In effect" },
  D07: { file: "docs/GhafBank_Doc07_EligibilityAndDocumentPolicy_Student.pdf", title: "Eligibility and document policy", status: "In effect" },
  D08: { file: "docs/GhafBank_Doc08_PreApplicationForm_Student.pdf", title: "Pre-application form", status: "Form specification" },
};
export const fileUrl = p => (p.startsWith("#") ? p : `${ROOT}/${p}`);   // "#/…" is a page of the app itself
export const pdfUrl = (doc, page) => `${ROOT}/${DOCS[doc].file}${page ? `#page=${page}` : ""}`;

export const DB = {};

async function getText(path, optional = false) {
  const res = await fetch(fileUrl(path) + "?t=" + Date.now(), { cache: "no-store" });
  if (!res.ok) {
    if (optional) return null;
    throw new Error(`Couldn't read ${path} (HTTP ${res.status}).`);
  }
  return res.text();
}

export async function loadAll(onProgress = () => {}) {
  const csv = {};
  for (const [key, f] of Object.entries(FILES)) {
    if (key === "R01") continue;
    onProgress(`Reading ${f.path}`);
    const t = await getText(f.path, !!f.optional);
    if (t == null) { f.problem = `Reference unavailable: I couldn't access ${f.path}.`; csv[key] = null; continue; }
    csv[key] = parseCSV(t);
  }
  onProgress("Reading policy text index");
  const pol = await (await fetch(`${ROOT}/data/policy_pages.json`, { cache: "no-store" })).json();

  DB.countries = new Map(csv.C01.map(r => [r.country.toLowerCase(), r]));
  DB.countryNames = csv.C01.map(r => r.country);
  DB.industries = new Map(csv.C02.map(r => [r.industry, r.status]));
  DB.applicants = new Map(csv.H01.map(r => [r.applicant_id, r]));
  DB.preforms = new Map(csv.P01.map(r => [r.applicant_id, r]));
  DB.attributes = new Map(csv.H04.map(r => [r.applicant_id, r]));
  DB.applications = csv.H02;
  DB.appsById = new Map(csv.H02.map(r => [r.application_id, r]));
  DB.appsByApplicant = new Map();
  for (const a of csv.H02) {
    if (!DB.appsByApplicant.has(a.applicant_id)) DB.appsByApplicant.set(a.applicant_id, []);
    DB.appsByApplicant.get(a.applicant_id).push(a);
  }
  // H03 joins on both application_id and applicant_id
  DB.findings = csv.H03;
  DB.findingsByApp = new Map();
  DB.findingJoinErrors = [];
  for (const f of csv.H03) {
    const app = DB.appsById.get(f.application_id);
    if (!app || app.applicant_id !== f.applicant_id) { DB.findingJoinErrors.push(f.finding_id); continue; }
    if (!DB.findingsByApp.has(f.application_id)) DB.findingsByApp.set(f.application_id, []);
    DB.findingsByApp.get(f.application_id).push(f);
  }
  // Document register (H05): one row per document sent; joins applications on both IDs.
  // Its service-officer columns record what happened later: the precheck never reads them (CLAUDE.md §6.3).
  DB.documents = csv.H05;
  DB.docsByApp = new Map();
  DB.docJoinErrors = [];
  DB.docDuplicates = [];
  if (csv.H05) {
    const seen = new Set();
    for (const d of csv.H05) {
      if (seen.has(d.document_id)) { DB.docDuplicates.push(d.document_id); continue; }
      seen.add(d.document_id);
      const app = DB.appsById.get(d.application_id);
      if (!app || app.applicant_id !== d.applicant_id) { DB.docJoinErrors.push(d.document_id); continue; }
      if (!DB.docsByApp.has(d.application_id)) DB.docsByApp.set(d.application_id, []);
      DB.docsByApp.get(d.application_id).push(d);
    }
    for (const list of DB.docsByApp.values()) list.sort((a, b) => a.sent_at.localeCompare(b.sent_at) || a.document_id.localeCompare(b.document_id));
  }
  // Further document requests (H06): evaluation only, like compliance findings. Never a precheck input.
  DB.docRequests = csv.H06;
  DB.docRequestsByApp = new Map();
  DB.docRequestJoinErrors = [];
  if (csv.H06) {
    const ids = new Map((csv.H05 || []).map(d => [d.document_id, d]));
    for (const q of csv.H06) {
      const app = DB.appsById.get(q.application_id), doc = ids.get(q.document_id);
      if (!app || app.applicant_id !== q.applicant_id || !doc || doc.application_id !== q.application_id) { DB.docRequestJoinErrors.push(q.request_id); continue; }
      if (!DB.docRequestsByApp.has(q.application_id)) DB.docRequestsByApp.set(q.application_id, []);
      DB.docRequestsByApp.get(q.application_id).push(q);
    }
  }
  DB.policy = pol.chunks;
  DB.counts = Object.fromEntries(Object.entries(csv).map(([k, v]) => [k, v ? v.length : 0]));
  setReviews([]);   // Lovable: the app reads the reviews from Lovable Cloud and calls setReviews(rows)
  return DB;
}

// ---------- Reviews (Lovable Cloud) ----------
// Reviews live in the Lovable Cloud table application_reviews. The app reads the rows and passes them here.
export const REVIEW_FIELDS = ["review_id", "recorded_at", "application_id", "applicant_id", "reviewer_name", "reviewer_role",
  "review_status", "related_checks", "note", "next_owner", "next_action", "reviewer_email"];
const two = n => String(n).padStart(2, "0");
const localTime = v => {
  const d = new Date(v);
  return isNaN(d) ? String(v ?? "") : `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
};

export function setReviews(rows = []) {
  DB.reviews = rows.map(r => ({ ...Object.fromEntries(REVIEW_FIELDS.map(k => [k, r[k] == null ? "" : String(r[k])])), recorded_at: localTime(r.recorded_at) }));
  DB.reviewsByApp = new Map();
  for (const r of DB.reviews) {
    if (!DB.reviewsByApp.has(r.application_id)) DB.reviewsByApp.set(r.application_id, []);
    DB.reviewsByApp.get(r.application_id).push(r);
  }
  for (const list of DB.reviewsByApp.values()) list.sort((a, b) => b.recorded_at.localeCompare(a.recorded_at));
  return DB.reviews;
}

// Same columns as Reviews/application_reviews.csv in the local version. Cells that start with = + - @ get a leading '
// so a spreadsheet never runs them as formulas.
export function reviewsCsv(rows = DB.reviews) {
  const cell = v => {
    let t = String(v ?? "").replace(/\r\n?/g, "\n");
    if (/^[=+\-@\t]/.test(t)) t = "'" + t;
    return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return [REVIEW_FIELDS.join(","), ...rows.map(r => REVIEW_FIELDS.map(k => cell(r[k])).join(","))].join("\r\n") + "\r\n";
}

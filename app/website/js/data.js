// Loads every source file from the Ghaf_Agent folder. Nothing else is used as data.
import { parseCSV } from "./util.js";

export const ROOT = "..";            // website/ sits inside Ghaf_Agent/
export const FILES = {
  C01: { path: "Data/eligibility_countries.csv", title: "Country eligibility list" },
  C02: { path: "Data/eligibility_industries.csv", title: "Industry eligibility list" },
  H01: { path: "Data/applicants.csv", title: "Applicants" },
  H02: { path: "Data/applications.csv", title: "Applications" },
  H03: { path: "Data/compliance_findings.csv", title: "Compliance findings" },
  H04: { path: "Data/applicant_attributes.csv", title: "Applicant attributes (aggregate use only)" },
  P01: { path: "Data/preapplication_forms.csv", title: "Pre-application forms" },
  R01: { path: "Reviews/application_reviews.csv", title: "Staff reviews" },
};
export const DOCS = {
  D01: { file: "Docs/GhafBank_Doc01_AccountTerms_Student.pdf", title: "Account terms", status: "In effect" },
  D02: { file: "Docs/GhafBank_Doc02_PriceList_Current_Student.pdf", title: "Price list 7", status: "Current" },
  D03: { file: "Docs/GhafBank_Doc03_PriceList_Withdrawn_Student.pdf", title: "Price list 6", status: "Withdrawn — do not quote" },
  D04: { file: "Docs/GhafBank_Doc04_AIDisclosurePolicy_Draft_Student.pdf", title: "AI disclosure policy", status: "Draft — not in effect" },
  D06: { file: "Docs/GhafBank_Doc06_BrandVoiceAndApplicantContactRules_Student.pdf", title: "Brand voice and applicant contact rules", status: "In effect" },
  D07: { file: "Docs/GhafBank_Doc07_EligibilityAndDocumentPolicy_Student.pdf", title: "Eligibility and document policy", status: "In effect" },
  D08: { file: "Docs/GhafBank_Doc08_PreApplicationForm_Student.pdf", title: "Pre-application form", status: "Form specification" },
};
export const fileUrl = p => `${ROOT}/${p}`;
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
    csv[key] = parseCSV(await getText(f.path));
  }
  onProgress("Reading policy text index");
  const pol = await (await fetch("data/policy_pages.json", { cache: "no-store" })).json();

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
  DB.policy = pol.chunks;
  DB.counts = Object.fromEntries(Object.entries(csv).map(([k, v]) => [k, v.length]));
  await loadReviews();
  return DB;
}

export async function loadReviews() {
  const t = await getText(FILES.R01.path, true);
  DB.reviews = t ? parseCSV(t) : [];
  DB.reviewsByApp = new Map();
  for (const r of DB.reviews) {
    if (!DB.reviewsByApp.has(r.application_id)) DB.reviewsByApp.set(r.application_id, []);
    DB.reviewsByApp.get(r.application_id).push(r);
  }
  for (const list of DB.reviewsByApp.values()) list.sort((a, b) => b.recorded_at.localeCompare(a.recorded_at));
  return DB.reviews;
}

// Is the local review server running? (Static hosting such as GitHub Pages has no server.)
export async function serverStatus() {
  try {
    const r = await fetch(`${ROOT}/api/health`, { cache: "no-store" });
    if (!r.ok) return { ok: false };
    return await r.json();
  } catch { return { ok: false }; }
}

export async function saveReview(review) {
  const r = await fetch(`${ROOT}/api/reviews`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(review),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || `Save failed (HTTP ${r.status}).`);
  await loadReviews();
  return body.review;
}

// Sign-in with the local server: the server checks the password and sets a session cookie.
export async function serverLogin(username, password) {
  const r = await fetch(`${ROOT}/api/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || `Sign-in failed (HTTP ${r.status}).`);
  return body.user;
}

export async function serverLogout() {
  await fetch(`${ROOT}/api/logout`, { method: "POST" }).catch(() => {});
}

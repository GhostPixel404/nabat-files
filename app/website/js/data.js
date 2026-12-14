// Loads every source file from the Ghaf_Agent folder. Nothing else is used as data.
import { parseCSV } from "./util.js";
import { accessToken } from "./auth.js";

export const ROOT = "..";            // website/ sits inside Ghaf_Agent/
export const FILES = {
  C01: { path: "Data/eligibility_countries.csv", title: "Country eligibility list" },
  C02: { path: "Data/eligibility_industries.csv", title: "Industry eligibility list" },
  H01: { path: "Data/applicants.csv", title: "Applicants" },
  H02: { path: "Data/applications.csv", title: "Applications" },
  H03: { path: "Data/compliance_findings.csv", title: "Compliance findings" },
  H04: { path: "Data/applicant_attributes.csv", title: "Applicant attributes (aggregate use only)" },
  P01: { path: "Data/preapplication_forms.csv", title: "Pre-application forms" },
  H05: { path: "Data/document_register.csv", title: "Document register", optional: true },
  H06: { path: "Data/document_requests.csv", title: "Further document requests (evaluation only)", optional: true },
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
  await loadReviews();
  return DB;
}

export async function loadReviews() {
  try {
    let rows;
    if (await sharedConfig()) {
      useSharedTable();
      rows = await sharedSelect();
    } else {
      const t = await getText(FILES.R01.path, true);
      rows = t ? parseCSV(t) : [];
      REVIEWS.canWrite = viaServer;
    }
    REVIEWS.error = "";
    setReviewRows(rows);
  } catch (e) {
    REVIEWS.canWrite = false;
    REVIEWS.error = e.message;
    FILES.R01.problem = `${e.message} Reviews can't be shown or saved until it can be reached; try reloading the page.`;
    if (!DB.reviews) setReviewRows([]);       // keep what was already shown if a later refresh fails
  }
  return DB.reviews;
}

// ---------- Where reviews live ----------
// - "file" (default): Reviews/application_reviews.csv. The local server adds reviews; static hosting only shows them.
// - "shared": the Lovable Cloud table application_reviews, used when website/shared_reviews.json exists.
//   The local app, the GitHub site and the Lovable app then all read and add the same reviews.
//   The browser talks to the table directly with its publishable key, which is meant to be public:
//   the table's own rules allow reading and adding reviews, never changing or deleting them.
export const REVIEWS = { store: "file", canWrite: false, error: "", where: "Reviews/application_reviews.csv" };
export const REVIEW_FIELDS = ["review_id", "recorded_at", "application_id", "applicant_id", "reviewer_name", "reviewer_role",
  "review_status", "related_checks", "note", "next_owner", "next_action", "reviewer_email"];
// With staff accounts, Lovable Cloud fills in the reviewer's name, role and email from the staff list itself.
const BY_CLOUD = ["reviewer_name", "reviewer_role", "reviewer_email"];
const SHARED_CONFIG_URL = new URL("../shared_reviews.json", import.meta.url).href;
let viaServer = false;
let shared;                       // undefined: not read yet; null: no shared table

// The local server saves reviews in "file" mode. Call before loadAll().
export function setReviewServer(server) { viaServer = !!(server && server.ok && server.writable); }

function useSharedTable() {
  Object.assign(REVIEWS, { store: "shared", canWrite: true, where: "the shared reviews table (Lovable Cloud)" });
  Object.assign(FILES.R01, { path: "#/reviews", label: "application_reviews (shared Lovable Cloud table)", problem: "",
    savedTo: "the shared reviews table, so they appear in the local app, on the GitHub site and in the Lovable app" });
}

// The Lovable Cloud project's address and publishable key (website/shared_reviews.json), or null.
export const sharedSettings = () => sharedConfig();
export const reviewsNeedAccounts = () => !!shared?.accounts;

async function sharedConfig() {
  if (shared !== undefined) return shared;
  shared = null;
  let res;
  try {
    res = await fetch(SHARED_CONFIG_URL + "?t=" + Date.now(), { cache: "no-store" });
  } catch {
    return shared;
  }
  if (!res.ok) return shared;
  const c = await res.json().catch(() => null);
  const url = String(c?.url || "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\/[^/\s]+$/.test(url) || !String(c?.key || "").trim()) {
    throw new Error("website/shared_reviews.json is incomplete: it needs the table's address (url) and its publishable key (key).");
  }
  shared = { url, key: String(c.key).trim(), table: String(c.table || "application_reviews"), accounts: c.accounts === true };
  return shared;
}

async function sharedFetch(path, opts = {}) {
  const headers = { apikey: shared.key, ...(opts.headers || {}) };
  if (shared.accounts) {
    // Staff accounts: the table only answers a signed-in member of staff, so every call carries their session.
    const token = await accessToken();
    if (!token) throw new Error("Your sign-in has ended. Reload the page and sign in again.");
    headers.Authorization = `Bearer ${token}`;
  } else if (shared.key.startsWith("eyJ")) headers.Authorization = `Bearer ${shared.key}`;   // older keys are JWTs and go here too
  let res;
  try {
    res = await fetch(`${shared.url}/rest/v1/${path}`, { ...opts, headers, cache: "no-store" });
  } catch {
    throw new Error("Couldn't reach the shared reviews table. Check the internet connection.");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const why = body?.message || body?.error || `HTTP ${res.status}`;
    throw new Error(`The shared reviews table refused the request (${why}).`);
  }
  return body;
}

async function sharedSelect() {
  const rows = [];
  for (let from = 0; ; from += 1000) {              // the table service sends at most 1000 rows at a time
    const cols = shared.accounts ? REVIEW_FIELDS : REVIEW_FIELDS.filter(k => k !== "reviewer_email");   // the column comes with staff accounts
    const page = await sharedFetch(`${encodeURIComponent(shared.table)}?select=${cols.join(",")}&order=recorded_at.asc&offset=${from}&limit=1000`);
    if (!Array.isArray(page)) throw new Error("The shared reviews table sent something unexpected.");
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

const two = n => String(n).padStart(2, "0");
// Shared rows carry a UTC timestamp; show it in this computer's time, in the same format as the reviews file.
const localTime = v => {
  const t = String(v ?? "");
  if (!/T|Z|[+-]\d\d:?\d\d$/.test(t)) return t;
  const d = new Date(t);
  return isNaN(d) ? t : `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
};

function setReviewRows(rows) {
  DB.reviews = rows.map(r => ({ ...Object.fromEntries(REVIEW_FIELDS.map(k => [k, r[k] == null ? "" : String(r[k])])), recorded_at: localTime(r.recorded_at) }));
  DB.reviewsByApp = new Map();
  for (const r of DB.reviews) {
    if (!DB.reviewsByApp.has(r.application_id)) DB.reviewsByApp.set(r.application_id, []);
    DB.reviewsByApp.get(r.application_id).push(r);
  }
  for (const list of DB.reviewsByApp.values()) list.sort((a, b) => b.recorded_at.localeCompare(a.recorded_at));
}

// Is the local review server running? (Static hosting such as GitHub Pages has no server.)
export async function serverStatus() {
  try {
    const r = await fetch(`${ROOT}/api/health`, { cache: "no-store" });
    if (!r.ok) return { ok: false };
    return await r.json();
  } catch { return { ok: false }; }
}

// Adds a review where reviews live. The shared table fills in review_id and recorded_at itself.
export async function saveReview(review) {
  if (REVIEWS.store === "shared") {
    const clean = Object.fromEntries(REVIEW_FIELDS.slice(2).filter(k => k !== "reviewer_email" && !(shared.accounts && BY_CLOUD.includes(k)))
      .map(k => [k, String(review[k] ?? "").replace(/\r\n?/g, "\n").trim()]));
    const saved = await sharedFetch(encodeURIComponent(shared.table), {
      method: "POST",
      headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify(clean),
    });
    await loadReviews();
    return { ...saved[0], recorded_at: localTime(saved[0]?.recorded_at) };
  }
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
// With staff accounts, the browser signs in to Lovable Cloud and gives the server its session token to check instead.
export async function serverLogin(username, password, accessToken) {
  const r = await fetch(`${ROOT}/api/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(accessToken ? { access_token: accessToken } : { username, password }),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || `Sign-in failed (HTTP ${r.status}).`);
  return body.user;
}

export async function serverLogout() {
  await fetch(`${ROOT}/api/logout`, { method: "POST" }).catch(() => {});
}

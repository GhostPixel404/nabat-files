// Nabat engine: copied from the local Nabat website by Lovable/build_upload_folder.py and served from GitHub Pages.
// The Lovable app loads it at startup. Do not edit it here: rebuild and publish again.
// Sign-in check in the browser, used when there is no Nabat server (GitHub Pages, Lovable).
// It compares a salted PBKDF2 hash of the typed password with auth.json, so the password itself is never stored.
// This is a front door only: on a static site anyone who knows a data file's address can still open that file.
// With the local server, the server checks the password instead and refuses every data file until sign-in.
const AUTH_URL = new URL("../auth.json", import.meta.url).href;
const KEY = "nabat.signedIn";
const HOURS = 12;

const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
const unhex = h => new Uint8Array(String(h).match(/../g).map(x => parseInt(x, 16)));

async function pbkdf2(password, saltHex, iterations) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unhex(saltHex), iterations }, key, 256));
}

// Checks the login against auth.json. Returns the username, or throws an Error with a message to show.
export async function checkInBrowser(username, password) {
  const res = await fetch(AUTH_URL, { cache: "no-store" });
  if (!res.ok) throw new Error("Sign-in isn't set up on this site (auth.json is missing).");
  const a = await res.json();
  const sameUser = String(username).trim().toLowerCase() === String(a.username).toLowerCase();
  const samePass = (await pbkdf2(String(password), a.salt, Number(a.iterations))) === a.hash;
  if (!sameUser || !samePass) {
    await new Promise(r => setTimeout(r, 800));
    throw new Error("Wrong username or password.");
  }
  localStorage.setItem(KEY, JSON.stringify({ user: a.username, until: Date.now() + HOURS * 3600e3 }));
  return a.username;
}

// The signed-in username, or null when nobody is signed in on this browser or the sign-in has expired.
export function browserSession() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || "null");
    return s && s.until > Date.now() ? s.user : null;
  } catch {
    return null;
  }
}

export function clearBrowserSession() {
  localStorage.removeItem(KEY);
}

// ---------- Staff accounts (Lovable Cloud) ----------
// When website/shared_reviews.json says "accounts": true, everyone signs in with their own email and password,
// checked by Lovable Cloud's sign-in service. The browser keeps only the Cloud's session tokens, never a password.
// The Cloud's table rules then decide what each account may read or add: only staff on the staff list can read or
// add reviews, and only the admin can read the activity log or change the staff list. The engine can't loosen them.
const CLOUD_FILE = new URL("../shared_reviews.json", import.meta.url).href;
const SESSION_KEY = "nabat.account";
const SESSION_HOURS = 12;                              // sign in again after 12 hours, as with the old sign-in
let cloud;                                             // undefined: not read yet; null: no staff accounts
let lovable = null;                                    // the Lovable app's own session (connect())

// The Cloud project's address and publishable key, when staff accounts are switched on; otherwise null.
export async function accountsSettings() {
  if (lovable) return { url: lovable.url, key: lovable.key };
  if (cloud !== undefined) return cloud;
  cloud = null;
  try {
    const res = await fetch(CLOUD_FILE + "?t=" + Date.now(), { cache: "no-store" });
    if (!res.ok) return cloud;
    const c = await res.json();
    const url = String(c?.url || "").trim().replace(/\/+$/, "");
    if (c?.accounts === true && /^https?:\/\/[^/\s]+$/.test(url) && String(c.key || "").trim()) cloud = { url, key: String(c.key).trim() };
  } catch { /* no file, or not readable: no staff accounts */ }
  return cloud;
}

// The Lovable app signs in with its own Cloud client and passes its session here, so the engine's Admin page and
// activity log use the same account. getToken returns the current access token (or null).
export function connect({ url, key, getToken, me } = {}) {
  lovable = { url: String(url || "").replace(/\/+$/, ""), key: String(key || ""), getToken };
  if (me) saveSession({ ...(readSession() || {}), me: tidyMe(me), email: tidyMe(me).email, until: Date.now() + SESSION_HOURS * 3600e3 });
}

const tidyMe = m => ({ email: String(m.email || "").toLowerCase(), full_name: String(m.full_name || ""), job_role: String(m.job_role || ""), is_admin: m.is_admin === true });
function readSession() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); } catch { return null; }
}
function saveSession(s) { localStorage.setItem(SESSION_KEY, JSON.stringify(s)); }
export function forgetAccount() { localStorage.removeItem(SESSION_KEY); }

// The signed-in staff member ({ email, full_name, job_role, is_admin }), or null.
export function account() {
  const s = readSession();
  if (!s?.me) return null;
  return lovable || s.until > Date.now() ? s.me : null;     // in the Lovable app, its own session decides
}

async function cloudCall(path, { method = "GET", body, token, headers = {} } = {}) {
  const c = await accountsSettings();
  if (!c) throw new Error("Staff accounts aren't switched on for this app.");
  const h = { apikey: c.key, ...headers };
  if (body !== undefined) h["Content-Type"] = "application/json";
  if (token) h.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(c.url + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store" });
  } catch {
    throw new Error("Couldn't reach Lovable Cloud. Check the internet connection and try again.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const e = new Error(data?.msg || data?.message || data?.error_description || data?.error || `HTTP ${res.status}`);
    e.status = res.status; e.code = data?.error_code || data?.code || ""; e.raw = data;
    throw e;
  }
  return data;
}

// Plain-language messages for the sign-in service's errors.
function signInProblem(e, what) {
  const m = String(e.message || "");
  if (/couldn't reach/i.test(m)) return m;
  if (e.status === 429 || /rate limit|too many/i.test(m)) return "Too many attempts. Wait a few minutes, then try again.";
  if (/not confirmed/i.test(m) || e.code === "email_not_confirmed") return "Confirm your email first: open the link Nabat's sign-in service sent you, then sign in.";
  if (what === "signin" && (e.status === 400 || /invalid login|invalid_grant/i.test(m))) return "Wrong email or password.";
  if (what === "signup" && (e.status >= 500 || /database error/i.test(m))) return "This email isn't on Nabat's staff list, so it can't have an account. Ask the admin to add it, then try again.";
  if (what === "signup" && /already registered|already exists/i.test(m)) return "There's already an account for this email. Sign in, or use “Forgot your password?”.";
  if (/password/i.test(m) && (e.status === 422 || e.status === 400)) return `The sign-in service refused that password: ${m}`;
  if (/signups? not allowed|email.*disabled|provider is not enabled/i.test(m)) return "Email sign-in isn't switched on in Lovable Cloud yet. Ask the admin.";
  return `The sign-in service refused the request: ${m}`;
}

const emailOk = e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
export const MIN_PASSWORD = 8;
// Where the emailed links (confirm the account, reset the password) bring the person back to: this page.
const backHere = () => encodeURIComponent(location.origin + location.pathname);

// Reads the signed-in person's row on the staff list. Throws if the email isn't on it, or was removed.
async function readMe(token, email) {
  const rows = await cloudCall(`/rest/v1/staff?select=email,full_name,job_role,is_admin,active&email=eq.${encodeURIComponent(email)}`, { token });
  const me = Array.isArray(rows) ? rows[0] : null;
  if (!me || me.active !== true) throw new Error("Your email isn't on Nabat's staff list, or the admin has removed it. Ask the admin.");
  return tidyMe(me);
}

async function startSession(t) {
  const email = String(t.user?.email || "").toLowerCase();
  const me = await readMe(t.access_token, email);
  saveSession({ access_token: t.access_token, refresh_token: t.refresh_token, expires_at: Date.now() + (Number(t.expires_in) || 3600) * 1000,
    email, me, until: Date.now() + SESSION_HOURS * 3600e3 });
  return me;
}

export async function signIn(email, password) {
  email = String(email || "").trim().toLowerCase();
  if (!emailOk(email)) throw new Error("Enter your work email address.");
  let t;
  try { t = await cloudCall("/auth/v1/token?grant_type=password", { method: "POST", body: { email, password: String(password || "") } }); }
  catch (e) { await new Promise(r => setTimeout(r, 600)); throw new Error(signInProblem(e, "signin")); }
  try { return await startSession(t); }
  catch (e) { await signOutAccount(t.access_token); throw e; }
}

export async function signUp(email, password) {
  email = String(email || "").trim().toLowerCase();
  if (!emailOk(email)) throw new Error("Enter your work email address.");
  if (String(password || "").length < MIN_PASSWORD) throw new Error(`Choose a password of at least ${MIN_PASSWORD} characters.`);
  let r;
  try { r = await cloudCall(`/auth/v1/signup?redirect_to=${backHere()}`, { method: "POST", body: { email, password } }); }
  catch (e) { throw new Error(signInProblem(e, "signup")); }
  if (r?.access_token) return { signedIn: await startSession(r) };      // only when the Cloud doesn't ask for confirmation
  return { confirm: true };
}

export async function sendPasswordReset(email) {
  email = String(email || "").trim().toLowerCase();
  if (!emailOk(email)) throw new Error("Enter your work email address.");
  try { await cloudCall(`/auth/v1/recover?redirect_to=${backHere()}`, { method: "POST", body: { email } }); }
  catch (e) { throw new Error(signInProblem(e, "reset")); }
}

// After an emailed link: the page address ends with #access_token=…&type=signup|recovery, or #error=….
// Returns null when the address isn't such a link; otherwise { type, me } or { error }. Removes the tokens from the address.
export async function takeLinkFromAddress() {
  const h = new URLSearchParams(location.hash.replace(/^#/, ""));
  if (!h.has("access_token") && !h.has("error") && !h.has("error_description")) return null;
  history.replaceState(null, "", location.pathname + location.search);
  if (!h.has("access_token")) {
    const why = h.get("error_description") || h.get("error") || "the link didn't work";
    return { error: /expired|invalid/i.test(why) ? "That link has expired or was already used. Ask for a new one." : `The link didn't work: ${why}.` };
  }
  const t = { access_token: h.get("access_token"), refresh_token: h.get("refresh_token"), expires_in: h.get("expires_in") };
  try {
    const user = await cloudCall("/auth/v1/user", { token: t.access_token });
    const me = await startSession({ ...t, user });
    return { type: h.get("type") || "signup", me };
  } catch (e) {
    return { error: e.message };
  }
}

export async function setNewPassword(password) {
  if (String(password || "").length < MIN_PASSWORD) throw new Error(`Choose a password of at least ${MIN_PASSWORD} characters.`);
  const token = await accessToken();
  if (!token) throw new Error("Your sign-in has ended. Ask for a new link.");
  try { await cloudCall("/auth/v1/user", { method: "PUT", token, body: { password } }); }
  catch (e) { throw new Error(signInProblem(e, "password")); }
}

// A current access token for the Cloud's tables, renewed when it is about to run out; null when signed out.
export async function accessToken() {
  if (lovable?.getToken) return (await lovable.getToken()) || null;
  const s = readSession();
  if (!s?.access_token || !(s.until > Date.now())) return null;
  if (s.expires_at - Date.now() > 60e3) return s.access_token;
  try {
    const t = await cloudCall("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: { refresh_token: s.refresh_token } });
    saveSession({ ...s, access_token: t.access_token, refresh_token: t.refresh_token, expires_at: Date.now() + (Number(t.expires_in) || 3600) * 1000 });
    return t.access_token;
  } catch (e) {
    if (e.status && e.status < 500) forgetAccount();   // the session was ended or revoked
    return null;
  }
}

export async function signOutAccount(token) {
  const t = token || readSession()?.access_token;
  forgetAccount();
  if (t && !lovable) await cloudCall("/auth/v1/logout", { method: "POST", token: t }).catch(() => {});
}

// Reads the staff list again for the signed-in person (their name, role or admin status may have changed, or they
// may have been removed). Returns the updated details; throws with a message to show if they can no longer use Nabat.
export async function checkAccount() {
  const s = readSession();
  const token = await accessToken();
  if (!s || !token) throw new Error("Your sign-in has ended. Sign in again.");
  try {
    const me = await readMe(token, s.email);
    saveSession({ ...readSession(), me });
    return me;
  } catch (e) {
    if (/staff list/.test(e.message)) await signOutAccount();
    throw e;
  }
}

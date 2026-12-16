// Nabat engine: copied from the local Nabat website by Lovable/build_upload_folder.py and served from GitHub Pages.
// The Lovable app loads it at startup. Do not edit it here: rebuild and publish again.
// Sign-in check in the browser, used when there is no Nabat server (GitHub Pages, Lovable).
// It compares a salted PBKDF2 hash of the typed password with auth.json, so the password itself is never stored.
// This is a front door only: on a static site anyone who knows a data file's address can still open that file.
// With the local server, the server checks the password instead and refuses every data file until sign-in.
const AUTH_URL = new URL("../auth.json", import.meta.url).href;
const KEY = "nabat.signedIn";
const HOURS = 12;

// ---------- Signed out when the site is closed ----------
// Sign-ins are kept in sessionStorage: it belongs to one browser tab, survives a refresh, and is deleted when the tab
// (or the browser) is closed. A browser that reopens closed tabs can bring sessionStorage back, so the time this tab
// last left Nabat is noted too: a sign-in that comes back more than REOPEN_SECONDS after leaving is dropped.
const LEFT_KEY = "nabat.leftAt", CLOSED_KEY = "nabat.closed";
const REOPEN_SECONDS = 60;
const tab = () => { try { return globalThis.sessionStorage || null; } catch { return null; } };
const leftTooLong = () => {
  const t = Number(tab()?.getItem(LEFT_KEY));
  return t > 0 && Date.now() - t > REOPEN_SECONDS * 1000;
};
if (typeof window !== "undefined" && window.addEventListener) {
  window.addEventListener("pagehide", () => tab()?.setItem(LEFT_KEY, String(Date.now())));
  // Back to a page the browser kept in memory (the Back button), after being away: start again, signed out.
  window.addEventListener("pageshow", e => {
    if (e.persisted && leftTooLong()) { tab()?.setItem(CLOSED_KEY, "1"); location.reload(); }
  });
}

// Call once when the page starts, before reading any sign-in. True when this tab is coming back after Nabat was
// closed or left for more than a minute, so its sign-in must be dropped. A refresh is quicker than that.
export function reopenedAfterLeaving() {
  const t = tab();
  const r = t?.getItem(CLOSED_KEY) === "1" || leftTooLong();
  t?.removeItem(CLOSED_KEY);
  t?.removeItem(LEFT_KEY);
  return r;
}

// Before this change, sign-ins were kept in localStorage, which survives closing the browser. Remove any left there.
let oldToken = null;
try {
  const ls = globalThis.localStorage;
  if (ls) {
    oldToken = JSON.parse(ls.getItem("nabat.account") || "null")?.access_token || null;
    ls.removeItem("nabat.account");
    ls.removeItem(KEY);
  }
} catch { /* storage blocked or unreadable: nothing to remove */ }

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
  rememberSignIn(a.username);
  return a.username;
}

// Notes in this tab that the old shared login is signed in (with the local server, after the server checked it).
export function rememberSignIn(user) {
  tab()?.setItem(KEY, JSON.stringify({ user, until: Date.now() + HOURS * 3600e3 }));
}

// The signed-in username, or null when nobody is signed in on this browser or the sign-in has expired.
export function browserSession() {
  try {
    const s = JSON.parse(tab()?.getItem(KEY) || "null");
    return s && s.until > Date.now() ? s.user : null;
  } catch {
    return null;
  }
}

export function clearBrowserSession() {
  tab()?.removeItem(KEY);
}

// ---------- Other open Nabat tabs ----------
// With the local server, one sign-in cookie serves every tab of the browser. A tab that opens without a sign-in of
// its own ends the server's sign-in only when no other Nabat tab is signed in, so one tab never signs out another.
const ASK = "anyone signed in?", HERE = "signed in";
const listener = typeof window !== "undefined" && typeof BroadcastChannel === "function" ? new BroadcastChannel("nabat.tabs") : null;
if (listener) listener.onmessage = e => { if (e.data === ASK && (account() || browserSession())) listener.postMessage(HERE); };
export function otherTabSignedIn(ms = 400) {
  if (!listener) return Promise.resolve(false);
  return new Promise(resolve => {
    const ask = new BroadcastChannel("nabat.tabs");
    const done = v => { clearTimeout(timer); ask.close(); resolve(v); };
    const timer = setTimeout(() => done(false), ms);
    ask.onmessage = e => { if (e.data === HERE) done(true); };
    ask.postMessage(ASK);
  });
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

// The Lovable app's authenticator code step runs before connect() (below), where the engine can't find the Cloud's
// settings file, so the app passes the Cloud's address and publishable key here first. Signs no one in.
export function useCloud({ url, key } = {}) {
  url = String(url || "").trim().replace(/\/+$/, ""); key = String(key || "").trim();
  if (!lovable && /^https?:\/\/[^/\s]+$/.test(url) && key) cloud = { url, key };
}

// The Lovable app signs in with its own Cloud client and passes its session here, so the engine's Admin page and
// activity log use the same account. getToken returns the current access token (or null); useSession(session), if
// given, hands the Lovable client the new session after an authenticator code is checked on the Your account page.
export function connect({ url, key, getToken, me, useSession } = {}) {
  lovable = { url: String(url || "").replace(/\/+$/, ""), key: String(key || ""), getToken, useSession };
  if (me) saveSession({ ...(readSession() || {}), me: tidyMe(me), email: tidyMe(me).email, until: Date.now() + SESSION_HOURS * 3600e3 });
}

const tidyMe = m => ({ email: String(m.email || "").toLowerCase(), full_name: String(m.full_name || ""), job_role: String(m.job_role || ""), is_admin: m.is_admin === true });
function readSession() {
  try { return JSON.parse(tab()?.getItem(SESSION_KEY) || "null"); } catch { return null; }
}
function saveSession(s) { tab()?.setItem(SESSION_KEY, JSON.stringify(s)); }
export function forgetAccount() { tab()?.removeItem(SESSION_KEY); }

// Whether a saved session has finished signing in: the password, plus the authenticator code for someone who has
// turned an authenticator app on. (A session saved by an earlier version, without "ready", counts if it passed a code.)
const isReady = s => (typeof s.ready === "boolean" ? s.ready : s.level === "aal2");

// The signed-in staff member ({ email, full_name, job_role, is_admin }), or null. Someone who has turned on an
// authenticator app is signed in only after its code: until then the sign-in is waiting (pendingSignIn).
export function account() {
  const s = readSession();
  if (!s?.me) return null;
  if (lovable) return s.me;                                 // in the Lovable app, its own session decides
  return s.until > Date.now() && isReady(s) ? s.me : null;
}

// The email of a sign-in that has passed the password and still needs the authenticator code, or null.
export function pendingSignIn() {
  const s = readSession();
  return !lovable && s?.access_token && s.until > Date.now() && !isReady(s) ? s.email : null;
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

// Ends, at the Cloud, the session that an earlier version kept in localStorage (removed above). Best effort.
export async function endOldSavedSession() {
  const t = oldToken;
  oldToken = null;
  if (t && !lovable) await cloudCall("/auth/v1/logout?scope=local", { method: "POST", token: t }).catch(() => {});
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

// ---------- Demo sign-in (the GitHub site, for demo day) ----------
// The GitHub site can offer a "Sign in as demo guest" button for one shared guest account. Its email and password are
// in demo_login.json next to index.html, which only the GitHub build has (from Lovable/demo_login.json, copied by
// Lovable/build_upload_folder.py). That file is public: anyone can read it. So the account must be an ordinary staff
// account (not an admin) with a password used nowhere else, and it should be removed from the staff list after the demo.
// No file, or an empty one: no button. The local app and the Lovable app have no such file.
const DEMO_URL = new URL("../demo_login.json", import.meta.url).href;
let demo;
export function demoLogin() {
  demo ??= (async () => {
    try {
      const res = await fetch(DEMO_URL, { cache: "no-store" });
      if (!res.ok) return null;
      const d = await res.json();
      const email = String(d?.email || "").trim().toLowerCase(), password = String(d?.password || "");
      return emailOk(email) && password ? { email, password } : null;
    } catch { return null; }
  })();
  return demo;
}
// Whether this email is the shared demo account (its Your account page doesn't offer an authenticator app).
export async function isDemoAccount(email) {
  const d = await demoLogin();
  return !!d && d.email === String(email || "").trim().toLowerCase();
}
// Where the emailed links (confirm the account, reset the password) bring the person back to: this page.
const backHere = () => encodeURIComponent(location.origin + location.pathname);

// Reads the signed-in person's row on the staff list. Throws if the email isn't on it, or was removed.
async function readMe(token, email) {
  const rows = await cloudCall(`/rest/v1/staff?select=email,full_name,job_role,is_admin,active&email=eq.${encodeURIComponent(email)}`, { token });
  const me = Array.isArray(rows) ? rows[0] : null;
  if (!me || me.active !== true) throw new Error("Your email isn't on Nabat's staff list, or the admin has removed it. Ask the admin.");
  return tidyMe(me);
}

// Saves the session after the password (or an emailed link). The staff list is read first, so someone the admin removed
// is turned away before being asked for a code. Someone with an authenticator app turned on is signed in only after
// its code (useVerifiedSession); everyone else is signed in now.
async function startSession(t) {
  const email = String(t.user?.email || "").toLowerCase();
  const me = await readMe(t.access_token, email);
  const level = sessionLevel(t.access_token);
  const ready = level === "aal2" || !(await verifiedAuthenticator(t.access_token).catch(() => true));
  saveSession({ access_token: t.access_token, refresh_token: t.refresh_token, expires_at: Date.now() + (Number(t.expires_in) || 3600) * 1000,
    email, me, level, ready, until: Date.now() + SESSION_HOURS * 3600e3 });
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
    saveSession({ ...s, access_token: t.access_token, refresh_token: t.refresh_token, expires_at: Date.now() + (Number(t.expires_in) || 3600) * 1000,
      level: sessionLevel(t.access_token) });
    return t.access_token;
  } catch (e) {
    if (e.status && e.status < 500) forgetAccount();   // the session was ended or revoked
    return null;
  }
}

// scope "global" (the Sign out button) ends every session of this account; "local" ends only this tab's.
export async function signOutAccount(token, scope = "global") {
  const t = token || readSession()?.access_token;
  forgetAccount();
  if (t && !lovable) await cloudCall(`/auth/v1/logout?scope=${scope === "local" ? "local" : "global"}`, { method: "POST", token: t }).catch(() => {});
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

// ---------- Authenticator app (optional second sign-in step) ----------
// Each person may turn on an authenticator app on their phone (Google Authenticator, Microsoft Authenticator,
// 1Password and the like; the codes are TOTP) from the Your account page. From then on they sign in with their password
// and a 6-digit code; without one, the password is enough. Lovable Cloud's sign-in service keeps the app's secret and
// checks each code: the browser shows the setup QR code once and never stores the secret. A session that has passed
// the code is level "aal2"; from Step 22 the database rules refuse a password-only session for anyone who has turned
// an authenticator on (Lovable/step22_authenticator). The Lovable app uses these functions too, with its own session.

// The session's level from its access token: "aal2" after the authenticator code, otherwise "aal1". Only read here;
// the sign-in service and the database check the token itself.
export function sessionLevel(token) {
  try {
    const part = String(token || "").split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(part + "===".slice((part.length + 3) % 4))).aal === "aal2" ? "aal2" : "aal1";
  } catch {
    return "aal1";
  }
}

const tokenFor = async token => token || (await accessToken());

// The person's authenticator app ({ id, created_at }) if they have turned one on, otherwise null.
async function verifiedAuthenticator(token) {
  let user;
  try { user = await cloudCall("/auth/v1/user", { token }); }
  catch (e) { throw new Error(codeProblem(e)); }
  const f = (user?.factors || []).find(x => x.factor_type === "totp" && x.status === "verified");
  return f ? { id: f.id, created_at: f.created_at || "" } : null;
}

// What the sign-in still needs: null when nothing (no authenticator app turned on, or the code already passed);
// { step: "verify", factorId } when the person must type the code from their authenticator app.
export async function authenticatorStep(token) {
  token = await tokenFor(token);
  if (!token) throw new Error("Your sign-in has ended. Sign in again.");
  if (sessionLevel(token) === "aal2") return null;
  const f = await verifiedAuthenticator(token);
  return f ? { step: "verify", factorId: f.id } : null;
}

// For the Your account page: { on, factorId, since } (since: when it was turned on, an ISO time or "").
export async function authenticatorStatus(token) {
  token = await tokenFor(token);
  if (!token) throw new Error("Your sign-in has ended. Sign in again.");
  const f = await verifiedAuthenticator(token);
  return f ? { on: true, factorId: f.id, since: f.created_at } : { on: false, factorId: "", since: "" };
}

// Turns the person's authenticator app off; from then on the password alone signs them in. The sign-in service
// allows this only to a session that passed the code.
export async function turnOffAuthenticator(token, factorId) {
  token = await tokenFor(token);
  try { await cloudCall(`/auth/v1/factors/${encodeURIComponent(factorId)}`, { method: "DELETE", token }); }
  catch (e) { throw new Error(codeProblem(e)); }
}

// Starts setting up an authenticator app: { factorId, qr (an SVG picture as a data: address), secret, uri }.
// A setup that was started earlier and never finished is removed first, so starting again always works.
export async function startEnrolment(token) {
  token = await tokenFor(token);
  try {
    const user = await cloudCall("/auth/v1/user", { token });
    for (const f of user?.factors || []) {
      if (f.status !== "verified") await cloudCall(`/auth/v1/factors/${encodeURIComponent(f.id)}`, { method: "DELETE", token }).catch(() => {});
    }
    const r = await cloudCall("/auth/v1/factors", { method: "POST", token,
      body: { factor_type: "totp", issuer: "Nabat", friendly_name: `Nabat ${new Date().toISOString().slice(0, 16).replace("T", " ")}` } });
    const qr = String(r?.totp?.qr_code || "");
    return { factorId: r.id, qr: /^data:image\/svg\+xml[;,]/.test(qr) ? qr : "", secret: String(r?.totp?.secret || ""), uri: String(r?.totp?.uri || "") };
  } catch (e) {
    throw new Error(codeProblem(e));
  }
}

// Checks a 6-digit code. Returns the sign-in service's new session (access_token at level aal2, refresh_token,
// expires_in, user); the caller keeps it (useVerifiedSession here, or the Lovable app's own client).
export async function checkCode(token, factorId, code) {
  token = await tokenFor(token);
  code = String(code || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(code)) throw new Error("Type the 6-digit code your authenticator app shows.");
  try {
    const c = await cloudCall(`/auth/v1/factors/${encodeURIComponent(factorId)}/challenge`, { method: "POST", token, body: {} });
    return await cloudCall(`/auth/v1/factors/${encodeURIComponent(factorId)}/verify`, { method: "POST", token, body: { challenge_id: c.id, code } });
  } catch (e) {
    await new Promise(r => setTimeout(r, 500));
    throw new Error(codeProblem(e));
  }
}

// Keeps the session the code check returned (t), or, with no t, notes that no code was needed after all: from now on
// this tab is signed in.
export async function useVerifiedSession(t) {
  if (lovable) {                                            // the Lovable app's own client keeps its session
    if (t?.access_token && typeof lovable.useSession === "function") await lovable.useSession(t);
    return;
  }
  const s = readSession();
  if (!s?.access_token) throw new Error("Your sign-in has ended. Sign in again.");
  saveSession(t?.access_token
    ? { ...s, access_token: t.access_token, refresh_token: t.refresh_token || s.refresh_token,
        expires_at: Date.now() + (Number(t.expires_in) || 3600) * 1000, level: sessionLevel(t.access_token), ready: true }
    : { ...s, ready: true });
}

// Plain-language messages for the authenticator steps.
function codeProblem(e) {
  const m = String(e.message || ""), c = String(e.code || "");
  if (/couldn't reach/i.test(m)) return m;
  if (e.status === 429 || /rate limit|too many requests/i.test(m)) return "Too many attempts. Wait a few minutes, then try again.";
  if (c === "mfa_verification_failed" || /invalid (totp )?code|verification failed/i.test(m)) return "That code didn't work. Codes change every 30 seconds: type the one your app shows now.";
  if (c === "mfa_challenge_expired" || /challenge.*expired/i.test(m)) return "That took too long. Type the code your app shows now.";
  if (/enroll.*(disabled|not enabled)|mfa.*(disabled|not enabled)/i.test(m) || /not_enabled/.test(c)) return "Lovable Cloud isn't set up for authenticator apps yet. Ask the admin.";
  if (c === "too_many_enrolled_mfa_factors" || /too many.*factors/i.test(m)) return "This account has too many unfinished authenticator setups. Ask the admin to reset your authenticator.";
  if (c === "insufficient_aal" || /aal2/i.test(m)) return "To change your authenticator app, sign out, sign in again with your code, then try again.";
  if (e.status === 401 || e.status === 403 || /jwt|session/i.test(m)) return "Your sign-in has ended. Sign in again.";
  return `The sign-in service refused the request: ${m}`;
}

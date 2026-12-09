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

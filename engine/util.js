// Nabat engine: copied from the local Nabat website by Lovable/build_upload_folder.py and served from GitHub Pages.
// The Lovable app loads it at startup. Do not edit it here: rebuild and publish again.
// Small shared helpers. No external libraries.

export function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// RFC 4180 CSV parser: quoted fields, embedded commas, quotes and line breaks. Strips a UTF-8 BOM.
export function parseCSV(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows = [];
  let row = [], field = "", i = 0, q = false;
  while (i < text.length) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        q = false; i++; continue;
      }
      field += c; i++; continue;
    }
    if (c === '"') { q = true; i++; continue; }
    if (c === ",") { row.push(field); field = ""; i++; continue; }
    if (c === "\r") { i++; continue; }
    if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; i++; continue; }
    field += c; i++;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  const header = rows.shift() || [];
  return rows
    .filter(r => r.length > 1 || (r[0] ?? "").trim() !== "")
    .map(r => Object.fromEntries(header.map((h, k) => [h.trim(), (r[k] ?? "").trim()])));
}

// "apn-18", "APN0018", "apn 18" -> "APN-0018"; "ap-45" -> "AP-0045"
export function findIds(text) {
  const out = { apps: [], applicants: [] };
  const re = /\b(APN|AP)[-\s]?(\d{1,4})\b/gi;
  let m;
  while ((m = re.exec(text))) {
    const id = `${m[1].toUpperCase()}-${m[2].padStart(4, "0")}`;
    (m[1].toUpperCase() === "APN" ? out.apps : out.applicants).push(id);
  }
  out.apps = [...new Set(out.apps)];
  out.applicants = [...new Set(out.applicants)];
  return out;
}

// Split a list field: "; " for accounts and sectors, "," for countries in free text. "None" means empty.
export function splitList(v) {
  return String(v ?? "")
    .split(/[;,]/)
    .map(s => s.trim())
    .filter(s => s && !/^none( of these)?$/i.test(s));
}

// Split on ";" only: sector labels contain commas ("Legal, accounting or company formation services").
export function splitSemi(v) {
  return String(v ?? "")
    .split(";")
    .map(s => s.trim())
    .filter(s => s && !/^none( of these)?$/i.test(s));
}

export const num = v => (v === "" || v == null || isNaN(Number(v)) ? null : Number(v));
export const aed = v => (v == null ? "—" : "AED " + Math.round(v).toLocaleString("en-US"));
export const fmtNum = v => (v == null ? "—" : Number(v).toLocaleString("en-US"));
export const show = v => (v === "" || v == null ? '<span class="muted">blank</span>' : esc(v));
export const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(1)}%` : "—");

// Pre-form range answers: "Up to X", "A to B", "Over X". Returns {lo, hi} (inclusive) or null.
export function parseRange(s) {
  const t = String(s ?? "").replace(/,/g, "").trim();
  if (!t) return null;
  let m;
  if ((m = t.match(/^Up to (\d+)$/i))) return { lo: 0, hi: +m[1], text: s };
  if ((m = t.match(/^Over (\d+)$/i))) return { lo: +m[1], hi: Infinity, open: true, text: s };
  if ((m = t.match(/^(\d+) to (\d+)$/i))) return { lo: +m[1], hi: +m[2], text: s };
  return { bad: true, text: s };
}
export function inRange(v, r) {
  if (r.open) return v > r.lo; // "Over X" excludes X
  return v >= r.lo && v <= r.hi;
}

export function normAccounts(v) {
  return splitSemi(v)
    .map(a => a.replace(/\s*\(licensed financial firms only\)/i, "").replace(/^Client money account$/i, "Client payments account"))
    .sort();
}

export const sameText = (a, b) => String(a ?? "").trim().toLowerCase().replace(/\s+/g, " ") === String(b ?? "").trim().toLowerCase().replace(/\s+/g, " ");
export const sameSet = (a, b) => {
  const x = [...new Set(a.map(s => s.toLowerCase()))].sort(), y = [...new Set(b.map(s => s.toLowerCase()))].sort();
  return x.length === y.length && x.every((v, i) => v === y[i]);
};

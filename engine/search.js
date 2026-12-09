// Nabat engine: copied from the local Nabat website by Lovable/build_upload_folder.py and served from GitHub Pages.
// The Lovable app loads it at startup. Do not edit it here: rebuild and publish again.
// Policy search over the text copied from the PDFs (data/policy_pages.json). Returns verbatim passages.
import { DB } from "./data.js";

const STOP = new Set("a an the and or of to in on for is are was be by with as at it its this that what which who whom how when where why do does did can could would should will may i we you they our your their me my about from there here than then so if not no yes any all each every much many more most other some such only own same too very just also into over under up down out off again further once get got has have had having tell show give please need want know explain thing things like".split(" "));
const norm = w => w.toLowerCase().replace(/licence/g, "license").replace(/[^a-z0-9%]/g, "");
const stem = w => w.length > 4 ? w.replace(/(ies)$/, "y").replace(/(ing|ed|es|s)$/, "") : w;
const tokens = s => String(s).split(/[\s\-/–—.,;:()'"“”‘’?!]+/).map(norm).filter(w => w && !STOP.has(w)).map(stem);

let index = null;
function build() {
  const docs = DB.policy.filter(c => c.text.replace(/\s+/g, " ").length >= 40);
  const df = new Map();
  const items = docs.map(c => {
    const toks = tokens(c.text + " " + c.section + " " + c.title);
    const tf = new Map();
    for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
    for (const t of tf.keys()) df.set(t, (df.get(t) || 0) + 1);
    return { c, tf, len: toks.length, head: new Set(tokens(c.section + " " + c.title)) };
  });
  const avg = items.reduce((s, x) => s + x.len, 0) / items.length;
  index = { items, df, n: items.length, avg };
}

// BM25 ranking. D03 (withdrawn) and D04 (draft) are excluded unless the question asks for them.
export function searchPolicy(q, limit = 3) {
  if (!index) build();
  const qt = [...new Set(tokens(q))];
  if (!qt.length) return [];
  const wantOld = /withdrawn|old price|price list 6|previous price/i.test(q);
  const wantDraft = /draft|disclosure polic/i.test(q);
  const k1 = 1.2, b = 0.75;
  const res = [];
  for (const it of index.items) {
    if (it.c.doc === "D03" && !wantOld) continue;
    if (it.c.doc === "D04" && !wantDraft) continue;
    let s = 0, hits = 0;
    for (const t of qt) {
      const f = it.tf.get(t);
      if (!f) continue;
      hits++;
      const idf = Math.log(1 + (index.n - index.df.get(t) + 0.5) / (index.df.get(t) + 0.5));
      s += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * it.len / index.avg));
      if (it.head.has(t)) s += idf * 0.6;
    }
    const coverage = hits / qt.length;
    // a passage must contain a good share of the question's words, and more coverage ranks higher
    if (hits && (qt.length <= 2 ? coverage === 1 : coverage >= 0.34)) res.push({ ...it.c, score: s * (0.5 + coverage), hits, coverage });
  }
  res.sort((a, b) => b.score - a.score);
  const best = res[0];
  if (!best || best.score < 2.5) return [];
  return res.filter(r => r.score >= best.score * 0.45).slice(0, limit);
}

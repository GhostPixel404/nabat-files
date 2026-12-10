// Nabat engine: copied from the local Nabat website by Lovable/build_upload_folder.py and served from GitHub Pages.
// The Lovable app loads it at startup. Do not edit it here: rebuild and publish again.
// Questions across all applications: filters on recorded details, then a count, a list, or an average, median or total.
// Every filter Nabat applies is stated; words it can't turn into a filter are named, never silently dropped.
// Categories (country, business type, licence, accounts, sectors) come from the application when it was sent,
// otherwise the pre-form, as in the precheck. Amounts, owner counts, status and hours come from applications.csv.
import { DB } from "./data.js";
import { esc, num, aed, fmtNum, pct } from "./util.js";
import { allPrechecks, LANES, REF, CATEGORY, countriesIn } from "./rules.js";
import * as R from "./render.js";

const MULT = { k: 1e3, thousand: 1e3, m: 1e6, mn: 1e6, million: 1e6, bn: 1e9, billion: 1e9 };
const AMOUNT = String.raw`(?:aed\s*)?(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|mn|m|million|bn|billion)?\b(?:\s*aed)?`;
const amountOf = (n, unit) => Number(String(n).replace(/,/g, "")) * (MULT[(unit || "").toLowerCase()] || 1);
const WORDNUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

const UAE_REGULATORS = ["Central Bank of the UAE", "Securities and Commodities Authority", "Dubai Financial Services Authority",
  "Financial Services Regulatory Authority of Abu Dhabi Global Market", "Virtual Assets Regulatory Authority"];
const REGULATOR_ALIASES = [
  [/\b(cbuae|central bank( of the uae)?)\b/, "Central Bank of the UAE"], [/\b(sca|securities and commodities authority)\b/, "Securities and Commodities Authority"],
  [/\b(dfsa|dubai financial services authority)\b/, "Dubai Financial Services Authority"],
  [/\b(fsra|adgm|financial services regulatory authority( of abu dhabi global market)?)\b/, "Financial Services Regulatory Authority of Abu Dhabi Global Market"],
  [/\b(vara|virtual assets regulatory authority)\b/, "Virtual Assets Regulatory Authority"],
];
const BUSINESS_TYPES = [
  [/\blicensed (payment|financial)( or financial)? firms?\b|\b(payment|financial) firms?\b/, "Licensed payment or financial firm"],
  [/\b(investment )?funds?( or asset managers?)?\b|\basset managers?\b/, "Investment fund or asset manager"],
  [/\b(tech|technology|online|e-?commerce)( or online commerce)?( compan(y|ies)| firms?| businesses)?\b/, "Technology or online commerce company"],
  [/\btrading( or services)?( compan(y|ies)| firms?| businesses)\b|\bservices? compan(y|ies)\b/, "Trading or services company"],
  [/\bbusiness type (is )?other\b/, "Other"],
];
const ACCOUNTS = [[/\bbusiness accounts?\b/, "Business account"], [/\btreasury( accounts?)?\b/, "Treasury account"], [/\bclient (payments?|money)( accounts?)?\b/, "Client payments account"]];
const SECTORS = [
  ["Money exchange or remittance", /money exchange|remittance/], ["Virtual assets (crypto)", /crypto|virtual asset/],
  ["Charities or non-profit organizations", /charit(y|ies)|non-?profit/], ["Gold, precious metals or precious stones", /\bgold\b|precious (metals?|stones?)/],
  ["Real estate", /real estate|\bproperty\b/], ["Gambling or betting", /gambling|betting/], ["Weapons or defense", /weapons?|defen[cs]e/],
  ["Tobacco or vaping products", /tobacco|vap(e|ing)/], ["Used vehicles", /used (cars?|vehicles?)/],
  ["Legal, accounting or company formation services", /accounting|company formation|law firms?|legal services/], ["Adult entertainment", /adult entertainment/],
];
// Precheck checks a list can be filtered on (as before): [words, code, label]
const CHECKS = [
  [/\bkuwait\b/, "KUWAIT", "Kuwait check"], [/\barithmetic|(don'?t|do not|doesn'?t|does not) add up|payment math/, "ARITHMETIC", "payment arithmetic"],
  [/\blegal names?\b/, "PREFORM_DIFF:Legal name", "legal name differs from the pre-form"], [/\btreasury\b/, "TREASURY_", "Treasury checks"],
  [/\bclient (payments?|money)\b/, "CLIENT_PAY", "Client payments checks"], [/\bhigher[- ]risk\b/, "HIGHER_RISK", "higher-risk industry"],
  [/\brefused( industr(y|ies)| sectors?)?\b/, "REFUSED", "refused industry"], [/\bregulators?\b/, "REGULATOR", "regulator checks"],
  [/\bdescriptions?\b/, "DESC_COUNTRY", "country in the description"], [/\bpre-?forms?|\bdifferen(ces?|t)\b/, "PREFORM_DIFF", "pre-form differences"],
  [/\bmissing\b/, "MISSING", "missing information"],
];
const FLAG_WORDS = /\b(flag|flags|flagged|issues?|problems?|checks?|not eligible|ineligible|wrong|concerns?)\b/;
const ATTENTION = /\b(need(s)? attention|flagged|worklist|work list|red flags?|problem(atic)? applications?|(with|have|has) (any )?(issues|problems|flags))\b/;
const MEASURES = [
  { re: /\baverage payments? received\b|\baverage (incoming|received) payments?\b/, label: "Average payment received (AED)", col: "average_payment_received_aed", money: true },
  { re: /\baverage payments? sent\b|\baverage (outgoing|sent) payments?\b/, label: "Average payment sent (AED)", col: "average_payment_sent_aed", money: true },
  { re: /\b(number of )?payments received( a| per)? month\b|\bincoming payments a month\b/, label: "Payments received per month", col: "payments_received_per_month" },
  { re: /\b(number of )?payments sent( a| per)? month\b|\boutgoing payments a month\b/, label: "Payments sent per month", col: "payments_sent_per_month" },
  { re: /\bvalue received\b|\breceipts\b|\breceived\b|\bincoming\b|\bmoney in\b|\binflows?\b/, label: "Value received per month (AED)", col: "value_received_per_month_aed", money: true },
  { re: /\bvalue sent\b|\bsent\b|\boutgoing\b|\bmoney out\b|\boutflows?\b|\bpayments out\b/, label: "Value sent per month (AED)", col: "value_sent_per_month_aed", money: true },
  { re: /\bowners?\b|\bshareholders?\b/, label: "Owners with 25% or more", col: "owners_25pct_or_more" },
  { re: /\bdocument requests?\b/, label: "Further document requests (historical)", col: "further_document_requests", hist: true },
  { re: /\bdocuments?\b/, label: "Documents sent the first time", col: "documents_sent_first_time" },
  { re: /\bhours\b|\btime to open\b|\bturnaround\b|\bhow long\b/, label: "Working hours from a complete file to an open account (historical)", col: "hours_complete_file_to_open", hist: true },
  { re: /\bfindings\b/, label: "Compliance findings (count, historical)", col: "compliance_findings", hist: true },
];
const AGGS = [[/\b(average|mean|avg)\b/, "mean"], [/\bmedian\b/, "median"], [/\b(total|sum|combined)\b/, "sum"],
  [/\b(highest|largest|biggest|maximum|max)\b/, "max"], [/\b(lowest|smallest|minimum|min)\b/, "min"]];
const AGG_LABEL = { mean: "Average", median: "Median", sum: "Total", max: "Highest", min: "Lowest" };

// Words that carry no filter: they don't count as "not understood".
const FILLER = new Set(("a an the of for in on at to by from with without and or that which who whose where whom what is are was were be been being " +
  "do does did have has had show me list find give get all any every each how many much number count counts of total there their them they it its " +
  "application applications app apps case cases applicant applicants company companies firm firms business businesses please pls can could " +
  "you i we our us my month monthly per a aed than more less over under above below between at least most also only just both either " +
  "value values amount amounts figure figures declared stated recorded expected payments payment average mean median sum highest lowest " +
  "largest smallest maximum minimum max min avg biggest combined account accounts requested applied apply asked asking want wants wanted request " +
  "requests requesting so far currently now right whole entire data file files export one two three four five six " +
  "use uses using used filled fill submitted submit sent send sends sending made make makes on their own same also").split(" "));

const prof = r => r.profile;
const valOf = (r, col) => num(r.app[col]);
const fmt = (m, v) => v == null ? "—" : m.money ? aed(v) : Number.isInteger(v) ? fmtNum(v) : v.toFixed(1);

export function queryAnswer(q, role) {
  const ql = " " + String(q).toLowerCase().replace(/licence/g, "license").replace(/[?!]/g, " ") + " ";
  const listShape = /\b(which|what) (applications|apps|cases|applicants|companies|firms|businesses)\b|\b(show|list|find|give)( me)?( all)?( the)? (applications|apps|cases|applicants|companies|firms)\b|\bhow many (applications|apps|cases|applicants|companies|firms|of the applications)\b|\b(applications|apps|cases) (with|that|where|whose|which|from|in|incorporated|registered|regulated|requesting|asking|without|over|under|on)\b|\b(number|count|share|percentage) of applications\b/.test(ql);
  const noFieldNames = ql.replace(/\baverage payments?\b/g, " ").replace(/\bminimum balance\b/g, " ");   // names of figures, not "average"
  const aggAsked = AGGS.filter(([re]) => re.test(noFieldNames)).map(([, a]) => a);
  const statsWords = /\b(how many|number of|count|percentage|rate|share)\b/.test(ql);
  const plural = /\b(applications|apps|cases)\b/.test(ql);
  const listVerb = /\b(show|list|find|how many)\b/.test(ql);
  if (!listShape && !aggAsked.length && !plural && !listVerb) return null;
  if (/\b(fees?|prices?|pricing|costs?)\b/.test(ql) && !plural && !listShape) return null;   // a price question (facts.js)

  let rest = ql;
  const take = re => { const m = rest.match(re); if (m) rest = rest.slice(0, m.index) + " ".repeat(m[0].length) + rest.slice(m.index + m[0].length); return m; };
  const filters = [];   // { label, test(r), show(r), kind, hist }
  const add = f => filters.push(f);
  const checkMode = FLAG_WORDS.test(ql);

  // Role and lane (as in the worklist)
  if (role) { take(new RegExp(role.toLowerCase())); take(/\b(senior compliance|compliance officer|compliance team|relationship manager|\brm\b|service officer|team leader|onboarding operations)\b/); add({ label: `next owner ${role}`, kind: "check", test: r => r.owners.includes(role) }); }
  if (take(/\bfix before( compliance)?\b|\bfix lane\b/)) add({ label: `lane: ${LANES.fix}`, kind: "check", test: r => r.lanes.has("fix") });
  if (take(/\b(route to )?approvers?\b|\broute to\b/)) add({ label: `lane: ${LANES.approver}`, kind: "check", test: r => r.lanes.has("approver") });

  // Business type (before "licensed", which "licensed payment firm" contains)
  for (const [re, type] of BUSINESS_TYPES) if (take(re)) add({ label: `business type “${type}”`, test: r => prof(r)?.businessType === type, show: r => prof(r)?.businessType });

  // Regulator
  let regs = REGULATOR_ALIASES.filter(([re]) => take(re)).map(([, n]) => n);
  for (const name of DB.applications.map(a => a.regulator).filter(Boolean)) if (!regs.includes(name) && take(new RegExp(name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))) regs.push(name);
  if (regs.length) { take(/\b(regulated|licensed)( by)?\b|\bregulators?\b/); add({ label: `regulator ${regs.map(r => `“${r}”`).join(" or ")}`, col: "Regulator", test: r => regs.includes(prof(r)?.regulator), show: r => prof(r)?.regulator }); }
  else if (take(/\b(non-?uae|foreign|overseas|outside( the)? uae|other) regulators?\b/)) add({ label: "a regulator other than the five UAE regulators named in D07 §2.4", test: r => !!prof(r)?.regulator && !UAE_REGULATORS.includes(prof(r).regulator), show: r => prof(r)?.regulator });
  else if (!checkMode && take(/\b(regulated|with a regulator)\b/)) add({ label: "a regulator given", test: r => !!prof(r)?.regulator, show: r => prof(r)?.regulator });

  // Accounts requested (unless the question is about checks on them: "treasury flags")
  if (!checkMode) {
    const wanted = ACCOUNTS.filter(([re]) => take(re)).map(([, a]) => a);
    if (wanted.length) {
      const only = take(/\bonly\b/);
      add({ label: `${only ? "only " : ""}${wanted.join(" and ")} requested`, test: r => { const a = prof(r)?.accounts || []; return wanted.every(w => a.includes(w)) && (!only || a.length === wanted.length); }, show: r => (prof(r)?.accounts || []).join("; ") });
    }
  }

  // Financial licence
  if (take(/\b(unlicensed|without a (financial )?license|no (financial )?license|not licensed|don'?t (have|hold) a (financial )?license)\b/)) add({ label: "no financial licence declared", test: r => prof(r) && prof(r).licence !== "Yes" && !!prof(r).licence, show: r => prof(r)?.licence });
  else if (take(/\b(licensed|with a (financial )?license|(hold|holds|holding|have|has) a (financial )?license)\b/)) add({ label: "a financial licence declared", test: r => prof(r)?.licence === "Yes", show: r => prof(r)?.licence });

  // Countries: incorporation only, or any connection
  const incWords = take(/\b(incorporated|registered|based|set up|headquartered)\s+(in|outside( of)?( the)?)\b/);
  const outsideUae = incWords && /outside/.test(incWords[0]) && take(/\b(the )?(uae|united arab emirates)\b/);
  const named = countriesIn(q);
  const uae = !outsideUae && /\buae\b|united arab emirates/.test(ql);
  for (const c of named) take(new RegExp(`\\b${c.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`));
  if (uae) take(/\b(the )?(uae|united arab emirates)\b/);
  const countries = [...named, ...(uae ? ["United Arab Emirates"] : [])];
  const groupD = take(/\bgroup d( countr(y|ies))?( connections?)?\b/);
  if (countries.length || groupD) take(/\b(connections?|connected|links?|linked|ties)( to| with)?\b/);
  if (incWords) {
    if (outsideUae) add({ label: "incorporated outside the UAE", test: r => !!prof(r)?.country && prof(r).country !== "United Arab Emirates", show: r => prof(r)?.country });
    else if (countries.length) add({ label: `incorporated in ${countries.join(" or ")}`, test: r => countries.some(c => c.toLowerCase() === String(prof(r)?.country || "").toLowerCase()), show: r => prof(r)?.country });
    else if (groupD) add({ label: "incorporated in a Group D country", test: r => DB.countries.get(String(prof(r)?.country || "").toLowerCase())?.group === "D", show: r => prof(r)?.country });
  } else if (groupD) {
    add({ label: "a Group D country connection (incorporation, owners, countries outside the UAE, or pre-form Q5.3)", col: "Group D connection", test: r => { const p = prof(r); if (!p) return false; return [p.country, ...p.owners, ...p.outside].some(c => DB.countries.get(String(c).toLowerCase())?.group === "D") || r.items.some(i => i.code === "Q53_LINK"); }, show: r => { const p = prof(r); return p ? [p.country, ...p.owners, ...p.outside].filter(c => DB.countries.get(String(c).toLowerCase())?.group === "D").join(", ") || "Q5.3" : ""; } });
  } else if (countries.length) {
    add({ label: `a connection to ${countries.join(" or ")} (incorporation, owner or country outside the UAE)`, col: "Connection", test: r => { const p = prof(r); if (!p) return false; const conn = [p.country, ...p.owners, ...p.outside].map(x => String(x).toLowerCase()); return countries.some(c => conn.includes(c.toLowerCase())); }, show: r => { const p = prof(r); return p ? [...new Set([p.country, ...p.owners, ...p.outside].filter(x => countries.some(c => c.toLowerCase() === String(x).toLowerCase())))].join(", ") : ""; } });
  }

  // Sectors
  for (const [sector, re] of SECTORS) if (take(new RegExp(re.source))) add({ label: `declared sector “${sector}”`, test: r => !!prof(r)?.sectors.includes(sector), show: r => (prof(r)?.sectors || []).join("; ") });

  // Owners with 25% or more (applications.csv)
  let m;
  if ((m = take(/\b(more than|over|at least|fewer than|less than|under|exactly)?\s*(\d+|one|two|three|four|five|six)\s*(\+|or more|or fewer|or less)?\s*(owners|owner|shareholders|beneficial owners)\b/))) {
    const n = WORDNUM[m[2]] ?? Number(m[2]), w = `${m[1] || ""} ${m[3] || ""}`;
    const cmp = /more than|over/.test(w) ? [v => v > n, `more than ${n}`] : /at least|\+|or more/.test(w) ? [v => v >= n, `${n} or more`] : /fewer than|less than|under/.test(w) ? [v => v < n, `fewer than ${n}`] : /or fewer|or less/.test(w) ? [v => v <= n, `${n} or fewer`] : [v => v === n, `exactly ${n}`];
    add({ label: `${cmp[1]} owners with 25% or more`, test: r => { const v = valOf(r, "owners_25pct_or_more"); return v != null && cmp[0](v); }, show: r => r.app.owners_25pct_or_more, blankCol: "owners_25pct_or_more" });
  } else if (take(/\b(multiple|several|more than one) owners\b/)) add({ label: "2 or more owners with 25% or more", test: r => (valOf(r, "owners_25pct_or_more") ?? 0) >= 2, show: r => r.app.owners_25pct_or_more, blankCol: "owners_25pct_or_more" });
  else if (take(/\b(single|one|a single) owner\b/)) add({ label: "exactly 1 owner with 25% or more", test: r => valOf(r, "owners_25pct_or_more") === 1, show: r => r.app.owners_25pct_or_more, blankCol: "owners_25pct_or_more" });

  // Amounts (applications.csv exact figures)
  const cmpRe = new RegExp(String.raw`\b(more than|over|above|greater than|exceeding|at least|less than|under|below|fewer than|at most|up to)\s*` + AMOUNT + String.raw`|\bbetween\s*` + AMOUNT + String.raw`\s*(?:and|to|-)\s*` + AMOUNT);
  for (let guard = 0; guard < 3 && (m = rest.match(cmpRe)); guard++) {
    const at = m.index, win = rest.slice(Math.max(0, at - 45), at + m[0].length + 45);
    take(cmpRe);
    let lo = -Infinity, hi = Infinity, words;
    if (m[1]) {
      const v = amountOf(m[2], m[3]), w = m[1];
      if (/more than|over|above|greater than|exceeding/.test(w)) { lo = v; words = `over ${aedShort(v)}`; }
      else if (/at least/.test(w)) { lo = v - 1e-9; words = `at least ${aedShort(v)}`; }
      else if (/at most|up to/.test(w)) { hi = v; words = `up to ${aedShort(v)}`; }
      else { hi = v - 1e-9; words = `under ${aedShort(v)}`; }
    } else {
      const a = amountOf(m[4], m[5]), b = amountOf(m[6], m[7]);
      lo = Math.min(a, b) - 1e-9; hi = Math.max(a, b); words = `between ${aedShort(Math.min(a, b))} and ${aedShort(Math.max(a, b))}`;
    }
    const isCount = /\bpayments? (a|per) month\b|\bnumber of payments\b|\btransactions\b/.test(win) && !/\baed\b|million|\bm\b|\bk\b/.test(m[0]);
    const avg = /\baverage payment/.test(win);
    const dirIn = /\b(receiv\w*|receipts|incoming|money in|inflows?)\b/.test(win), dirOut = /\b(sen[dt]\w*|outgoing|money out|outflows?|pay out)\b/.test(win);
    take(/\b(value|average payments?|payments?|number of payments)?\s*(received|receipts|receiving|incoming|money in|inflows?|sent|sending|outgoing|money out|outflows?)\b/);
    const base = isCount ? "payments_DIR_per_month" : avg ? "average_payment_DIR_aed" : "value_DIR_per_month_aed";
    const dirs = dirIn && !dirOut ? ["received"] : dirOut && !dirIn ? ["sent"] : ["received", "sent"];
    const cols = dirs.map(d => base.replace("DIR", d));
    const what = isCount ? "payments a month" : avg ? "average payment" : "value a month";
    const inRange = v => v != null && v > lo && v <= hi;
    add({ label: `${dirs.length === 2 ? `${what} received or sent` : `${what} ${dirs[0]}`} ${isCount ? words.replace(/AED /g, "") : words}`,
      test: r => cols.some(c => inRange(valOf(r, c))), show: r => cols.map(c => r.app[c] ? (isCount ? fmtNum(num(r.app[c])) : aed(num(r.app[c]))) : "blank").join(" / "), blankCol: cols });
  }

  // Form version
  if ((m = take(/\b(?:form\s+)?(?:version\s+v?|v)([34])\b/))) {
    take(/\bform( version)?\b/);
    const v = `V${m[1]}`;
    add({ label: `form version ${v}`, test: r => (DB.preforms.get(r.app.applicant_id)?.form_version || DB.applicants.get(r.app.applicant_id)?.form_version) === v, show: r => DB.preforms.get(r.app.applicant_id)?.form_version || DB.applicants.get(r.app.applicant_id)?.form_version });
  }

  // Status, outcome and 72 hours (historical: as recorded in the export)
  if (take(/\b(were|was|got|been) refused\b|\brefused by compliance\b/)) add({ label: "outcome “Refused by compliance” (historical)", hist: true, test: r => r.app.outcome === "Refused by compliance", show: r => r.app.outcome });
  else if (take(/\b(withdrawn|withdrew)\b/)) add({ label: "outcome “Withdrawn by applicant” (historical)", hist: true, test: r => r.app.outcome === "Withdrawn by applicant", show: r => r.app.outcome });
  else if (take(/\bstalled\b/)) add({ label: "outcome stalled (historical)", hist: true, test: r => /^Stalled/.test(r.app.outcome), show: r => r.app.outcome });
  else if (take(/\b(accounts? (were |was |got )?opened|(were|was|got) opened|opened accounts?)\b/)) add({ label: "outcome “Account opened” (historical)", hist: true, test: r => r.app.outcome === "Account opened", show: r => r.app.outcome });
  if (take(/\b(not sent|unsent|never sent|not yet sent)\b/)) add({ label: "not sent (historical status)", hist: true, test: r => r.app.application_status !== "Sent", show: r => r.app.application_status });
  else if (take(/\b(were sent|was sent|been sent|status sent|sent applications)\b/)) add({ label: "status Sent (historical)", hist: true, test: r => r.app.application_status === "Sent", show: r => r.app.application_status });
  if (take(/\b(missed|miss|did ?n[o']?t meet|failed( to meet)?|breach(ed)?|outside)\b.{0,15}\b72\b(\s*h(ou)?rs?)?|\b(over|more than) 72 (working )?h(ou)?rs\b/)) add({ label: "did not meet 72 hours from a complete file (historical)", hist: true, test: r => r.app.met_72h_from_complete_file === "No", show: r => `${r.app.hours_complete_file_to_open || "—"} h`, kind72: true });
  else if (take(/\b(met|meet|meeting|made|within|inside|under)\b.{0,15}\b72\b(\s*h(ou)?rs?)?/)) add({ label: "met 72 hours from a complete file (historical)", hist: true, test: r => r.app.met_72h_from_complete_file === "Yes", show: r => `${r.app.hours_complete_file_to_open || "—"} h`, kind72: true });

  // Precheck checks (as before), and "needs attention"
  for (const [re, code, label] of CHECKS) {
    if (code === "KUWAIT" && countries.length) continue;
    if (["TREASURY_", "CLIENT_PAY", "REGULATOR"].includes(code) && !checkMode) continue;
    if (!take(re)) continue;
    while (take(re));
    const [c, title] = code.split(":");
    add({ label: `check: ${label}`, kind: "check", test: r => r.items.some(i => (i.code.includes(c) || i.category.includes(c)) && (!title || i.title.startsWith(title))) });
  }
  const attention = take(ATTENTION);
  if (attention && !filters.some(f => f.kind === "check")) add({ label: "any flag in the two lanes", kind: "check", test: r => r.flagged });
  take(FLAG_WORDS);

  // The figure to average, if one is asked for
  let measure = null;
  if (aggAsked.length) {
    for (const mm of MEASURES) if (rest.match(mm.re) || ql.match(mm.re)) { measure = mm; take(mm.re); break; }
    for (const [re] of AGGS) take(re);
    take(/\baverage payments?\b/);
  }

  // Words not understood
  for (const [re] of [[/\bhow many\b/], [/\bnumber of\b/]]) take(re);
  const leftover = (rest.match(/[a-z][a-z'-]+/g) || []).filter(w => !FILLER.has(w) && w.length > 2);

  if (!filters.length && !measure && !listShape && !aggAsked.length) return null;
  if (!filters.length && !measure && !listShape && !plural) return null;
  if (!filters.length && !measure) {
    if (aggAsked.length && listShape) return { html: unknownHtml(leftover, true), route: "list-unclear", sure: false, facts: null };
    if (statsWords || !listShape) return null;
    return { html: unknownHtml(leftover, false), route: "list-unclear", sure: false, facts: null };
  }
  // A plain "how many met 72 hours / were refused / are flagged" keeps the overview (both 72-hour measures, all outcomes).
  if (statsWords && !measure && filters.length === 1 && (filters[0].hist || filters[0].label === "any flag in the two lanes")) return null;

  const all = allPrechecks();
  let list = all.filter(r => filters.every(f => f.test(r)));
  const blanks = filters.filter(f => f.blankCol).flatMap(f => [].concat(f.blankCol));
  const blankCount = blanks.length ? all.filter(r => [...new Set(blanks)].every(c => num(r.app[c]) == null)).length : 0;
  const desc = filters.length ? filters.map(f => f.label) : ["all applications (no filter)"];
  // "Which applications have the highest …": the top 10 by that figure
  const ranked = measure && listShape && (aggAsked.includes("max") || aggAsked.includes("min"));
  if (measure) list = [...list].sort((a, b) => { const x = valOf(a, measure.col), y = valOf(b, measure.col); return x == null ? 1 : y == null ? -1 : aggAsked.includes("min") && !aggAsked.includes("max") ? x - y : y - x; });

  // Aggregates
  let aggHtml = "", aggFacts = [];
  if (aggAsked.length && measure) {
    const vals = list.map(r => valOf(r, measure.col)).filter(v => v != null).sort((a, b) => a - b);
    const missing = list.length - vals.length;
    const stat = { mean: vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null, median: vals.length ? (vals.length % 2 ? vals[(vals.length - 1) / 2] : (vals[vals.length / 2 - 1] + vals[vals.length / 2]) / 2) : null,
      sum: vals.length ? vals.reduce((s, v) => s + v, 0) : null, max: vals.length ? vals[vals.length - 1] : null, min: vals.length ? vals[0] : null };
    const asked = [...new Set(aggAsked)];
    aggHtml = `<div class="card answer"><div class="card-title">${esc(measure.label)}${measure.hist ? " — historical" : ""}</div>
      <p class="direct">${asked.map(a => `${AGG_LABEL[a]}: <b>${fmt(measure, stat[a])}</b>`).join(" · ")}</p>
      <p class="muted small">Over <b>${vals.length}</b> of the ${list.length} matching applications that have a value in applications.csv ${esc(measure.col)}; ${missing} blank and left out. ${asked.includes("mean") ? `Median ${fmt(measure, stat.median)}, for comparison. ` : ""}Rounded only for display.</p></div>`;
    aggFacts = [`Figure: ${measure.label}${measure.hist ? " (historical)" : ""}`, ...asked.map(a => `${AGG_LABEL[a]}: ${fmt(measure, stat[a])}`),
      `Applications with a value: ${vals.length} of ${list.length} matching; ${missing} blank and left out`];
    if (asked.includes("mean")) aggFacts.push(`Median: ${fmt(measure, stat.median)}`);
  } else if (aggAsked.length) {
    aggHtml = `<p class="notice">You asked for ${esc(aggAsked.map(a => AGG_LABEL[a].toLowerCase()).join(" and "))}, but I couldn't tell of which figure. I can work out: ${MEASURES.map(mm => esc(mm.label)).join(", ")}.</p>`;
  }

  const fix = list.filter(r => r.lanes.has("fix")).length, appr = list.filter(r => r.lanes.has("approver")).length;
  const shows = filters.filter(f => f.show);
  if (measure) shows.push({ col: measure.label, show: r => fmt(measure, valOf(r, measure.col)) });
  const shown = ranked ? 10 : 25;
  const notUnderstood = leftover.length ? `<p class="notice">I didn't use these words: <b>${esc(leftover.join(", "))}</b>. The answer uses only the filters stated.</p>` : "";
  const hist = filters.some(f => f.hist) || measure?.hist;
  const table = list.length ? `<div class="table-wrap"><table class="t small"><thead><tr><th>Application</th><th>Status (export)</th>${shows.map(f => `<th>${esc(f.col || cap(f.label))}</th>`).join("")}<th>Precheck lane</th></tr></thead><tbody>
    ${list.slice(0, shown).map(r => `<tr><td>${R.caseLink(r.app.application_id)}</td><td>${esc(r.app.application_status)}</td>${shows.map(f => `<td>${esc(f.show(r) || "—")}</td>`).join("")}<td>${[...r.lanes].map(l => `<span class="lane lane-${l}">${esc(LANES[l])}</span>`).join(" ") || '<span class="muted">none</span>'}</td></tr>`).join("")}
    </tbody></table></div>${list.length > shown ? `<div class="muted small">Showing ${ranked ? `the ${shown} ${aggAsked.includes("min") && !aggAsked.includes("max") ? "lowest" : "highest"} by ${esc(measure.label.toLowerCase())}` : shown} of ${list.length}. ${filters.every(f => f.kind === "check") ? '<a href="#/attention">Open the full worklist</a>.' : "Add a filter to narrow the list."}</div>` : ""}` : "";
  const html = `<p class="direct"><b>${list.length}</b> of ${fmtNum(all.length)} applications (${pct(list.length, all.length)}) match: ${esc(desc.join("; "))}.</p>
    ${notUnderstood}${aggHtml}
    ${filters.some(f => f.kind === "check") ? `<div class="kpis"><div class="kpi"><div class="kpi-n">${fix}</div><div>${esc(LANES.fix)}</div></div><div class="kpi"><div class="kpi-n">${appr}</div><div>${esc(LANES.approver)}</div></div></div>` : ""}
    ${table}
    <p class="muted small">Denominator: all ${fmtNum(all.length)} rows of applications.csv.${blankCount ? ` ${blankCount} have no value for the figure filtered on, so they can't match.` : ""} Categories come from the application when it was sent, otherwise from the pre-form.${hist ? " Status, outcome and hours are historical values from the export, not live status." : ""} A list is not a decision.</p>
    ${R.references([R.fileLink("H02"), R.fileLink("P01"), ...(filters.some(f => /country|incorporated/.test(f.label)) ? [R.fileLink("C01"), R.refLink(REF.d07_2_2)] : []), ...(filters.some(f => f.kind === "check") ? [R.refLink(REF.d07_2_4)] : [])])}`;
  const facts = [`Filters: ${desc.join("; ")}`, `Matching applications: ${fmtNum(list.length)} of ${fmtNum(all.length)}`,
    ...(filters.some(f => f.kind === "check") ? [`${LANES.fix}: ${fix}`, `${LANES.approver}: ${appr}`] : []),
    ...(blankCount ? [`Applications with no value for the figure filtered on: ${blankCount}`] : []), ...aggFacts,
    ...(hist ? ["Status, outcome and hours are historical values from the export"] : [])];
  return { html, route: "list", sure: !leftover.length, facts };
}

const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
function aedShort(v) { return v >= 1e6 && v % 1e5 === 0 ? `AED ${v / 1e6} million` : aed(v); }

function unknownHtml(words, agg) {
  return `<p>I couldn't turn ${words.length ? `<b>“${esc(words.join(" "))}”</b>` : "that"} into a filter on the applications, so I haven't listed any.</p>
    <div class="card"><div class="card-title">What I can filter on</div><ul class="small">
    <li><b>Countries:</b> “incorporated in Kuwait”, “incorporated outside the UAE”, “with a connection to India”, “Group D countries”</li>
    <li><b>Amounts:</b> “receipts over AED 5 million”, “sending under 100k”, “average payment received over 50,000”, “more than 1,000 payments a month”</li>
    <li><b>Business:</b> “investment funds”, “licensed payment firms”, “with a financial licence”, “regulated by DFSA”, “non-UAE regulator”</li>
    <li><b>Accounts and form:</b> “requesting a Treasury account”, “form version V3”, “2 or more owners”, sectors such as “real estate” or “crypto”</li>
    <li><b>Checks:</b> “need attention”, “payment arithmetic”, “higher-risk”, “Treasury flags”, “pre-form differences”, “missing information”</li>
    <li><b>History (as exported):</b> “met 72 hours”, “missed 72 hours”, “were refused”, “stalled”, “not sent”</li></ul>
    ${agg ? `<p class="small">For an average, median or total, name the figure: ${MEASURES.map(mm => esc(mm.label)).join(", ")}.</p>` : ""}</div>`;
}

// Nabat engine: copied from the local Nabat website by Lovable/build_upload_folder.py and served from GitHub Pages.
// The Lovable app loads it at startup. Do not edit it here: rebuild and publish again.
// Worked answers about one case: the detail asked for in one line, list prices from Price list 7, the Treasury
// condition, the payment arithmetic and the 72-hour result. Every value comes from the files; every sum is shown.
// Each answer also returns "facts": short lines that the optional Gemini writer may put into words (ai.js).
// Facts never hold a name, a contact detail, a licence number or free text from a record.
import { DB } from "./data.js";
import { esc, num, aed, fmtNum, parseRange, show } from "./util.js";
import { profileFor, precheck, precheckById, REF, CATEGORY } from "./rules.js";
import { CONCEPTS } from "./fields.js";
import * as R from "./render.js";

// ---------- Price list 7 (D02), as printed. The Tests page checks every amount against the PDF text. ----------
export const PRICES = [
  { account: "Business account", page: 2, opening: { uae: 2500, outside: 4000 }, minimum: 25000, below: 250,
    monthly: [{ upTo: 2e6, fee: 750 }, { upTo: 10e6, fee: 1250 }, { upTo: Infinity, fee: 2000 }] },
  { account: "Treasury account", page: 3, opening: { uae: 7500, outside: 10000 }, minimum: 250000, below: 1000,
    monthly: [{ upTo: 10e6, fee: 3000 }, { upTo: 50e6, fee: 4500 }, { upTo: Infinity, fee: 6500 }] },
  { account: "Client payments account", page: 4, opening: { uae: 5000, outside: 7500 }, minimum: 500000, below: 2000,
    clientsIncluded: 25, extraClient: 40,
    monthly: [{ upTo: 10e6, fee: 6000 }, { upTo: 50e6, fee: 9000 }, { upTo: Infinity, fee: 12000 }] },
];
export const VAT_RATE = 0.05;
export const TREASURY_LIMIT = 2000000;   // D07 §2.4: "more than AED 2 million in a month"
const PRICE_OF = Object.fromEntries(PRICES.map(p => [p.account, p]));
const D02 = page => ({ doc: "D02", label: "Price list 7", page });
const D07_4 = { doc: "D07", label: "Eligibility policy §4 (72-hour standard)", page: 3 };

const millions = n => n >= 1e6 ? `AED ${n / 1e6} million` : aed(n);
export function tierText(price, i) {
  const t = price.monthly, lo = i ? t[i - 1].upTo : 0;
  if (i === 0) return `expected payments up to ${millions(t[0].upTo)} a month`;
  if (t[i].upTo === Infinity) return `expected payments over ${millions(lo)} a month`;
  return `expected payments over ${millions(lo)}, up to ${millions(t[i].upTo)} a month`;
}
// The monthly-fee tier for a value, or for a range of values: null when the range spans a tier boundary.
// "Up to" includes the limit; "over" excludes it (D02).
export function tierFor(price, lo, hi = lo, loOpen = false) {
  const at = (v, open) => price.monthly.findIndex(t => (open ? v < t.upTo : v <= t.upTo));
  const a = at(lo, loOpen), b = hi === Infinity ? price.monthly.length - 1 : at(hi, false);
  return a === b ? a : null;
}

// ---------- Small helpers ----------
const preOf = app => DB.preforms.get(app.applicant_id) || null;
const isUae = c => /^united arab emirates$/i.test(String(c || "").trim());
const caseName = app => app.application_id && app.application_id !== "(none)" ? app.application_id : app.applicant_id;
const card = (title, body, refs) => `<div class="card answer"><div class="card-title">${esc(title)}</div>${body}${R.references(refs)}</div>`;
const direct = html => `<p class="direct">${html}</p>`;
const rangeText = r => r ? (r.bad ? `“${r.text}” (not a range Nabat can read)` : `“${r.text}”`) : "blank";

// The pre-form's monthly values (Q7.4 and Q8.4): D02 bases the monthly fee on the larger of the two, D07 §2.4 the Treasury condition.
function formVolumes(app) {
  const pre = preOf(app);
  const side = (name, col) => ({ name, col, raw: pre?.[col] || "", range: parseRange(pre?.[col]) });
  return [side("Q7.4 value received per month", "q7_4_value_received_per_month_aed"), side("Q8.4 value sent per month", "q8_4_value_sent_per_month_aed")];
}
function appVolumes(app) {
  if (!app.accounts_applied_for) return null;
  return [{ name: "value received per month", col: "value_received_per_month_aed", v: num(app.value_received_per_month_aed) },
    { name: "value sent per month", col: "value_sent_per_month_aed", v: num(app.value_sent_per_month_aed) }];
}

// ---------- List prices for the accounts a case asks for ----------
export function feeAnswer(app) {
  const id = caseName(app), p = profileFor(app);
  const accounts = (p?.accounts || []).filter(a => PRICE_OF[a]);
  const srcLabel = p?.src === "H02" ? "application" : "pre-form";
  const refs = [R.refLink(D02(1)), ...accounts.map(a => R.refLink(D02(PRICE_OF[a].page))), R.refLink(REF.d07_5),
    R.fileLink(p?.src === "H02" ? "H02" : "P01", `${p?.src === "H02" ? "application_id " + app.application_id : "applicant_id " + app.applicant_id}, ${p?.col?.accounts || "accounts"}, ${p?.col?.country || "country"}`),
    R.fileLink("P01", `applicant_id ${app.applicant_id}, q7_4_value_received_per_month_aed, q8_4_value_sent_per_month_aed`)];
  if (!accounts.length) {
    const html = card("List prices — Price list 7", direct(`I can't work out list prices for <b>${esc(id)}</b>: no account is requested (${esc(p?.col?.accounts || "accounts_applied_for")} is blank).`), refs);
    return { html, facts: [`Case: ${id}`, "Accounts requested: blank", "List prices can't be worked out without an account"] };
  }

  // Opening fee: incorporated in the UAE or outside it.
  const country = p.country;
  const where = !country ? null : isUae(country) ? "uae" : "outside";

  // Monthly fee: the larger of Q7.4 and Q8.4 on the pre-form (D02 p. 1).
  const sides = formVolumes(app);
  const usable = sides.filter(s => s.range && !s.range.bad);
  const blank = sides.filter(s => !s.range);
  let basis = null;
  if (usable.length) {
    const lo = Math.max(...usable.map(s => s.range.lo)), hi = Math.max(...usable.map(s => s.range.hi));
    const loOpen = usable.some(s => s.range.lo === lo && s.range.open);
    basis = { lo, hi, loOpen, text: usable.length === 2 ? `the larger of ${usable.map(s => `${s.name} ${rangeText(s.range)}`).join(" and ")}` : `${usable[0].name} ${rangeText(usable[0].range)} (the other is blank)` };
  }

  const rows = accounts.map(a => {
    const pr = PRICE_OF[a];
    const opening = where ? pr.opening[where] : null;
    const tier = basis ? tierFor(pr, basis.lo, basis.hi, basis.loOpen) : null;
    const monthly = tier == null ? null : pr.monthly[tier].fee;
    return { a, pr, opening, tier, monthly };
  });
  const sum = k => rows.every(r => r[k] != null) ? rows.reduce((t, r) => t + r[k], 0) : null;
  const openingTotal = sum("opening"), monthlyTotal = sum("monthly");

  const whyMonthly = !basis ? "Q7.4 and Q8.4 on the pre-form are both blank, so the monthly fee tier can't be worked out"
    : rows.some(r => r.tier == null) ? `the declared range ${basis.text} crosses a price boundary, so the monthly fee tier can't be told from the form` : "";
  const whyOpening = !where ? `the country of incorporation is blank on the ${srcLabel}, so the opening fee (UAE or outside the UAE) can't be told` : "";

  const lead = `List prices for <b>${esc(id)}</b> (Price list 7, excluding 5% VAT): `
    + [openingTotal != null ? `opening fees <b>${aed(openingTotal)}</b> in total` : `opening fee: can't tell (${whyOpening})`,
      monthlyTotal != null ? `then <b>${aed(monthlyTotal)}</b> a month` : `monthly fee: can't tell (${whyMonthly})`].join("; ") + ".";

  const table = `<table class="t small"><thead><tr><th>Account (${esc(srcLabel)})</th><th class="num">Opening fee</th><th class="num">Monthly fee</th><th>Monthly fee tier</th><th class="num">Minimum balance</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td>${esc(r.a)}</td><td class="num">${r.opening != null ? aed(r.opening) : "can't tell"}</td><td class="num">${r.monthly != null ? aed(r.monthly) : "can't tell"}</td>
      <td>${r.tier != null ? esc(tierText(r.pr, r.tier)) : "—"}</td><td class="num">${aed(r.pr.minimum)}</td></tr>`).join("")}
    ${rows.length > 1 ? `<tr class="total"><td><b>Total</b></td><td class="num"><b>${openingTotal != null ? aed(openingTotal) : "—"}</b></td><td class="num"><b>${monthlyTotal != null ? aed(monthlyTotal) : "—"}</b></td><td></td><td></td></tr>` : ""}
    </tbody></table>`;

  const calc = [];
  calc.push(`Opening fee: country of incorporation (${esc(srcLabel)}) = ${show(country)} → ${where === "uae" ? "incorporated in the UAE" : where === "outside" ? "incorporated outside the UAE" : "can't tell"}.`);
  if (basis) calc.push(`Monthly fee: Price list 7 uses ${esc(basis.text)} → ${basis.hi === Infinity ? `over ${aed(basis.lo)}` : `${aed(basis.lo)} to ${aed(basis.hi)}`} a month.`);
  if (blank.length && usable.length) calc.push(`${esc(blank.map(s => s.name).join(" and "))} ${blank.length > 1 ? "are" : "is"} blank on the pre-form: the relationship manager confirms the larger value.`);
  const av = appVolumes(app);
  if (av && av.some(s => s.v != null)) {
    const big = Math.max(...av.filter(s => s.v != null).map(s => s.v));
    const differs = rows.filter(r => r.tier != null && tierFor(r.pr, big) !== r.tier).map(r => r.a);
    calc.push(`Cross-check: the application states ${av.map(s => `${s.name} ${s.v != null ? aed(s.v) : "blank"}`).join(" and ")}; the larger, ${aed(big)}, ${differs.length ? `falls in a different tier for ${esc(differs.join(", "))}: a recorded difference for the relationship manager to confirm` : "falls in the same tier"}.`);
  }
  if (openingTotal != null || monthlyTotal != null) calc.push(`VAT at 5% is not included: it would add ${[openingTotal != null ? `${aed(openingTotal * VAT_RATE)} to the opening fees` : "", monthlyTotal != null ? `${aed(monthlyTotal * VAT_RATE)} a month` : ""].filter(Boolean).join(" and ")}.`);
  if (rows.some(r => r.pr.clientsIncluded)) calc.push(`Client payments account: the monthly fee includes 25 clients of the firm; each further client costs AED 40 in any month it receives or sends a payment. The number of clients isn't in the files.`);

  const res = app.application_id === "(none)" ? precheck(app) : precheckById(app.application_id);
  const related = (res?.items || []).filter(i => ["CLIENT_PAY_NO_LICENCE", "CLIENT_PAY_FX", "TREASURY_ALONE", "TREASURY_NOT_ELIGIBLE", "TREASURY_NO_VOLUME", "LICENCE_DETAILS_BLANK", "INCORP_NOT_A", "KUWAIT"].includes(i.code));
  const body = direct(lead) + table
    + `<ul class="calc">${calc.map(c => `<li>${c}</li>`).join("")}</ul>`
    + (related.length ? `<p class="notice">The precheck also raises: ${related.map(i => `${R.badge(i.category)} ${esc(i.title)}`).join("; ")}. A price only matters once the account can be offered.</p>` : "")
    + `<p class="muted small">List prices, not an offer. A relationship manager writes the offer from the current price list and may lower the opening fee by up to 20% and the monthly fee by up to 10% for the first 12 months (higher limits for the Head of Relationship Management). No one may change the minimum balance (D07 §5).</p>`;

  const facts = [`Case: ${id}`, `Accounts requested (${srcLabel}): ${accounts.join("; ")}`,
    `Country of incorporation (${srcLabel}): ${country || "blank"}`,
    basis ? `Monthly fee basis: ${basis.text}` : "Monthly fee basis: Q7.4 and Q8.4 are blank",
    ...rows.map(r => `${r.a}: opening fee ${r.opening != null ? aed(r.opening) : "can't tell"}; monthly fee ${r.monthly != null ? `${aed(r.monthly)} (${tierText(r.pr, r.tier)})` : "can't tell"}; minimum balance ${aed(r.pr.minimum)}`),
    openingTotal != null ? `Total opening fees: ${aed(openingTotal)} excluding VAT` : `Opening fee can't be told: ${whyOpening}`,
    monthlyTotal != null ? `Total monthly fees: ${aed(monthlyTotal)} excluding VAT` : `Monthly fee can't be told: ${whyMonthly}`,
    "These are list prices from Price list 7, not an offer; a relationship manager writes the offer",
    ...related.map(i => `The precheck raises: ${i.title}`)];
  return { html: card("List prices — Price list 7 (current)", body, refs), facts };
}

// ---------- The Treasury condition (D07 §2.4) ----------
function overLimit(values) {   // values: [{v}|{range}] → "yes" | "no" | "unknown"
  let unknown = false;
  for (const s of values) {
    if (s.v != null) { if (s.v > TREASURY_LIMIT) return "yes"; continue; }
    if (s.range && !s.range.bad) {
      if (s.range.lo > TREASURY_LIMIT || (s.range.open && s.range.lo >= TREASURY_LIMIT)) return "yes";
      if (s.range.hi <= TREASURY_LIMIT) continue;
    }
    unknown = true;
  }
  return unknown ? "unknown" : "no";
}
export function treasuryAnswer(app) {
  const id = caseName(app), p = profileFor(app);
  const refs = [R.refLink(REF.d07_2_4), R.refLink(REF.d01_2_2)];
  if (!p) return { html: card("Treasury account — D07 §2.4", direct(`I can't check <b>${esc(id)}</b>: no declared answers yet.`), refs), facts: [`Case: ${id}`, "No declared answers yet"] };
  const srcLabel = p.src === "H02" ? "application" : "pre-form";
  const licensed = p.licence === "Yes";
  const av = appVolumes(app), fv = formVolumes(app);
  const onApp = av ? overLimit(av) : null, onForm = overLimit(fv);
  const primary = av ? onApp : onForm;
  const fmtApp = av ? av.map(s => `${s.name} ${s.v != null ? aed(s.v) : "blank"}`).join(", ") : "";
  const fmtForm = fv.map(s => `${s.name} ${rangeText(s.range)}`).join(", ");
  const requested = p.accounts.includes("Treasury account");
  const partner = p.accounts.includes("Business account") || p.accounts.includes("Client payments account");
  const fund = p.businessType === "Investment fund or asset manager";

  let lead, verdict;
  if (licensed) {
    verdict = "Yes";
    lead = `<b>Yes</b> — <b>${esc(id)}</b> declares a financial licence (${esc(p.col.licence)} = Yes), which meets the Treasury condition on its own. Whether the licence is valid is not checked here.`;
  } else if (primary === "yes") {
    verdict = "Yes";
    lead = `<b>Yes</b> — on the ${esc(srcLabel)}, ${esc(av ? fmtApp : fmtForm)}: at least one is over AED 2,000,000 a month, which meets the Treasury condition.`;
  } else if (primary === "no") {
    verdict = "No";
    lead = `<b>No</b> — no financial licence is declared (${esc(p.col.licence)} = ${esc(p.licence || "blank")}), and on the ${esc(srcLabel)} neither is over AED 2,000,000 a month (${esc(av ? fmtApp : fmtForm)}). Receipts and payments are not added together, and exactly AED 2,000,000 does not qualify.`;
  } else {
    verdict = "Can't tell";
    lead = `<b>Can't tell</b> — no financial licence is declared, and the monthly values on the ${esc(srcLabel)} don't settle it (${esc(av ? fmtApp : fmtForm)}).`;
  }
  const notes = [];
  if (!licensed && av && onApp !== onForm && onForm !== "unknown" && onApp !== "unknown")
    notes.push(`The pre-form points the other way (${esc(fmtForm)}). D07 §2.4 names questions 7.4 and 8.4 on the form: a recorded difference for the relationship manager to confirm.`);
  notes.push(requested ? `A Treasury account is requested (${esc(p.col.accounts)} = ${esc(p.accounts.join("; "))}).` : `A Treasury account is not requested (${esc(p.col.accounts)} = ${esc(p.accounts.join("; ") || "blank")}).`);
  if (requested && !partner) notes.push(fund ? "It is requested on its own, which only an investment fund may do; the business type is “Investment fund or asset manager”." : "It is requested on its own: only an investment fund may hold a Treasury account as its only account. Otherwise it is opened with, or added to, a Business or Client payments account.");
  const body = direct(lead) + `<ul class="calc">${notes.map(n => `<li>${n}</li>`).join("")}</ul>`
    + `<p class="muted small">Rule (D07 §2.4): a licensed financial firm, or a business that expects to receive or send more than AED 2 million in a month. A preliminary comparison: the relationship manager confirms the accounts in the offer and a compliance officer decides on acceptance.</p>`;
  refs.push(R.fileLink(p.src === "H02" ? "H02" : "P01", `${p.src === "H02" ? "application_id " + app.application_id : "applicant_id " + app.applicant_id}, ${p.col.licence}, ${p.col.accounts}`));
  if (av) refs.push(R.fileLink("H02", "value_received_per_month_aed, value_sent_per_month_aed"));
  refs.push(R.fileLink("P01", "q7_4_value_received_per_month_aed, q8_4_value_sent_per_month_aed"));
  const facts = [`Case: ${id}`, `Meets the Treasury condition in D07 §2.4: ${verdict}`, `Financial licence declared (${srcLabel}): ${p.licence || "blank"}`,
    ...(av ? [`Application: ${fmtApp}`] : []), `Pre-form: ${fmtForm}`, "Threshold: more than AED 2,000,000 a month received or sent, not added together",
    `Treasury account requested: ${requested ? "yes" : "no"}`, "Preliminary: the relationship manager confirms the accounts; a compliance officer decides on acceptance"];
  return { html: card("Treasury account — D07 §2.4", body, refs), facts };
}

// ---------- Payment arithmetic: count × average against the stated monthly value ----------
export function mathAnswer(app) {
  const id = caseName(app), pre = preOf(app), sent = !!app.accounts_applied_for;
  const rows = [], facts = [`Case: ${id}`];
  for (const [d, q] of [["received", "7"], ["sent", "8"]]) {
    if (sent) {
      const n = num(app[`payments_${d}_per_month`]), a = num(app[`average_payment_${d}_aed`]), v = num(app[`value_${d}_per_month_aed`]);
      if (n == null || a == null || v == null) {
        rows.push({ src: "Application", d, n: n == null ? "blank" : fmtNum(n), a: a == null ? "blank" : aed(a), calc: "—", v: v == null ? "blank" : aed(v), gap: "—", allow: "—", result: "Not checked: a figure is blank" });
        facts.push(`Payments ${d} (application): not checked, a figure is blank`);
      } else {
        const calc = n * a, gap = Math.abs(calc - v), allow = n * 0.5, ok = gap <= allow;
        rows.push({ src: "Application", d, n: fmtNum(n), a: aed(a), calc: aed(calc), v: aed(v), gap: aed(gap), allow: aed(allow), result: ok ? "Adds up (within rounding)" : "Doesn't add up", bad: !ok });
        facts.push(`Payments ${d} (application): ${fmtNum(n)} × ${aed(a)} = ${aed(calc)}; stated ${aed(v)}; gap ${aed(gap)}; rounding allowance ${aed(allow)}; ${ok ? "adds up within rounding" : "does not add up"}`);
      }
    }
    const c = parseRange(pre?.[`q${q}_3_payments_${d}_per_month`]), a = parseRange(pre?.[`q${q}_5_average_payment_${d}_aed`]), v = parseRange(pre?.[`q${q}_4_value_${d}_per_month_aed`]);
    if (c && a && v && !c.bad && !a.bad && !v.bad) {
      const lo = c.lo * a.lo, hi = c.hi * a.hi;
      const fits = !(hi < v.lo || lo > v.hi);
      rows.push({ src: "Pre-form ranges", d, n: c.text, a: a.text, calc: `${aed(lo)} to ${hi === Infinity ? "no limit" : aed(hi)}`, v: v.text, gap: "—", allow: "—", result: fits ? "Can fit" : "No combination fits", bad: !fits });
      facts.push(`Payments ${d} (pre-form ranges): count ${c.text} × average ${a.text} gives ${aed(lo)} to ${hi === Infinity ? "no limit" : aed(hi)}; stated value ${v.text}; ${fits ? "a combination fits" : "no combination fits"}`);
    } else if (!sent) {
      rows.push({ src: "Pre-form ranges", d, n: c?.text || "blank", a: a?.text || "blank", calc: "—", v: v?.text || "blank", gap: "—", allow: "—", result: "Not checked: an answer is blank" });
    }
  }
  const bad = rows.filter(r => r.bad);
  const checked = rows.filter(r => !/^Not checked/.test(r.result));
  const lead = !checked.length ? `I can't check the payment arithmetic for <b>${esc(id)}</b>: the figures are blank.`
    : bad.length ? `<b>No</b> — for <b>${esc(id)}</b>, ${bad.map(r => `payments ${r.d} (${r.src.toLowerCase()}) don't add up`).join(" and ")}. A recorded difference to confirm with the applicant, not proof of an error.`
    : `<b>Yes</b> — for <b>${esc(id)}</b>, the figures checked add up${checked.some(r => r.src === "Application") ? " within the rounding of the average" : ""}.`;
  facts.splice(1, 0, `Payment arithmetic adds up: ${!checked.length ? "can't tell" : bad.length ? "no" : "yes"}`);
  const body = direct(lead) + `<table class="t small"><thead><tr><th>Source</th><th>Direction</th><th>Payments a month</th><th>Average (AED)</th><th>Count × average</th><th>Stated monthly value</th><th class="num">Gap</th><th class="num">Allowed for rounding</th><th>Result</th></tr></thead><tbody>
    ${rows.map(r => `<tr class="${r.bad ? "diffrow" : ""}"><td>${esc(r.src)}</td><td>${esc(r.d)}</td><td>${esc(r.n)}</td><td>${esc(r.a)}</td><td>${esc(r.calc)}</td><td>${esc(r.v)}</td><td class="num">${esc(r.gap)}</td><td class="num">${esc(r.allow)}</td><td><b>${esc(r.result)}</b></td></tr>`).join("")}</tbody></table>
    <p class="muted small">Application figures: averages are rounded to whole AED, so a gap of up to half a dirham per payment (count × 0.5) is allowed; nothing more. Pre-form ranges: flagged only if no combination within the ranges fits.</p>`;
  const refs = [sent ? R.fileLink("H02", `application_id ${app.application_id}, payments_*_per_month, average_payment_*_aed, value_*_per_month_aed`) : "",
    R.fileLink("P01", `applicant_id ${app.applicant_id}, q7_3–q7_5, q8_3–q8_5`), R.refLink(REF.data)];
  return { html: card("Payment arithmetic", body, refs), facts };
}

// ---------- The 72-hour standard, as recorded (historical) ----------
export function slaAnswer(app) {
  const id = caseName(app);
  const refs = [R.fileLink("H02", `application_id ${app.application_id}, complete_file_at, account_opened_at, hours_complete_file_to_open, met_72h_from_complete_file, hours_first_sent_to_open, met_72h_from_first_sent`), R.refLink(D07_4)];
  if (app.application_id === "(none)") return { html: card("72-hour standard — historical record", direct(`<b>${esc(id)}</b> has no application, so there is no 72-hour result.`), refs), facts: [`Case: ${id}`, "No application, so no 72-hour result"] };
  const met = app.met_72h_from_complete_file, hrs = app.hours_complete_file_to_open, met2 = app.met_72h_from_first_sent, hrs2 = app.hours_first_sent_to_open;
  const lead = met
    ? `The historical record shows <b>${esc(id)}</b> ${met === "Yes" ? "<b>met</b>" : "<b>did not meet</b>"} the 72-hour standard: ${esc(hrs || "—")} working hours from a complete file (${esc(app.complete_file_at || "—")}) to an open account (${esc(app.account_opened_at || "—")}).`
    : `The historical record shows no 72-hour result for <b>${esc(id)}</b>: ${app.account_opened_at ? "met_72h_from_complete_file is blank" : `no account was opened in the export (outcome as exported: ${esc(app.outcome || "blank")})`}.`;
  const body = direct(lead) + `<table class="t small"><thead><tr><th>Measure</th><th class="num">Working hours</th><th>Met 72 hours</th></tr></thead><tbody>
    <tr><td>From a complete file to an open account (the standard)</td><td class="num">${show(hrs)}</td><td>${show(met)}</td></tr>
    <tr><td>From the first time the application was sent</td><td class="num">${show(hrs2)}</td><td>${show(met2)}</td></tr></tbody></table>
    <p class="muted small">Historical values from the export, not a live status. The clock starts when a service officer marks the file complete and ends when the agreement is signed and the account is open; hours count Monday to Friday (D07 §4).</p>`;
  const facts = [`Case: ${id}`, "Source: historical export, not live status",
    `Met 72 hours from a complete file: ${met || "blank"}`, `Working hours from a complete file to an open account: ${hrs || "blank"}`,
    `File marked complete: ${app.complete_file_at || "blank"}`, `Account opened: ${app.account_opened_at || "blank"}`,
    `Met 72 hours from first sent: ${met2 || "blank"}`, `Working hours from first sent to open: ${hrs2 || "blank"}`];
  if (!met) facts.push(`Outcome as exported: ${app.outcome || "blank"}`);
  return { html: card("72-hour standard — historical record", body, refs), facts };
}

// ---------- The detail asked for, in one line each ----------
// Details Gemini may see: categories, numbers and dates. Never names, contact details, licence numbers or free text.
const PRIVATE = new Set(["Legal name", "Trading name", "Trade licence number", "Financial licence number", "Business description",
  "What the account is for", "Why it receives payments", "Why it sends payments", "Outcome reason", "Eligibility reason (recorded)", "Offer ID"]);
export const safeForWriter = c => !c.contact && !PRIVATE.has(c.label);

function pick(app, c) {
  const pre = preOf(app), h01 = DB.applicants.get(app.applicant_id);
  const form = pre?.form_version || h01?.form_version;
  const fmt = v => (c.money && v !== "" && v != null && !isNaN(Number(v)) ? aed(Number(v)) : v);
  const vApp = c.app ? app[c.app] : undefined, vPre = c.pre ? pre?.[c.pre] : undefined, vH = c.h01 ? h01?.[c.h01] : undefined;
  if (/\(V4/.test(c.label) && form === "V3") return { value: "", where: "not asked on form V3 (not collected, not “No”)" };
  let value, where, other = null;
  if (c.app && (vApp || app.accounts_applied_for)) {
    value = fmt(vApp); where = c.hist ? "application, historical" : "application";
    if (c.pre && vPre && vApp && String(vPre).trim().toLowerCase() !== String(vApp).trim().toLowerCase()) other = c.money ? `pre-form range ${vPre}` : `pre-form says ${vPre}`;
  } else if (c.pre && pre) { value = fmt(vPre); where = app.accounts_applied_for ? "pre-form" : "pre-form (application not sent)"; }
  else if (c.h01 && h01) { value = vH; where = c.hist ? "applicant summary, historical" : "applicant summary"; }
  else { value = ""; where = "no record"; }
  return { value: value ?? "", where, other };
}
export function detailAnswer(app, concepts) {
  const id = caseName(app), list = concepts.slice(0, 8);
  const items = list.map(c => ({ c, ...pick(app, c) }));
  const html = `<div class="card answer direct-card"><ul class="direct-list">${items.map(x => `<li><span class="dl">${esc(x.c.label)}</span>
      <b>${x.value === "" ? '<span class="muted">blank</span>' : esc(x.value)}</b> <span class="muted small">${esc(x.where)}${x.other ? ` · <span class="diff">${esc(x.other)}: a recorded difference to confirm</span>` : ""}${x.c.contact ? " · for drafting applicant messages only" : ""}</span></li>`).join("")}</ul></div>`;
  const facts = [`Case: ${id}`, ...items.filter(x => safeForWriter(x.c)).map(x => `${x.c.label} (${x.where}): ${x.value === "" ? "blank" : x.value}${x.other ? `; ${x.other}` : ""}`)];
  return { html, facts, complete: items.every(x => safeForWriter(x.c)) };
}

// ---------- Several cases side by side ----------
export const KEY_DETAILS = ["Country of incorporation", "Business type", "Sectors declared", "Holds a financial licence", "Regulator", "Accounts requested",
  "Value received per month (AED)", "Value sent per month (AED)", "Owners with 25% or more (count)", "Form version", "Application status (as exported)"];
export function sideBySide(apps, concepts) {
  const list = apps.slice(0, 5), cs = (concepts?.length ? concepts : KEY_DETAILS.map(l => CONCEPTS.find(c => c.label === l))).slice(0, 14);
  const cells = list.map(app => cs.map(c => pick(app, c)));
  const res = list.map(app => app.application_id === "(none)" ? precheck(app) : precheckById(app.application_id));
  const html = `<div class="card answer"><div class="card-title">Side by side: ${list.map(a => esc(caseName(a))).join(", ")}</div>
    <div class="table-wrap"><table class="t small sbs"><thead><tr><th>Detail</th>${list.map(a => `<th>${a.application_id !== "(none)" ? R.caseLink(a.application_id) : esc(a.applicant_id)}</th>`).join("")}</tr></thead><tbody>
    ${cs.map((c, i) => {
      const vals = cells.map(r => r[i]);
      const differ = new Set(vals.map(v => String(v.value).toLowerCase())).size > 1;
      return `<tr class="${differ ? "diffcol" : ""}"><td>${esc(c.label)}${c.hist ? ' <span class="tag">historical</span>' : ""}</td>${vals.map(v => `<td>${v.value === "" ? `<span class="muted">${v.where === "no record" ? "—" : "blank"}</span>` : esc(v.value)}<div class="muted small">${esc(v.where)}</div></td>`).join("")}</tr>`;
    }).join("")}
    <tr><td>Precheck flags (rule-based)</td>${res.map(r => `<td>${r ? r.items.filter(i => ["fix", "approver"].includes(CATEGORY[i.category].lane)).length : "—"}</td>`).join("")}</tr>
    </tbody></table></div>
    <p class="muted small">Each value comes from the application when it was sent, otherwise from the pre-form. Bold rows differ between the cases. Recorded values only: no ranking and no decision.</p>
    ${R.references([R.fileLink("H02", list.map(a => a.application_id).filter(x => x !== "(none)").join(", ")), R.fileLink("P01"), R.fileLink("H01")])}</div>`;
  const facts = [`Cases compared: ${list.map(caseName).join(", ")}`];
  list.forEach((app, k) => cs.forEach((c, i) => { if (safeForWriter(c)) facts.push(`${caseName(app)} · ${c.label}: ${cells[k][i].value === "" ? "blank" : cells[k][i].value}`); }));
  return { html, facts };
}

// ---------- Finding a case by an exact value: trade licence number, financial licence number or email ----------
let INDEX = null;
function index() {
  if (INDEX) return INDEX;
  INDEX = new Map();
  const add = (v, hit) => { const k = String(v || "").trim().toLowerCase(); if (k.length >= 4) { if (!INDEX.has(k)) INDEX.set(k, []); INDEX.get(k).push(hit); } };
  for (const a of DB.applications) {
    add(a.trade_license_number, { applicant: a.applicant_id, app: a.application_id, field: "trade licence number", file: "H02", col: "trade_license_number" });
    add(a.financial_license_number, { applicant: a.applicant_id, app: a.application_id, field: "financial licence number", file: "H02", col: "financial_license_number" });
  }
  for (const [id, p] of DB.preforms) {
    add(p.q2_3_trade_license_number, { applicant: id, field: "trade licence number", file: "P01", col: "q2_3_trade_license_number" });
    add(p.q3_4_financial_license_number, { applicant: id, field: "financial licence number", file: "P01", col: "q3_4_financial_license_number" });
    add(p.q1_3_work_email, { applicant: id, field: "work email", file: "P01", col: "q1_3_work_email" });
    add(p.q9_1_compliance_email, { applicant: id, field: "compliance questions email", file: "P01", col: "q9_1_compliance_email" });
  }
  return INDEX;
}
// Returns { ids: {apps, applicants}, note } or null. Only exact matches; digits alone only when a licence or number is mentioned.
export function findByValue(q) {
  const text = String(q).replace(/\b(APN|AP)[-\s]?\d{1,4}\b/gi, " ");
  const numberWords = /\b(licen[cs]e|registration|reg|number|no\.?|cr)\b/i.test(text);
  const tokens = text.split(/[\s,;:()"'“”]+/).map(t => t.replace(/[?.!]+$/, "")).filter(t => /\d/.test(t) || t.includes("@"));
  const found = [];
  for (const t of tokens) {
    if (!t.includes("@") && !/[a-z]/i.test(t) && (!numberWords || t.replace(/\D/g, "").length < 5)) continue;
    const hits = index().get(t.toLowerCase());
    if (hits) found.push([t, hits]);
  }
  if (!found.length) return null;
  const apps = new Set(), applicants = new Set(), how = [];
  for (const [t, hits] of found) {
    for (const h of hits) {
      if (h.app) apps.add(h.app);
      else if ((DB.appsByApplicant.get(h.applicant) || []).length) for (const a of DB.appsByApplicant.get(h.applicant)) apps.add(a.application_id);
      else applicants.add(h.applicant);
    }
    const fields = [...new Set(hits.map(h => `${h.field} (${h.file === "H02" ? "applications.csv" : "preapplication_forms.csv"} ${h.col})`))];
    how.push(`“${esc(t)}” matches the ${fields.join(" and the ")} exactly`);
  }
  return { ids: { apps: [...apps].sort(), applicants: [...applicants].sort() }, note: `Found by value: ${how.join("; ")}.` };
}

// ---------- Fee questions with no case: the Price list 7 table, and the tier for an amount if one is given ----------
export function parseAmount(text) {
  const t = String(text).replace(/\b(APN|AP)[-\s]?\d{1,4}\b/gi, " ").replace(/\bq\d+\.\d+\b/gi, " ");
  const re = /(aed\s*)?(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|m|mn|million|bn|billion)?\b/gi;
  let m;
  while ((m = re.exec(t))) {
    const n = Number(m[2].replace(/,/g, ""));
    if (isNaN(n)) continue;
    const unit = (m[3] || "").toLowerCase(), mult = { k: 1e3, thousand: 1e3, m: 1e6, mn: 1e6, million: 1e6, bn: 1e9, billion: 1e9 }[unit] || 1;
    if (!m[1] && !unit && m[2].replace(/\D/g, "").length < 4) continue;   // "72 hours", "25%", "3 owners"
    return n * mult;
  }
  return null;
}
const ACCOUNT_WORDS = [["Business account", /\bbusiness (account|acct)s?\b/i], ["Treasury account", /\btreasury\b/i], ["Client payments account", /\bclient (payments?|money)\b/i]];
export function priceAnswer(q) {
  if (!/\b(fees?|price[sd]?|pricing|cost[s]?|charges?|tiers?|how much)\b/i.test(q) || /price list 6|withdrawn|old price/i.test(q)) return null;
  if (!/\b(account|accounts|treasury|client payments?|client money|monthly|opening|minimum balance)\b/i.test(q)) return null;
  const named = ACCOUNT_WORDS.filter(([, re]) => re.test(q)).map(([a]) => PRICE_OF[a]);
  const list = named.length ? named : PRICES;
  const amount = parseAmount(q);
  const rows = list.map(pr => {
    const tier = amount != null ? tierFor(pr, amount) : null;
    return `<tr><td>${esc(pr.account)}</td><td class="num">${aed(pr.opening.uae)}</td><td class="num">${aed(pr.opening.outside)}</td>
      <td>${pr.monthly.map((t, i) => `<div${tier === i ? ' class="hit"' : ""}>${aed(t.fee)} — ${esc(tierText(pr, i))}</div>`).join("")}</td><td class="num">${aed(pr.minimum)}</td></tr>`;
  }).join("");
  const lead = amount != null
    ? `For ${aed(amount)} a month: ${list.map(pr => `${esc(pr.account)} <b>${aed(pr.monthly[tierFor(pr, amount)].fee)}</b> a month`).join("; ")} (Price list 7, excluding 5% VAT). The basis is the larger of the expected monthly receipts and payments, not their sum.`
    : `Price list 7 (current), excluding 5% VAT. The monthly fee follows the larger of the expected monthly receipts and payments (Q7.4 and Q8.4 on the form), not their sum.`;
  const html = card("List prices — Price list 7 (current)", direct(lead) + `<table class="t small"><thead><tr><th>Account</th><th class="num">Opening fee (UAE)</th><th class="num">Opening fee (outside the UAE)</th><th>Monthly fee</th><th class="num">Minimum balance</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="muted small">List prices, not an offer: a relationship manager writes each offer from the current price list, within the limits in D07 §5. Ask about a case (for example “fees for APN-0018”) to apply them to its declared answers.</p>`,
    [R.refLink(D02(1)), ...list.map(pr => R.refLink(D02(pr.page))), R.refLink(REF.d07_5)]);
  const facts = ["Source: Price list 7 (current), excluding 5% VAT", ...(amount != null ? [`Amount asked about: ${aed(amount)} a month`] : []),
    ...list.map(pr => `${pr.account}: opening fee ${aed(pr.opening.uae)} (UAE) or ${aed(pr.opening.outside)} (outside the UAE); monthly fee ${pr.monthly.map((t, i) => `${aed(t.fee)} for ${tierText(pr, i)}`).join(", ")}; minimum balance ${aed(pr.minimum)}${amount != null ? `; for ${aed(amount)} a month: ${aed(pr.monthly[tierFor(pr, amount)].fee)}` : ""}`),
    "The monthly fee basis is the larger of monthly receipts and payments, not their sum", "List prices, not an offer"];
  return { html, facts };
}
